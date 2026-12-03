from rest_framework import status
from rest_framework.test import APITestCase

from users.models import User


class UserListPaginationTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_superuser(
            username='platform-admin',
            email='platform-admin@example.com',
            password='pass12345',
        )
        for index in range(20):
            User.objects.create_user(
                username=f'user-{index}',
                email=f'user-{index}@example.com',
                password='pass12345',
            )
        self.client.force_authenticate(self.admin)

    def test_user_list_returns_paginated_results(self):
        response = self.client.get('/users/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['count'], 21)
        self.assertIsNone(response.data['previous'])
        self.assertIsNotNone(response.data['next'])
        self.assertEqual(len(response.data['results']), 20)
        self.assertIn('email', response.data['results'][0])

    def test_user_list_supports_page_size_parameter(self):
        response = self.client.get('/users/?page_size=1')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data['results']), 1)


class CurrentUserSerializerTests(APITestCase):
    def test_patient_without_clinic_memberships_gets_empty_memberships(self):
        user = User.objects.create_user(
            username='patient',
            email='patient@example.com',
            password='pass12345',
        )
        self.client.force_authenticate(user)

        response = self.client.get('/users/me/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('memberships', response.data)
        self.assertEqual(response.data['memberships'], [])
