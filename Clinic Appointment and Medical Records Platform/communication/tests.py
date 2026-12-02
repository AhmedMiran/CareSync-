from django.test import TestCase, override_settings
from django.test import tag
from unittest.mock import patch, MagicMock

from rest_framework import status
from rest_framework.test import APITestCase

from clinics.models import Clinic, ClinicMembership
from communication.models import ClinicEmailConfiguration, EmailMessageLog
from communication.utils.encryption import encrypt_token, decrypt_token
from users.models import User


class ClinicEmailConfigurationTests(TestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(
            name='Test Clinic',
            email='clinic@example.com',
            phone='1234567890',
            address='Main Street',
        )

    def test_create_email_configuration(self):
        from django.utils import timezone
        config = ClinicEmailConfiguration.objects.create(
            clinic=self.clinic,
            sender_email='clinic@gmail.com',
            sender_name='Test Clinic',
            encrypted_refresh_token='encrypted-token-123',
            is_connected=True,
            connected_at=timezone.now(),
        )
        self.assertEqual(config.clinic, self.clinic)
        self.assertEqual(config.sender_email, 'clinic@gmail.com')
        self.assertTrue(config.is_connected)
        self.assertIsNotNone(config.connected_at)
        self.assertIsNotNone(config.updated_at)

    def test_one_to_one_clinic_constraint(self):
        ClinicEmailConfiguration.objects.create(
            clinic=self.clinic,
            sender_email='clinic@gmail.com',
            encrypted_refresh_token='token',
            is_connected=True,
        )
        with self.assertRaises(Exception):
            ClinicEmailConfiguration.objects.create(
                clinic=self.clinic,
                sender_email='clinic2@gmail.com',
                encrypted_refresh_token='token2',
                is_connected=True,
            )


class EmailMessageLogTests(TestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(
            name='Test Clinic',
            email='clinic@example.com',
            phone='1234567890',
            address='Main Street',
        )

    def test_create_email_message_log(self):
        log = EmailMessageLog.objects.create(
            clinic=self.clinic,
            recipient='doctor@example.com',
            subject='Invitation',
            provider=EmailMessageLog.Provider.GMAIL,
            status=EmailMessageLog.Status.SENT,
        )
        self.assertEqual(log.clinic, self.clinic)
        self.assertEqual(log.provider, 'gmail')
        self.assertEqual(log.status, 'sent')
        self.assertIsNotNone(log.created_at)


class EncryptionTests(TestCase):
    def test_encrypt_decrypt_roundtrip(self):
        token = 'my-refresh-token-12345'
        encrypted = encrypt_token(token)
        decrypted = decrypt_token(encrypted)
        self.assertEqual(decrypted, token)
        self.assertNotEqual(encrypted, token)

    def test_encrypt_produces_different_output_each_time(self):
        token = 'my-refresh-token-12345'
        e1 = encrypt_token(token)
        e2 = encrypt_token(token)
        self.assertNotEqual(e1, e2)

    def test_decrypt_invalid_token_raises(self):
        with self.assertRaises(Exception):
            decrypt_token('not-valid-encrypted-token')


@override_settings(
    GOOGLE_OAUTH_CLIENT_ID='test-client-id',
    GOOGLE_OAUTH_CLIENT_SECRET='test-client-secret',
    GOOGLE_OAUTH_REDIRECT_URI='http://localhost:8000/communications/oauth/callback/',
    EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    DEFAULT_FROM_EMAIL='clinic@example.com',
    CLINIC_STAFF_INVITATION_URL='http://localhost:3000/staff-invitations/accept',
    EMAIL_TOKEN_ENCRYPTION_KEY='8rotN9ELl0UA5lfsSR2-vnn2pBYHzf1NiPEC0j7pnEs=',
)
class GmailConnectViewTests(APITestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(
            name='Test Clinic',
            email='clinic@example.com',
            phone='1234567890',
            address='Main Street',
        )
        self.admin = User.objects.create_user(
            username='clinic-admin',
            email='admin@clinic.example',
            password='pass12345',
        )
        ClinicMembership.objects.create(
            user=self.admin,
            clinic=self.clinic,
            role=ClinicMembership.Role.CLINIC_ADMIN,
            is_active=True,
        )
        self.url = '/communications/connect/'

    def test_connect_requires_authentication(self):
        response = self.client.get(f'{self.url}?clinic_id={self.clinic.id}')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_connect_requires_clinic_admin(self):
        other_user = User.objects.create_user(
            username='other',
            email='other@example.com',
            password='pass12345',
        )
        self.client.force_authenticate(other_user)
        response = self.client.get(f'{self.url}?clinic_id={self.clinic.id}')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_connect_returns_auth_url_for_clinic_admin(self):
        self.client.force_authenticate(self.admin)
        response = self.client.get(f'{self.url}?clinic_id={self.clinic.id}')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('auth_url', response.data)
        self.assertTrue(response.data['auth_url'].startswith('https://accounts.google.com'))

    def test_connect_requires_clinic_id(self):
        self.client.force_authenticate(self.admin)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


@override_settings(
    GOOGLE_OAUTH_CLIENT_ID='test-client-id',
    GOOGLE_OAUTH_CLIENT_SECRET='test-client-secret',
    GOOGLE_OAUTH_REDIRECT_URI='http://localhost:8000/communications/oauth/callback/',
    EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    DEFAULT_FROM_EMAIL='clinic@example.com',
    CLINIC_STAFF_INVITATION_URL='http://localhost:3000/staff-invitations/accept',
    EMAIL_TOKEN_ENCRYPTION_KEY='8rotN9ELl0UA5lfsSR2-vnn2pBYHzf1NiPEC0j7pnEs=',
)
class GmailStatusViewTests(APITestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(
            name='Test Clinic',
            email='clinic@example.com',
            phone='1234567890',
            address='Main Street',
        )
        self.admin = User.objects.create_user(
            username='clinic-admin',
            email='admin@clinic.example',
            password='pass12345',
        )
        ClinicMembership.objects.create(
            user=self.admin,
            clinic=self.clinic,
            role=ClinicMembership.Role.CLINIC_ADMIN,
            is_active=True,
        )
        self.url = '/communications/status/'

    def test_status_returns_disconnected_when_no_config(self):
        self.client.force_authenticate(self.admin)
        response = self.client.get(f'{self.url}?clinic_id={self.clinic.id}')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data['is_connected'])

    def test_status_returns_connected_when_config_exists(self):
        ClinicEmailConfiguration.objects.create(
            clinic=self.clinic,
            sender_email='clinic@gmail.com',
            encrypted_refresh_token='encrypted-token',
            is_connected=True,
        )
        self.client.force_authenticate(self.admin)
        response = self.client.get(f'{self.url}?clinic_id={self.clinic.id}')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data['is_connected'])
        self.assertEqual(response.data['sender_email'], 'clinic@gmail.com')

    def test_status_requires_clinic_admin(self):
        other_user = User.objects.create_user(
            username='other',
            email='other@example.com',
            password='pass12345',
        )
        self.client.force_authenticate(other_user)
        response = self.client.get(f'{self.url}?clinic_id={self.clinic.id}')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


@override_settings(
    GOOGLE_OAUTH_CLIENT_ID='test-client-id',
    GOOGLE_OAUTH_CLIENT_SECRET='test-client-secret',
    GOOGLE_OAUTH_REDIRECT_URI='http://localhost:8000/communications/oauth/callback/',
    EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
    DEFAULT_FROM_EMAIL='clinic@example.com',
    CLINIC_STAFF_INVITATION_URL='http://localhost:3000/staff-invitations/accept',
    EMAIL_TOKEN_ENCRYPTION_KEY='8rotN9ELl0UA5lfsSR2-vnn2pBYHzf1NiPEC0j7pnEs=',
)
class EmailServiceRoutingTests(TestCase):
    def setUp(self):
        self.clinic = Clinic.objects.create(
            name='Test Clinic',
            email='clinic@example.com',
            phone='1234567890',
            address='Main Street',
        )

    @patch('communication.services.gmail_service.get_clinic_credentials')
    @patch('communication.services.gmail_service.build')
    def test_email_uses_gmail_when_connected(self, mock_build, mock_creds):
        from communication.services.email_service import send_clinic_email

        mock_creds.return_value = MagicMock()
        mock_service = MagicMock()
        mock_build.return_value = mock_service
        mock_service.users().messages().send().execute.return_value = {'id': 'msg-123'}

        ClinicEmailConfiguration.objects.create(
            clinic=self.clinic,
            sender_email='clinic@gmail.com',
            encrypted_refresh_token='encrypted-token',
            is_connected=True,
        )

        result = send_clinic_email(
            clinic_id=str(self.clinic.id),
            recipient='doctor@example.com',
            subject='Invitation',
            body_text='Hello',
            sender_name='Test Clinic',
        )

        self.assertTrue(result['success'])
        self.assertEqual(result['provider'], 'gmail')
        mock_build.assert_called_once_with('gmail', 'v1', credentials=mock_creds.return_value, cache_discovery=False)

    @patch('communication.services.gmail_service.get_clinic_credentials')
    def test_email_falls_back_to_platform_smtp_when_not_connected(self, mock_creds):
        from communication.services.email_service import send_clinic_email

        mock_creds.return_value = None

        result = send_clinic_email(
            clinic_id=str(self.clinic.id),
            recipient='doctor@example.com',
            subject='Invitation',
            body_text='Hello',
            sender_name='Test Clinic',
        )

        self.assertTrue(result['success'])
        self.assertEqual(result['provider'], 'platform')

    @patch('communication.services.gmail_service.get_clinic_credentials')
    @patch('communication.services.gmail_service.build')
    def test_email_logs_created_for_gmail_send(self, mock_build, mock_creds):
        from communication.services.email_service import send_clinic_email

        mock_creds.return_value = MagicMock()
        mock_service = MagicMock()
        mock_build.return_value = mock_service
        mock_service.users().messages().send().execute.return_value = {'id': 'msg-123'}

        ClinicEmailConfiguration.objects.create(
            clinic=self.clinic,
            sender_email='clinic@gmail.com',
            encrypted_refresh_token='encrypted-token',
            is_connected=True,
        )

        send_clinic_email(
            clinic_id=str(self.clinic.id),
            recipient='doctor@example.com',
            subject='Invitation',
            body_text='Hello',
            sender_name='Test Clinic',
        )

        self.assertEqual(EmailMessageLog.objects.count(), 1)
        log = EmailMessageLog.objects.first()
        self.assertEqual(log.provider, 'gmail')
        self.assertEqual(log.status, 'sent')
        self.assertEqual(log.recipient, 'doctor@example.com')
