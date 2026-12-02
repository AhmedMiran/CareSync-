from rest_framework import status
from rest_framework.test import APITestCase

from clinics.models import Clinic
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
