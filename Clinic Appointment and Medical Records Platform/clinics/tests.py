from datetime import time, timedelta
from types import SimpleNamespace
from urllib.parse import parse_qs, urlparse
from unittest.mock import Mock, patch

from django.core import mail
from django.test import override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from appointments.models import Appointment
from clinics.models import Clinic, ClinicMembership, ClinicStaffInvitation
from payments.models import Payment
from users.models import DoctorProfile, User


class ClinicPaginationTests(APITestCase):
    def setUp(self):
        user = User.objects.create_user(
            username='clinic-list-user',
            email='clinic-list-user@example.com',
            password='pass12345',
        )
        self.client.force_authenticate(user)

        for index in range(21):
            Clinic.objects.create(
                name=f'Clinic {index}',
                email=f'clinic{index}@example.com',
                phone='1234567890',
                address='Main Street',
            )

    def test_clinic_list_returns_paginated_results(self):
        response = self.client.get('/clinics/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['count'], 21)
        self.assertIsNone(response.data['previous'])
        self.assertIsNotNone(response.data['next'])
        self.assertEqual(len(response.data['results']), 20)
        self.assertEqual(set(response.data['results'][0]), {
            'id', 'name', 'email', 'phone', 'address', 'timezone', 'is_active',
        })

    def test_clinic_list_supports_page_size_parameter(self):
        response = self.client.get('/clinics/?page_size=1')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data['results']), 1)


class ClinicMembershipPaginationTests(APITestCase):
    def setUp(self):
        admin = User.objects.create_user(
            username='platform-admin',
            email='platform-admin@example.com',
            password='pass12345',
            is_platform_admin=True,
        )
        self.client.force_authenticate(admin)
        self.clinic = Clinic.objects.create(
            name='Clinic',
            email='clinic@example.com',
            phone='1234567890',
            address='Main Street',
        )
        for index in range(21):
            user = User.objects.create_user(
                username=f'staff-{index}',
                email=f'staff-{index}@example.com',
                password='pass12345',
            )
            ClinicMembership.objects.create(
                user=user,
                clinic=self.clinic,
                role=ClinicMembership.Role.RECEPTIONIST,
            )

    def test_membership_list_returns_paginated_results(self):
        response = self.client.get(f'/clinics/{self.clinic.id}/memberships/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['count'], 21)
        self.assertIsNone(response.data['previous'])
        self.assertIsNotNone(response.data['next'])
        self.assertEqual(len(response.data['results']), 20)
        self.assertIn('user', response.data['results'][0])

    def test_membership_list_supports_page_size_parameter(self):
        response = self.client.get(
            f'/clinics/{self.clinic.id}/memberships/?page_size=1'
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data['results']), 1)


class ClinicMembershipAdminRoleTests(APITestCase):
    def test_clinic_admin_cannot_directly_assign_another_clinic_admin(self):
        clinic = Clinic.objects.create(
            name='Clinic',
            email='clinic@example.com',
            phone='1234567890',
            address='Main Street',
        )
        clinic_admin = User.objects.create_user(
            username='clinic-admin',
            email='clinic-admin@example.com',
            password='pass12345',
        )
        ClinicMembership.objects.create(
            user=clinic_admin,
            clinic=clinic,
            role=ClinicMembership.Role.CLINIC_ADMIN,
        )
        new_admin = User.objects.create_user(
            username='new-admin',
            email='new-admin@example.com',
            password='pass12345',
        )
        self.client.force_authenticate(clinic_admin)

        response = self.client.post(
            f'/clinics/{clinic.id}/memberships/',
            {
                'user': str(new_admin.id),
                'role': ClinicMembership.Role.CLINIC_ADMIN,
                'is_active': True,
                'consultation_fee': '0',
            },
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            ClinicMembership.objects.filter(
                user=new_admin,
                clinic=clinic,
                role=ClinicMembership.Role.CLINIC_ADMIN,
            ).count(),
            0,
        )


class ClinicMembershipLifecycleTests(APITestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(
            name='Clinic',
            email='clinic@example.com',
            phone='1234567890',
            address='Main Street',
            timezone='UTC',
        )
        self.admin = User.objects.create_user(
            username='clinic-admin',
            email='clinic-admin@example.com',
            password='pass12345',
        )
        self.admin_membership = ClinicMembership.objects.create(
            user=self.admin,
            clinic=self.clinic,
            role=ClinicMembership.Role.CLINIC_ADMIN,
        )
        self.doctor = User.objects.create_user(
            username='doctor',
            email='doctor@example.com',
            password='pass12345',
        )
        self.doctor_membership = ClinicMembership.objects.create(
            user=self.doctor,
            clinic=self.clinic,
            role=ClinicMembership.Role.DOCTOR,
            consultation_fee='50.00',
        )
        self.client.force_authenticate(self.admin)

    def membership_url(self, membership, action):
        return (
            f'/clinics/{self.clinic.pk}/memberships/'
            f'{membership.pk}/{action}/'
        )

    def test_last_active_clinic_admin_cannot_be_deactivated(self):
        response = self.client.post(
            self.membership_url(self.admin_membership, 'deactivate'),
            {'confirm_future_appointments': False},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(
            ClinicMembership.objects.get(pk=self.admin_membership.pk).is_active
        )

    def test_doctor_deactivation_warns_then_cancels_and_notifies(self):
        patient = User.objects.create_user(
            username='patient',
            email='patient@example.com',
            password='pass12345',
        )
        appointment = Appointment.objects.create(
            clinic=self.clinic,
            doctor=self.doctor,
            patient=patient,
            appointment_date=timezone.localdate() + timedelta(days=2),
            start_time=time(10),
            end_time=time(10, 30),
            status='CONFIRMED',
        )
        payment = Payment.objects.create(
            appointment=appointment,
            patient=patient,
            amount='50.00',
            status=Payment.Status.PAID,
        )
        url = self.membership_url(self.doctor_membership, 'deactivate')

        warning = self.client.post(
            url,
            {'confirm_future_appointments': False},
            format='json',
        )

        self.assertEqual(warning.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(warning.data['code'], 'future_appointments')
        self.assertEqual(warning.data['count'], 1)
        self.assertTrue(
            ClinicMembership.objects.get(pk=self.doctor_membership.pk).is_active
        )

        with patch(
            'appointments.cancellation.send_platform_email',
            return_value=(True, None),
        ) as send_email:
            response = self.client.post(
                url,
                {'confirm_future_appointments': True},
                format='json',
            )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(
            ClinicMembership.objects.get(pk=self.doctor_membership.pk).is_active
        )
        appointment.refresh_from_db()
        self.assertEqual(appointment.status, 'CANCELLED')
        self.assertEqual(
            appointment.cancellation_actor_role,
            'CLINIC_ADMIN',
        )
        self.assertTrue(User.objects.filter(pk=self.doctor.pk).exists())
        self.assertEqual(
            Payment.objects.get(pk=payment.pk).status,
            Payment.Status.PAID,
        )
        self.assertEqual(response.data['cancelled_appointments'], 1)
        self.assertEqual(response.data['patient_notifications_failed'], 0)
        send_email.assert_called_once()
        self.assertIn('unexpected scheduling issue', send_email.call_args.args[2])
        self.assertIn('no automatic refund', send_email.call_args.args[2])

    @override_settings(STRIPE_SECRET_KEY='sk_test_fake')
    def test_pending_payment_intent_is_cancelled_with_appointment(self):
        patient = User.objects.create_user(
            username='pending-patient',
            email='pending-patient@example.com',
            password='pass12345',
        )
        appointment = Appointment.objects.create(
            clinic=self.clinic,
            doctor=self.doctor,
            patient=patient,
            appointment_date=timezone.localdate() + timedelta(days=2),
            start_time=time(11),
            end_time=time(11, 30),
            status='PENDING_PAYMENT',
        )
        payment = Payment.objects.create(
            appointment=appointment,
            patient=patient,
            amount='50.00',
            stripe_payment_intent_id='pi_pending',
            status=Payment.Status.PENDING,
        )
        stripe = SimpleNamespace(
            StripeError=Exception,
            PaymentIntent=SimpleNamespace(
                retrieve=Mock(
                    return_value=SimpleNamespace(
                        status='requires_payment_method'
                    )
                ),
                cancel=Mock(
                    return_value=SimpleNamespace(status='canceled')
                ),
            ),
        )
        with (
            patch('payments.services._stripe', return_value=stripe),
            patch(
                'appointments.cancellation.send_platform_email',
                return_value=(True, None),
            ),
        ):
            response = self.client.post(
                self.membership_url(self.doctor_membership, 'deactivate'),
                {'confirm_future_appointments': True},
                format='json',
            )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            Payment.objects.get(pk=payment.pk).status,
            Payment.Status.CANCELLED,
        )
        self.assertEqual(
            Appointment.objects.get(pk=appointment.pk).status,
            'CANCELLED',
        )
        stripe.PaymentIntent.cancel.assert_called_once_with('pi_pending')

    def test_membership_can_be_reactivated(self):
        self.doctor_membership.is_active = False
        self.doctor_membership.save(update_fields=['is_active'])

        response = self.client.post(
            self.membership_url(self.doctor_membership, 'reactivate'),
            {},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(
            ClinicMembership.objects.get(pk=self.doctor_membership.pk).is_active
        )

    def test_membership_cannot_be_deleted_or_deactivated_by_patch(self):
        detail_url = (
            f'/clinics/{self.clinic.pk}/memberships/'
            f'{self.doctor_membership.pk}/'
        )

        patch_response = self.client.patch(
            detail_url,
            {'is_active': False},
            format='json',
        )
        delete_response = self.client.delete(detail_url)

        self.assertEqual(patch_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(delete_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        self.assertTrue(
            ClinicMembership.objects.get(pk=self.doctor_membership.pk).is_active
        )


class ClinicDoctorListTests(APITestCase):
    def setUp(self):
        patient = User.objects.create_user(
            username='patient',
            email='patient@example.com',
            password='pass12345',
        )
        self.client.force_authenticate(patient)
        self.clinic = Clinic.objects.create(
            name='Clinic',
            email='clinic@example.com',
            phone='1234567890',
            address='Main Street',
        )

    def test_list_returns_paginated_active_clinic_doctors(self):
        doctors = []
        for index in range(2):
            doctor = User.objects.create_user(
                username=f'doctor-{index}',
                email=f'doctor-{index}@example.com',
                first_name=f'Doctor {index}',
                password='pass12345',
            )
            doctors.append(doctor)
            ClinicMembership.objects.create(
                user=doctor,
                clinic=self.clinic,
                role=ClinicMembership.Role.DOCTOR,
                consultation_fee='75.50',
            )

        DoctorProfile.objects.create(
            user=doctors[0],
            license_number='license-0',
            specialization='Family medicine',
        )
        inactive_doctor = User.objects.create_user(
            username='inactive-doctor',
            email='inactive-doctor@example.com',
            password='pass12345',
        )
        ClinicMembership.objects.create(
            user=inactive_doctor,
            clinic=self.clinic,
            role=ClinicMembership.Role.DOCTOR,
            is_active=False,
            consultation_fee='90.00',
        )

        response = self.client.get(
            f'/clinics/{self.clinic.id}/doctors/?page_size=1'
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['count'], 2)
        self.assertEqual(len(response.data['results']), 1)
        self.assertIsNotNone(response.data['next'])
        doctor_data = next(
            item for item in response.data['results']
            if item['doctor_id'] == str(doctors[0].id)
        )
        self.assertEqual(doctor_data['full_name'], 'Doctor 0')
        self.assertEqual(doctor_data['specialization'], 'Family medicine')
        self.assertEqual(doctor_data['consultation_fee'], '75.50')
        self.assertNotIn(
            str(inactive_doctor.id),
            {item['doctor_id'] for item in response.data['results']},
        )

    def test_list_requires_authentication(self):
        self.client.force_authenticate(user=None)

        response = self.client.get(f'/clinics/{self.clinic.id}/doctors/')

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class ClinicPatientListTests(APITestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(
            name='Clinic',
            email='clinic@example.com',
            phone='1234567890',
            address='Main Street',
        )
        self.receptionist = User.objects.create_user(
            username='receptionist',
            email='receptionist@example.com',
            password='pass12345',
        )
        ClinicMembership.objects.create(
            user=self.receptionist,
            clinic=self.clinic,
            role=ClinicMembership.Role.RECEPTIONIST,
            is_active=True,
        )

        for index in range(2):
            User.objects.create_user(
                username=f'patient-{index}',
                first_name=f'Alex {index}',
                last_name='Example',
                email=f'alex{index}@example.com',
                phone=f'555000000{index}',
                password='pass12345',
            )
        User.objects.create_user(
            username='inactive-patient',
            first_name='Alex Inactive',
            email='inactive@example.com',
            password='pass12345',
            is_active=False,
        )

    def test_staff_can_search_active_patients_with_pagination(self):
        self.client.force_authenticate(self.receptionist)

        response = self.client.get(
            f'/clinics/{self.clinic.id}/patients/?search=alex&page_size=1'
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['count'], 2)
        self.assertEqual(len(response.data['results']), 1)
        self.assertIsNotNone(response.data['next'])
        self.assertEqual(set(response.data['results'][0]), {
            'id', 'full_name', 'email', 'phone',
        })

    def test_non_staff_cannot_search_patients(self):
        patient = User.objects.create_user(
            username='patient',
            email='patient@example.com',
            password='pass12345',
        )
        self.client.force_authenticate(patient)

        response = self.client.get(
            f'/clinics/{self.clinic.id}/patients/?search=alex'
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_search_requires_at_least_two_characters(self):
        self.client.force_authenticate(self.receptionist)

        response = self.client.get(
            f'/clinics/{self.clinic.id}/patients/?search=a'
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('search', response.data)


@override_settings(
    EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    DEFAULT_FROM_EMAIL='clinic@example.com',
    CLINIC_STAFF_INVITATION_URL='http://localhost:3000/staff-invitations/accept',
)
class ClinicStaffInvitationAPITests(APITestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(
            name='Northside Clinic',
            email='northside@example.com',
            phone='1234567890',
            address='Main Street',
        )
        self.clinic_admin = User.objects.create_user(
            username='northside-admin',
            email='admin@northside.example',
            password='pass12345',
        )
        ClinicMembership.objects.create(
            user=self.clinic_admin,
            clinic=self.clinic,
            role=ClinicMembership.Role.CLINIC_ADMIN,
            is_active=True,
        )
        self.platform_admin = User.objects.create_user(
            username='platform-admin',
            email='platform-admin@example.com',
            password='pass12345',
            is_platform_admin=True,
        )
        self.base_url = f'/clinics/{self.clinic.pk}/'
        self.list_url = f'{self.base_url}staff-invitations/'

    def create_invitation(self, email='doctor@example.com', role='DOCTOR', fee='50.00'):
        self.client.force_authenticate(self.clinic_admin)
        return self.client.post(
            self.list_url,
            {
                'email': email,
                'role': role,
                'consultation_fee': fee,
            },
            format='json',
        )

    def email_token(self):
        invitation_link = next(
            line
            for line in mail.outbox[-1].body.splitlines()
            if line.startswith('http')
        )
        return parse_qs(urlparse(invitation_link).query)['token'][0]

    def test_assignment_policy_reports_scope_roles_and_inactive_state(self):
        self.client.force_authenticate(self.clinic_admin)
        response = self.client.get(
            f'{self.base_url}staff-assignment-policy/'
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, {
            'can_assign': True,
            'allowed_roles': ['CLINIC_ADMIN', 'DOCTOR', 'RECEPTIONIST'],
            'actor_scope': 'CLINIC',
            'clinic_active': True,
        })

        self.clinic.is_active = False
        self.clinic.save(update_fields=['is_active'])
        response = self.client.get(
            f'{self.base_url}staff-assignment-policy/'
        )
        self.assertFalse(response.data['can_assign'])
        self.assertEqual(response.data['allowed_roles'], [])

    def test_platform_admin_can_view_policy_for_any_clinic(self):
        self.client.force_authenticate(self.platform_admin)
        response = self.client.get(
            f'{self.base_url}staff-assignment-policy/'
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['actor_scope'], 'PLATFORM')
        self.assertEqual(
            response.data['allowed_roles'],
            ['DOCTOR', 'RECEPTIONIST'],
        )

    def test_create_list_detail_and_revoke_invitation(self):
        response = self.create_invitation()

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['email'], 'doctor@example.com')
        self.assertEqual(response.data['role'], 'DOCTOR')
        self.assertEqual(response.data['consultation_fee'], '50.00')
        self.assertEqual(response.data['clinic'], str(self.clinic.pk))
        self.assertEqual(response.data['invited_by'], str(self.clinic_admin.pk))
        self.assertTrue(response.data['is_pending'])
        self.assertNotIn(self.email_token(), str(response.data))
        self.assertIn(self.email_token(), mail.outbox[0].body)

        invitation_id = response.data['id']
        self.assertTrue(
            ClinicStaffInvitation.objects.filter(
                pk=invitation_id,
                token_hash__isnull=False,
            ).exists()
        )

        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['count'], 1)
        self.assertEqual(response.data['results'][0]['id'], invitation_id)

        detail_url = f'{self.list_url}{invitation_id}/'
        response = self.client.get(detail_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['email'], 'doctor@example.com')

        response = self.client.post(f'{detail_url}revoke/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['status'], 'REVOKED')
        self.assertFalse(response.data['is_pending'])

    def test_clinic_admin_can_invite_another_admin_by_email(self):
        response = self.create_invitation(
            email='new-admin@example.com',
            role='CLINIC_ADMIN',
            fee='0.00',
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        token = self.email_token()

        invitee = User.objects.create_user(
            username='new-admin',
            email='new-admin@example.com',
            password='pass12345',
        )
        self.client.force_authenticate(invitee)
        response = self.client.post(
            '/clinics/staff-invitations/accept/',
            {'token': token},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        membership = ClinicMembership.objects.get(
            user=invitee,
            clinic=self.clinic,
            role=ClinicMembership.Role.CLINIC_ADMIN,
        )
        self.assertTrue(membership.is_active)

    def test_platform_admin_cannot_invite_a_clinic_admin(self):
        self.client.force_authenticate(self.platform_admin)

        response = self.client.post(
            self.list_url,
            {
                'email': 'new-admin@example.com',
                'role': 'CLINIC_ADMIN',
                'consultation_fee': '0.00',
            },
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            ClinicStaffInvitation.objects.filter(
                clinic=self.clinic,
                role=ClinicStaffInvitation.Role.CLINIC_ADMIN,
            ).count(),
            0,
        )

    def test_role_fee_and_duplicate_invitation_rules(self):
        response = self.create_invitation(role='DOCTOR', fee='0.00')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        response = self.create_invitation(role='RECEPTIONIST', fee='50.00')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        response = self.create_invitation()
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        response = self.create_invitation()
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_expired_invitation_is_returned_as_expired_in_list(self):
        response = self.create_invitation()
        invitation = ClinicStaffInvitation.objects.get(pk=response.data['id'])
        invitation.expires_at = timezone.now() - timedelta(seconds=1)
        invitation.save(update_fields=['expires_at'])

        response = self.client.get(self.list_url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['results'][0]['status'], 'EXPIRED')
        self.assertFalse(response.data['results'][0]['is_pending'])

    def test_only_platform_admin_or_active_clinic_admin_can_manage_invites(self):
        other_user = User.objects.create_user(
            username='other',
            email='other@example.com',
            password='pass12345',
        )
        self.client.force_authenticate(other_user)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=None)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_existing_user_acceptance_creates_membership_and_consumes_token(self):
        response = self.create_invitation()
        token = self.email_token()
        invitee = User.objects.create_user(
            username='doctor',
            email='doctor@example.com',
            password='pass12345',
        )
        self.client.force_authenticate(invitee)
        response = self.client.post(
            '/clinics/staff-invitations/accept/',
            {'token': token},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        membership = ClinicMembership.objects.get(
            user=invitee,
            clinic=self.clinic,
            role=ClinicMembership.Role.DOCTOR,
        )
        self.assertEqual(membership.consultation_fee, 50)
        invitation = ClinicStaffInvitation.objects.get(
            clinic=self.clinic,
            email='doctor@example.com',
        )
        self.assertEqual(invitation.status, ClinicStaffInvitation.Status.ACCEPTED)
        self.assertIsNone(invitation.token_hash)
        self.assertTrue(response.data['confirmation_email_sent'])

        response = self.client.post(
            '/clinics/staff-invitations/accept/',
            {'token': token},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_new_user_registration_uses_invited_email_and_role(self):
        self.create_invitation(email='newdoctor@example.com')
        token = self.email_token()
        self.client.force_authenticate(user=None)

        response = self.client.post(
            '/clinics/staff-invitations/accept/',
            {
                'token': token,
                'first_name': 'New',
                'last_name': 'Doctor',
                'username': 'new-doctor',
                'phone': '',
                'password': 'Strong-Clinic-Pass!294',
                're_password': 'Strong-Clinic-Pass!294',
            },
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        invitee = User.objects.get(email='newdoctor@example.com')
        self.assertTrue(invitee.is_active)
        self.assertIsNone(invitee.phone)
        self.assertTrue(invitee.check_password('Strong-Clinic-Pass!294'))
        self.assertTrue(
            ClinicMembership.objects.filter(
                user=invitee,
                clinic=self.clinic,
                role=ClinicMembership.Role.DOCTOR,
                consultation_fee=50,
                is_active=True,
            ).exists()
        )
        self.assertTrue(response.data['account_created'])

    def test_email_failure_does_not_block_invitation_creation(self):
        self.client.force_authenticate(self.clinic_admin)
        with patch(
            'communication.services.email_service.send_clinic_email',
            return_value={
                'success': False,
                'provider': 'gmail',
                'error_message': 'Gmail API unavailable',
                'message_log_id': None,
            },
        ):
            response = self.client.post(
                self.list_url,
                {
                    'email': 'doctor@example.com',
                    'role': 'DOCTOR',
                    'consultation_fee': '50.00',
                },
                format='json',
            )

        # Invitation is still created even when email delivery fails.
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(
            ClinicStaffInvitation.objects.filter(
                email='doctor@example.com',
                clinic=self.clinic,
            ).exists()
        )

    def test_invitation_email_status_sent_on_success(self):
        self.client.force_authenticate(self.clinic_admin)
        response = self.create_invitation()

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['email_status'], 'SENT')
        self.assertIsNotNone(response.data['email_sent_at'])
        self.assertIsNone(response.data['email_error'])

        invitation = ClinicStaffInvitation.objects.get(
            email='doctor@example.com', clinic=self.clinic
        )
        self.assertEqual(invitation.email_status, 'SENT')
        self.assertIsNotNone(invitation.email_sent_at)

    def test_invitation_email_status_failed_on_delivery_error(self):
        self.client.force_authenticate(self.clinic_admin)
        with patch(
            'clinics.staff_invitations.send_clinic_email',
            return_value={'success': False},
        ):
            response = self.client.post(
                self.list_url,
                {
                    'email': 'doctor@example.com',
                    'role': 'DOCTOR',
                    'consultation_fee': '50.00',
                },
                format='json',
            )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['email_status'], 'FAILED')
        self.assertIsNotNone(response.data['email_error'])

        invitation = ClinicStaffInvitation.objects.get(
            email='doctor@example.com', clinic=self.clinic
        )
        self.assertEqual(invitation.email_status, 'FAILED')
        self.assertEqual(invitation.email_error, 'Email delivery failed')

    def test_resend_email_after_failure(self):
        self.client.force_authenticate(self.clinic_admin)

        # Create invitation with email failure
        with patch(
            'clinics.staff_invitations.send_clinic_email',
            return_value={'success': False},
        ):
            response = self.client.post(
                self.list_url,
                {
                    'email': 'doctor@example.com',
                    'role': 'DOCTOR',
                    'consultation_fee': '50.00',
                },
                format='json',
            )
        invitation_id = response.data['id']
        self.assertEqual(response.data['email_status'], 'FAILED')

        # Resend email - now succeeds
        with patch(
            'clinics.staff_invitations.send_clinic_email',
            return_value={'success': True},
        ):
            resend_url = f'{self.list_url}{invitation_id}/resend-email/'
            response = self.client.post(resend_url, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['email_status'], 'SENT')
        self.assertIsNotNone(response.data['email_sent_at'])

        invitation = ClinicStaffInvitation.objects.get(pk=invitation_id)
        self.assertEqual(invitation.email_status, 'SENT')

    def test_resend_email_only_for_pending(self):
        self.client.force_authenticate(self.clinic_admin)

        # Create and accept an invitation
        response = self.create_invitation()
        token = self.email_token()
        invitee = User.objects.create_user(
            username='doctor',
            email='doctor@example.com',
            password='pass12345',
        )
        self.client.force_authenticate(invitee)
        self.client.post(
            '/clinics/staff-invitations/accept/',
            {'token': token},
            format='json',
        )

        # Try to resend as clinic_admin (not the invitee) - invitation is no longer pending
        self.client.force_authenticate(self.clinic_admin)
        invitation = ClinicStaffInvitation.objects.get(
            email='doctor@example.com', clinic=self.clinic
        )
        resend_url = f'{self.list_url}{invitation.id}/resend-email/'
        response = self.client.post(resend_url, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
