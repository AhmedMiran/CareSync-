from datetime import date, time, timedelta
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import patch

from django.db import IntegrityError
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.test import APITestCase

from appointments.models import Appointment
from clinics.models import Clinic, ClinicClosure, ClinicMembership
from payments.models import Payment
from payments.services import (
    StripeWebhookError,
    create_appointment_payment,
    process_stripe_event,
)
from schedules.models import DoctorLeave, DoctorSchedule
from users.models import User


@override_settings(
    STRIPE_SECRET_KEY='sk_test_fake',
    STRIPE_PUBLISHABLE_KEY='pk_test_fake',
    STRIPE_WEBHOOK_SECRET='whsec_fake',
    STRIPE_CURRENCY='usd',
)
class AppointmentStripePaymentTests(APITestCase):
    def setUp(self):
        self.patient = User.objects.create_user(
            username='patient',
            email='patient@example.com',
            password='pass12345',
        )
        self.other_patient = User.objects.create_user(
            username='otherpatient',
            email='otherpatient@example.com',
            password='pass12345',
        )
        self.doctor = User.objects.create_user(
            username='doctor',
            email='doctor@example.com',
            password='pass12345',
        )
        self.clinic = Clinic.objects.create(
            name='City Health',
            email='clinic@example.com',
            phone='1234567890',
            address='Main Street',
        )
        self.other_clinic = Clinic.objects.create(
            name='Other Health',
            email='other-clinic@example.com',
            phone='1234567899',
            address='Second Street',
        )
        self.membership = ClinicMembership.objects.create(
            user=self.doctor,
            clinic=self.clinic,
            role=ClinicMembership.Role.DOCTOR,
            is_active=True,
            consultation_fee=Decimal('75.50'),
        )
        DoctorSchedule.objects.create(
            clinic=self.clinic,
            doctor=self.doctor,
            day_of_week=0,
            start_time=time(9, 0),
            end_time=time(10, 0),
            slot_duration_mins=30,
            is_active=True,
        )
        days_until_monday = (7 - timezone.localdate().weekday()) % 7 or 7
        self.payload = {
            "clinic": str(self.clinic.id),
            "doctor": str(self.doctor.id),
            "appointment_date": (
                timezone.localdate() + timedelta(days=days_until_monday)
            ).isoformat(),
            "start_time": "09:00:00",
            "end_time": "09:30:00",
            "reason": "Routine Checkup",
        }

    def _mock_payment_intent(self):
        return patch(
            'payments.services.create_stripe_payment_intent',
            return_value=SimpleNamespace(
                id='pi_test_123',
                client_secret='pi_test_123_secret_abc',
            )
        )

    def _database_integrity_error(self, constraint_name):
        error = IntegrityError('simulated database constraint failure')
        cause = Exception('simulated PostgreSQL constraint failure')
        cause.diag = SimpleNamespace(constraint_name=constraint_name)
        error.__cause__ = cause
        return error

    def test_only_double_booking_constraint_is_reported_as_slot_conflict(self):
        appointment_data = {
            'clinic': self.clinic,
            'doctor': self.doctor,
            'appointment_date': date.fromisoformat(self.payload['appointment_date']),
            'start_time': time(9, 0),
            'end_time': time(9, 30),
            'reason': 'Routine Checkup',
        }
        error = self._database_integrity_error('prevent_double_booking')

        with patch(
            'payments.services.Appointment.objects.create',
            side_effect=error,
        ):
            with self.assertLogs('payments.services', level='WARNING') as logs:
                with self.assertRaises(ValidationError) as raised:
                    create_appointment_payment(
                        user=self.patient,
                        appointment_data=appointment_data,
                    )

        self.assertIn('slot_error', raised.exception.detail)
        self.assertIn('double-booking constraint', logs.output[0])

    def test_paid_booking_is_rejected_when_it_overlaps_partial_closure(self):
        appointment_date = date.fromisoformat(self.payload['appointment_date'])
        ClinicClosure.objects.create(
            clinic=self.clinic,
            closure_date=appointment_date,
            is_full_day=False,
            start_time=time(9, 15),
            end_time=time(9, 45),
            reason='Staff meeting',
        )
        self.client.force_authenticate(self.patient)

        with self._mock_payment_intent() as create_intent:
            response = self.client.post(
                '/appointments/create-payment/',
                self.payload,
                format='json',
            )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('clinic_closure', response.data)
        create_intent.assert_not_called()

    def test_paid_booking_is_rejected_for_full_day_closure(self):
        appointment_date = date.fromisoformat(self.payload['appointment_date'])
        ClinicClosure.objects.create(
            clinic=self.clinic,
            closure_date=appointment_date,
            is_full_day=True,
            reason='Holiday',
        )
        self.client.force_authenticate(self.patient)

        with self._mock_payment_intent() as create_intent:
            response = self.client.post(
                '/appointments/create-payment/',
                self.payload,
                format='json',
            )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('clinic_closure', response.data)
        create_intent.assert_not_called()

    def test_paid_booking_is_rejected_during_doctor_leave(self):
        appointment_date = date.fromisoformat(self.payload['appointment_date'])
        DoctorLeave.objects.create(
            clinic=self.clinic,
            doctor=self.doctor,
            start_date=appointment_date,
            end_date=appointment_date,
            is_full_day=False,
            start_time=time(9, 15),
            end_time=time(9, 45),
            reason='Personal appointment',
        )
        self.client.force_authenticate(self.patient)

        with self._mock_payment_intent() as create_intent:
            response = self.client.post(
                '/appointments/create-payment/',
                self.payload,
                format='json',
            )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('doctor_leave', response.data)
        create_intent.assert_not_called()

    def test_other_integrity_errors_are_logged_and_re_raised(self):
        appointment_data = {
            'clinic': self.clinic,
            'doctor': self.doctor,
            'appointment_date': date.fromisoformat(self.payload['appointment_date']),
            'start_time': time(9, 0),
            'end_time': time(9, 30),
            'reason': 'Routine Checkup',
        }
        error = self._database_integrity_error('unexpected_constraint')

        with patch(
            'payments.services.Appointment.objects.create',
            side_effect=error,
        ):
            with self.assertLogs('payments.services', level='ERROR') as logs:
                with self.assertRaises(IntegrityError):
                    create_appointment_payment(
                        user=self.patient,
                        appointment_data=appointment_data,
                    )

        self.assertIn('unexpected_constraint', logs.output[0])

    def test_authenticated_patient_can_create_payment_for_valid_slot(self):
        self.client.force_authenticate(self.patient)

        with self._mock_payment_intent():
            response = self.client.post('/appointments/create-payment/', self.payload, format='json')

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['amount'], '75.50')
        self.assertEqual(response.data['currency'], 'usd')
        self.assertEqual(response.data['publishable_key'], 'pk_test_fake')
        appointment = Appointment.objects.get(id=response.data['appointment_id'])
        payment = Payment.objects.get(id=response.data['payment_id'])
        self.assertEqual(appointment.patient, self.patient)
        self.assertEqual(appointment.status, 'PENDING_PAYMENT')
        self.assertEqual(appointment.cancellation_actor_role, '')
        self.assertEqual(appointment.cancellation_reason, '')
        self.assertEqual(payment.status, Payment.Status.PENDING)
        self.assertEqual(payment.stripe_payment_intent_id, 'pi_test_123')

    def test_unauthenticated_user_cannot_create_payment(self):
        response = self.client.post('/appointments/create-payment/', self.payload, format='json')

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_invalid_doctor_clinic_pair_is_rejected(self):
        self.client.force_authenticate(self.patient)
        payload = {**self.payload, "clinic": str(self.other_clinic.id)}

        response = self.client.post('/appointments/create-payment/', payload, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('doctor', response.data)

    def test_unavailable_slot_is_rejected(self):
        Appointment.objects.create(
            clinic=self.clinic,
            doctor=self.doctor,
            patient=self.other_patient,
            appointment_date=date.fromisoformat(self.payload['appointment_date']),
            start_time=time(9, 0),
            end_time=time(9, 30),
            status='CONFIRMED',
        )
        self.client.force_authenticate(self.patient)

        response = self.client.post('/appointments/create-payment/', self.payload, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('slot_error', response.data)

    def test_amount_is_read_from_backend_fee(self):
        self.client.force_authenticate(self.patient)
        payload = {**self.payload, "amount": "1.00"}

        with self._mock_payment_intent():
            response = self.client.post('/appointments/create-payment/', payload, format='json')

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        payment = Payment.objects.get(id=response.data['payment_id'])
        self.assertEqual(payment.amount, Decimal('75.50'))

    def test_valid_stripe_webhook_confirms_payment(self):
        self.client.force_authenticate(self.patient)
        with self._mock_payment_intent():
            response = self.client.post('/appointments/create-payment/', self.payload, format='json')

        event = {
            "id": "evt_success_1",
            "type": "payment_intent.succeeded",
            "data": {
                "object": {
                    "id": "pi_test_123",
                    "metadata": {
                        "payment_id": str(response.data['payment_id']),
                        "appointment_id": str(response.data['appointment_id']),
                        "patient_id": str(self.patient.id),
                    },
                }
            },
        }

        result = process_stripe_event(event)

        self.assertTrue(result['processed'])
        payment = Payment.objects.get(id=response.data['payment_id'])
        appointment = Appointment.objects.get(id=response.data['appointment_id'])
        self.assertEqual(payment.status, Payment.Status.PAID)
        self.assertEqual(appointment.status, 'CONFIRMED')

    def test_invalid_webhook_signature_is_rejected(self):
        with patch(
            'payments.views.process_stripe_webhook',
            side_effect=StripeWebhookError('Invalid Stripe webhook signature.')
        ):
            response = self.client.post(
                '/payments/stripe/webhook/',
                data=b'{}',
                content_type='application/json',
                HTTP_STRIPE_SIGNATURE='bad-signature',
            )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_duplicate_webhook_does_not_duplicate_processing(self):
        self.client.force_authenticate(self.patient)
        with self._mock_payment_intent():
            response = self.client.post('/appointments/create-payment/', self.payload, format='json')

        event = {
            "id": "evt_duplicate_1",
            "type": "payment_intent.succeeded",
            "data": {
                "object": {
                    "id": "pi_test_123",
                    "metadata": {"payment_id": str(response.data['payment_id'])},
                }
            },
        }

        first_result = process_stripe_event(event)
        second_result = process_stripe_event(event)

        self.assertTrue(first_result['processed'])
        self.assertTrue(second_result['duplicate'])
        self.assertEqual(Payment.objects.count(), 1)
        self.assertEqual(Appointment.objects.count(), 1)

    def test_failed_payment_does_not_confirm_appointment(self):
        self.client.force_authenticate(self.patient)
        with self._mock_payment_intent():
            response = self.client.post('/appointments/create-payment/', self.payload, format='json')

        event = {
            "id": "evt_failed_1",
            "type": "payment_intent.payment_failed",
            "data": {
                "object": {
                    "id": "pi_test_123",
                    "metadata": {"payment_id": str(response.data['payment_id'])},
                }
            },
        }

        process_stripe_event(event)

        payment = Payment.objects.get(id=response.data['payment_id'])
        appointment = Appointment.objects.get(id=response.data['appointment_id'])
        self.assertEqual(payment.status, Payment.Status.FAILED)
        self.assertEqual(appointment.status, 'PAYMENT_FAILED')

    def test_two_patients_cannot_reserve_the_same_slot(self):
        self.client.force_authenticate(self.patient)
        with self._mock_payment_intent():
            first_response = self.client.post('/appointments/create-payment/', self.payload, format='json')
        self.assertEqual(first_response.status_code, status.HTTP_201_CREATED)

        self.client.force_authenticate(self.other_patient)
        response = self.client.post('/appointments/create-payment/', self.payload, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('slot_error', response.data)

    def test_create_payment_options_exposes_booking_fields(self):
        """The browsable API must render the form before the first POST."""
        self.client.force_authenticate(self.patient)

        response = self.client.options('/appointments/create-payment/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        fields = response.data['actions']['POST']
        self.assertIn('clinic', fields)
        self.assertIn('doctor', fields)
        self.assertIn('appointment_date', fields)
        self.assertIn('start_time', fields)
        self.assertIn('end_time', fields)
        self.assertNotIn('patient', fields)

    def test_booking_must_match_generated_slot_boundaries(self):
        self.client.force_authenticate(self.patient)
        payload = {
            **self.payload,
            "start_time": "09:05:00",
            "end_time": "09:35:00",
        }

        response = self.client.post('/appointments/create-payment/', payload, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('schedule_error', response.data)

    def test_patient_cannot_update_appointment_status(self):
        appointment = Appointment.objects.create(
            clinic=self.clinic,
            doctor=self.doctor,
            patient=self.patient,
            appointment_date=date(2026, 9, 7),
            start_time=time(9, 0),
            end_time=time(9, 30),
            status='CONFIRMED',
        )
        self.client.force_authenticate(self.patient)

        response = self.client.patch(
            f'/appointments/{appointment.id}/update-status/',
            {"status": "COMPLETED"},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_receptionist_can_book_for_a_patient_and_see_the_appointment(self):
        receptionist = User.objects.create_user(
            username='receptionist',
            email='receptionist@example.com',
            password='pass12345',
        )
        ClinicMembership.objects.create(
            user=receptionist,
            clinic=self.clinic,
            role=ClinicMembership.Role.RECEPTIONIST,
            is_active=True,
        )
        self.client.force_authenticate(receptionist)
        payload = {**self.payload, "patient": str(self.patient.id)}

        create_response = self.client.post('/appointments/', payload, format='json')
        list_response = self.client.get('/appointments/')

        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED)
        appointment = Appointment.objects.get(id=create_response.data['id'])
        self.assertEqual(appointment.patient, self.patient)
        self.assertEqual(list_response.status_code, status.HTTP_200_OK)
        self.assertEqual(list_response.data['count'], 1)

    def test_appointment_list_returns_paginated_results(self):
        for day_offset in range(21):
            Appointment.objects.create(
                clinic=self.clinic,
                doctor=self.doctor,
                patient=self.patient,
                appointment_date=timezone.localdate() + timedelta(days=day_offset + 1),
                start_time=time(9, 0),
                end_time=time(9, 30),
                status='CONFIRMED',
            )
        self.client.force_authenticate(self.patient)

        response = self.client.get('/appointments/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['count'], 21)
        self.assertIsNone(response.data['previous'])
        self.assertIsNotNone(response.data['next'])
        self.assertEqual(len(response.data['results']), 20)

    def test_patient_cannot_read_another_patient_payment(self):
        self.client.force_authenticate(self.patient)
        with self._mock_payment_intent():
            response = self.client.post('/appointments/create-payment/', self.payload, format='json')

        self.client.force_authenticate(self.other_patient)
        detail_response = self.client.get(f"/payments/{response.data['payment_id']}/")

        self.assertEqual(detail_response.status_code, status.HTTP_403_FORBIDDEN)
