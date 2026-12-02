from unittest.mock import patch

from django.db import OperationalError
from rest_framework import status
from rest_framework.test import APITestCase

from users.models import User


class HealthEndpointTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username='platform-admin',
            email='platform-admin@example.com',
            password='pass12345',
            is_platform_admin=True,
        )
        self.regular_user = User.objects.create_user(
            username='patient',
            email='patient@example.com',
            password='pass12345',
        )

    def test_platform_admin_receives_database_health(self):
        self.client.force_authenticate(self.admin)

        response = self.client.get('/health/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data,
            {'status': 'ok', 'database': 'connected'},
        )

    def test_non_admin_cannot_read_health(self):
        self.client.force_authenticate(self.regular_user)

        response = self.client.get('/health/')

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_database_error_returns_service_unavailable(self):
        self.client.force_authenticate(self.admin)

        with patch(
            'clinic_platform.views.connection.cursor',
            side_effect=OperationalError,
        ):
            response = self.client.get('/health/')

        self.assertEqual(
            response.status_code,
            status.HTTP_503_SERVICE_UNAVAILABLE,
        )
        self.assertEqual(
            response.data,
            {'status': 'error', 'database': 'unavailable'},
        )
