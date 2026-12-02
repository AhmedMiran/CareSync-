from datetime import time, timedelta

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from appointments.models import Appointment
from clinics.models import Clinic, ClinicClosure, ClinicMembership
from schedules.models import DoctorLeave, DoctorSchedule
from users.models import User


class SchedulePaginationTests(APITestCase):
    def setUp(self):
        admin = User.objects.create_user(
            username='platform-admin',
            email='platform-admin@example.com',
            password='pass12345',
            is_platform_admin=True,
        )
        self.client.force_authenticate(admin)
        clinic = Clinic.objects.create(
            name='Clinic',
            email='clinic@example.com',
            phone='1234567890',
            address='Main Street',
        )
        doctor = User.objects.create_user(
            username='doctor',
            email='doctor@example.com',
            password='pass12345',
        )

        for index in range(21):
            hour = 8 + index // 7
            DoctorSchedule.objects.create(
                clinic=clinic,
                doctor=doctor,
                day_of_week=index % 7,
                start_time=time(hour, 0),
                end_time=time(hour, 30),
                slot_duration_mins=30,
            )

    def test_schedule_list_returns_paginated_results(self):
        response = self.client.get('/schedules/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['count'], 21)
        self.assertIsNone(response.data['previous'])
        self.assertIsNotNone(response.data['next'])
        self.assertEqual(len(response.data['results']), 20)

    def test_schedule_list_supports_page_size_parameter(self):
        response = self.client.get('/schedules/?page_size=1')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data['results']), 1)


class ClinicClosureAvailableSlotsTests(APITestCase):
    def setUp(self):
        self.patient = User.objects.create_user(
            username='patient',
            email='patient@example.com',
            password='pass12345',
        )
        self.doctor = User.objects.create_user(
            username='doctor',
            email='doctor@example.com',
            password='pass12345',
        )
        self.clinic = Clinic.objects.create(
            name='Clinic',
            email='clinic@example.com',
            phone='1234567890',
            address='Main Street',
        )
        ClinicMembership.objects.create(
            user=self.doctor,
            clinic=self.clinic,
            role=ClinicMembership.Role.DOCTOR,
            is_active=True,
        )
        self.target_date = timezone.localdate() + timedelta(days=1)
        DoctorSchedule.objects.create(
            clinic=self.clinic,
            doctor=self.doctor,
            day_of_week=self.target_date.weekday(),
            start_time=time(9, 0),
            end_time=time(10, 30),
            slot_duration_mins=30,
            is_active=True,
        )
        self.client.force_authenticate(self.patient)
        self.url = (
            f'/schedules/available-slots/?doctor={self.doctor.pk}'
            f'&clinic={self.clinic.pk}&date={self.target_date.isoformat()}'
        )

    def test_partial_closure_marks_every_overlapping_slot_unavailable(self):
        ClinicClosure.objects.create(
            clinic=self.clinic,
            closure_date=self.target_date,
            is_full_day=False,
            start_time=time(9, 15),
            end_time=time(9, 45),
            reason='Staff meeting',
        )

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [slot['is_available'] for slot in response.data['slots']],
            [False, False, True],
        )

    def test_full_day_closure_marks_all_slots_unavailable(self):
        ClinicClosure.objects.create(
            clinic=self.clinic,
            closure_date=self.target_date,
            is_full_day=True,
            reason='Holiday',
        )

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data['slots']), 3)
        self.assertTrue(
            all(not slot['is_available'] for slot in response.data['slots'])
        )

    def test_partial_doctor_leave_marks_overlapping_slots_unavailable(self):
        DoctorLeave.objects.create(
            clinic=self.clinic,
            doctor=self.doctor,
            start_date=self.target_date,
            end_date=self.target_date,
            is_full_day=False,
            start_time=time(9, 15),
            end_time=time(9, 45),
            reason='Appointment',
        )

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [slot['is_available'] for slot in response.data['slots']],
            [False, False, True],
        )

    def test_full_day_date_range_doctor_leave_blocks_every_slot(self):
        DoctorLeave.objects.create(
            clinic=self.clinic,
            doctor=self.doctor,
            start_date=self.target_date - timedelta(days=1),
            end_date=self.target_date + timedelta(days=1),
            is_full_day=True,
            reason='Vacation',
        )

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data['slots']), 3)
        self.assertTrue(
            all(not slot['is_available'] for slot in response.data['slots'])
        )


class DoctorLeaveManagementAPITests(APITestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(
            name='Clinic',
            email='clinic@example.com',
            phone='1234567890',
            address='Main Street',
        )
        self.admin = User.objects.create_user(
            username='clinic-admin',
            email='admin@example.com',
            password='pass12345',
        )
        self.doctor = User.objects.create_user(
            username='doctor',
            email='doctor@example.com',
            password='pass12345',
        )
        self.other_doctor = User.objects.create_user(
            username='other-doctor',
            email='other-doctor@example.com',
            password='pass12345',
        )
        ClinicMembership.objects.create(
            user=self.admin,
            clinic=self.clinic,
            role=ClinicMembership.Role.CLINIC_ADMIN,
            is_active=True,
        )
        for doctor in (self.doctor, self.other_doctor):
            ClinicMembership.objects.create(
                user=doctor,
                clinic=self.clinic,
                role=ClinicMembership.Role.DOCTOR,
                is_active=True,
            )
        self.leave_url = f'/clinics/{self.clinic.pk}/doctor-leaves/'
        self.leave_date = timezone.localdate() + timedelta(days=3)

    def leave_payload(self, **overrides):
        payload = {
            'start_date': self.leave_date.isoformat(),
            'end_date': self.leave_date.isoformat(),
            'is_full_day': True,
            'start_time': None,
            'end_time': None,
            'reason': 'Personal leave',
        }
        payload.update(overrides)
        return payload

    def test_doctor_can_create_own_leave_and_admin_can_create_for_doctor(self):
        self.client.force_authenticate(self.doctor)
        response = self.client.post(
            self.leave_url,
            self.leave_payload(),
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['doctor'], self.doctor.pk)
        self.assertEqual(response.data['created_by'], str(self.doctor.pk))

        self.client.force_authenticate(self.admin)
        response = self.client.post(
            self.leave_url,
            self.leave_payload(
                doctor=str(self.other_doctor.pk),
                start_date=(self.leave_date + timedelta(days=1)).isoformat(),
                end_date=(self.leave_date + timedelta(days=1)).isoformat(),
            ),
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['doctor'], self.other_doctor.pk)
        self.assertEqual(response.data['created_by'], str(self.admin.pk))

    def test_doctor_cannot_create_leave_for_another_doctor(self):
        self.client.force_authenticate(self.doctor)
        response = self.client.post(
            self.leave_url,
            self.leave_payload(doctor=str(self.other_doctor.pk)),
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('doctor', response.data)

    def test_date_range_must_be_full_day(self):
        self.client.force_authenticate(self.admin)
        response = self.client.post(
            self.leave_url,
            self.leave_payload(
                doctor=str(self.doctor.pk),
                end_date=(self.leave_date + timedelta(days=1)).isoformat(),
                is_full_day=False,
                start_time='13:00:00',
                end_time='15:00:00',
            ),
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('is_full_day', response.data)

    def test_leave_cannot_be_activated_over_existing_appointment(self):
        appointment_date = self.leave_date
        Appointment.objects.create(
            clinic=self.clinic,
            doctor=self.doctor,
            patient=self.admin,
            appointment_date=appointment_date,
            start_time=time(9, 0),
            end_time=time(9, 30),
            status='CONFIRMED',
        )
        self.client.force_authenticate(self.admin)

        response = self.client.post(
            self.leave_url,
            self.leave_payload(doctor=str(self.doctor.pk)),
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('conflicting_appointments', response.data)
        self.assertEqual(DoctorLeave.objects.count(), 0)
