from rest_framework import status
from rest_framework.test import APITestCase

from clinics.models import Clinic, ClinicMembership
from medical_records.models import MedicalRecord, Prescription
from users.models import User


class MedicalRecordPaginationTests(APITestCase):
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
        patient = User.objects.create_user(
            username='patient',
            email='patient@example.com',
            password='pass12345',
        )
        for index in range(21):
            MedicalRecord.objects.create(
                clinic=clinic,
                doctor=doctor,
                patient=patient,
                symptoms=f'Symptoms {index}',
                diagnosis=f'Diagnosis {index}',
            )

    def test_medical_record_list_returns_paginated_results(self):
        response = self.client.get('/medical/records/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['count'], 21)
        self.assertIsNone(response.data['previous'])
        self.assertIsNotNone(response.data['next'])
        self.assertEqual(len(response.data['results']), 20)
        self.assertIn('diagnosis', response.data['results'][0])

    def test_medical_record_list_supports_page_size_parameter(self):
        response = self.client.get('/medical/records/?page_size=1')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data['results']), 1)


class PrescriptionPaginationTests(APITestCase):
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
        patient = User.objects.create_user(
            username='patient',
            email='patient@example.com',
            password='pass12345',
        )
        for index in range(21):
            record = MedicalRecord.objects.create(
                clinic=clinic,
                doctor=doctor,
                patient=patient,
                symptoms=f'Symptoms {index}',
                diagnosis=f'Diagnosis {index}',
            )
            Prescription.objects.create(
                clinic=clinic,
                medical_record=record,
                doctor=doctor,
                patient=patient,
            )

    def test_prescription_list_returns_paginated_results(self):
        response = self.client.get('/medical/prescriptions/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['count'], 21)
        self.assertIsNone(response.data['previous'])
        self.assertIsNotNone(response.data['next'])
        self.assertEqual(len(response.data['results']), 20)
        self.assertIn('items', response.data['results'][0])

    def test_prescription_list_supports_page_size_parameter(self):
        response = self.client.get('/medical/prescriptions/?page_size=1')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data['results']), 1)


class ClinicAdminMedicalRecordAccessTests(APITestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(
            name='Clinic',
            email='clinic@example.com',
            phone='1234567890',
            address='Main Street',
        )
        self.admin = User.objects.create_user(
            username='clinic-admin',
            email='clinic-admin@example.com',
            password='pass12345',
        )
        ClinicMembership.objects.create(
            user=self.admin,
            clinic=self.clinic,
            role=ClinicMembership.Role.CLINIC_ADMIN,
            is_active=True,
        )
        self.doctor = User.objects.create_user(
            username='doctor',
            email='doctor@example.com',
            password='pass12345',
        )
        self.patient = User.objects.create_user(
            username='patient',
            email='patient@example.com',
            password='pass12345',
        )
        self.record = MedicalRecord.objects.create(
            clinic=self.clinic,
            doctor=self.doctor,
            patient=self.patient,
            symptoms='Symptoms',
            diagnosis='Diagnosis',
        )
        self.prescription = Prescription.objects.create(
            clinic=self.clinic,
            medical_record=self.record,
            doctor=self.doctor,
            patient=self.patient,
        )

    def test_clinic_admin_cannot_read_records_or_prescriptions(self):
        self.admin._jwt_admin_clinic_ids = {str(self.clinic.pk)}
        self.client.force_authenticate(self.admin)

        records = self.client.get('/medical/records/')
        prescriptions = self.client.get('/medical/prescriptions/')

        self.assertEqual(records.status_code, status.HTTP_200_OK)
        self.assertEqual(records.data['count'], 0)
        self.assertEqual(prescriptions.status_code, status.HTTP_200_OK)
        self.assertEqual(prescriptions.data['count'], 0)
        self.assertEqual(
            self.client.get(f'/medical/records/{self.record.pk}/').status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.get(
                f'/medical/prescriptions/{self.prescription.pk}/'
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_clinic_admin_cannot_create_records_or_prescriptions(self):
        self.admin._jwt_admin_clinic_ids = {str(self.clinic.pk)}
        self.client.force_authenticate(self.admin)

        self.assertEqual(
            self.client.post('/medical/records/', {}).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.post('/medical/prescriptions/', {}).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_patient_and_doctor_can_still_read_their_records(self):
        self.client.force_authenticate(self.patient)
        patient_records = self.client.get('/medical/records/')
        patient_prescriptions = self.client.get('/medical/prescriptions/')

        self.assertEqual(patient_records.data['count'], 1)
        self.assertEqual(patient_prescriptions.data['count'], 1)

        self.client.force_authenticate(self.doctor)
        doctor_records = self.client.get('/medical/records/')
        doctor_prescriptions = self.client.get('/medical/prescriptions/')

        self.assertEqual(doctor_records.data['count'], 1)
        self.assertEqual(doctor_prescriptions.data['count'], 1)
