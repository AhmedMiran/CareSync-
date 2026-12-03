import base64
from types import SimpleNamespace

from django.test import SimpleTestCase, TestCase, override_settings
from django.test import tag
from unittest.mock import patch, MagicMock
from django.core.exceptions import ImproperlyConfigured
from django.core.mail import EmailMessage, send_mail

from rest_framework import status
from rest_framework.exceptions import ValidationError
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
    PLATFORM_GMAIL_REFRESH_TOKEN='platform-refresh-token',
    PLATFORM_GMAIL_ADDRESS='platform@example.com',
    GOOGLE_OAUTH_CLIENT_ID='test-client-id',
    GOOGLE_OAUTH_CLIENT_SECRET='test-client-secret',
    DEFAULT_FROM_EMAIL='platform@example.com',
    EMAIL_BACKEND='communication.email_backends.gmail_api.GmailAPIEmailBackend',
)
class GmailAPIEmailBackendTests(SimpleTestCase):
    @patch('communication.email_backends.gmail_api.build')
    @patch('communication.email_backends.gmail_api.GoogleRequest')
    @patch('communication.email_backends.gmail_api.Credentials')
    def test_sends_django_message_through_gmail_api(
        self,
        mock_credentials_class,
        mock_google_request,
        mock_build,
    ):
        credentials = MagicMock()
        mock_credentials_class.return_value = credentials
        service = MagicMock()
        mock_build.return_value = service

        sent_count = send_mail(
            subject='Activation',
            message='Activate your account',
            from_email='platform@example.com',
            recipient_list=['patient@example.com'],
        )

        self.assertEqual(sent_count, 1)
        credentials.refresh.assert_called_once_with(mock_google_request.return_value)
        mock_build.assert_called_once_with(
            'gmail',
            'v1',
            credentials=credentials,
            cache_discovery=False,
        )
        send_request = service.users().messages().send
        send_request.assert_called_once()
        self.assertEqual(send_request.call_args.kwargs['userId'], 'me')
        raw_message = send_request.call_args.kwargs['body']['raw']
        decoded_message = base64.urlsafe_b64decode(raw_message).decode('utf-8')
        self.assertIn('Activate your account', decoded_message)

    @override_settings(PLATFORM_GMAIL_REFRESH_TOKEN='')
    def test_missing_platform_token_is_reported_as_configuration_error(self):
        from communication.email_backends.gmail_api import GmailAPIEmailBackend

        message = EmailMessage(
            subject='Test',
            body='Body',
            to=['patient@example.com'],
        )
        with self.assertRaises(ImproperlyConfigured):
            GmailAPIEmailBackend().send_messages([message])


@override_settings(
    DEFAULT_FROM_EMAIL='caresync@example.com',
    PLATFORM_GMAIL_ADDRESS='caresync@example.com',
)
class ClinicEmailSenderRoutingTests(SimpleTestCase):
    def test_connected_clinic_uses_its_own_sender_address(self):
        from communication.services.email_service import send_clinic_email

        clinic = SimpleNamespace(
            email_configuration=SimpleNamespace(sender_email='clinic@gmail.com')
        )
        with (
            patch('communication.services.email_service._get_clinic_or_none', return_value=clinic),
            patch('communication.services.email_service._has_connected_gmail', return_value=True),
            patch(
                'communication.services.email_service.send_email_via_gmail',
                return_value=(True, None),
            ) as mock_gmail_send,
            patch(
                'communication.services.email_service._log_email',
                return_value=SimpleNamespace(id='test-log-id'),
            ),
        ):
            result = send_clinic_email(
                clinic_id='clinic-id',
                recipient='doctor@example.com',
                subject='Invitation',
                body_text='Hello',
                sender_name='Example Clinic',
            )

        self.assertTrue(result['success'])
        self.assertEqual(result['provider'], 'gmail')
        self.assertEqual(
            mock_gmail_send.call_args.kwargs['sender_email'],
            'clinic@gmail.com',
        )


class ClinicCredentialDecryptionTests(SimpleTestCase):
    @patch(
        'communication.services.gmail_service.decrypt_token',
        side_effect=ValidationError('Encryption key mismatch.'),
    )
    @patch('communication.services.gmail_service.ClinicEmailConfiguration.objects.get')
    def test_bad_encryption_key_does_not_raise_from_gmail_credential_loader(
        self,
        mock_get_config,
        mock_decrypt,
    ):
        from communication.services.gmail_service import get_clinic_credentials

        mock_get_config.return_value = SimpleNamespace(
            is_connected=True,
            encrypted_refresh_token='encrypted-value',
        )

        credentials = get_clinic_credentials(SimpleNamespace(id='clinic-id'))

        self.assertIsNone(credentials)
        mock_decrypt.assert_called_once_with('encrypted-value')


@override_settings(
    DOMAIN='fallback.example',
    SITE_NAME='CareSync',
    DJOSER={
        'ACTIVATION_URL': 'activate/{uid}/{token}',
        'EMAIL_FRONTEND_DOMAIN': 'frontend.example',
        'EMAIL_FRONTEND_PROTOCOL': 'https',
        'PASSWORD_RESET_CONFIRM_URL': 'password/reset/confirm/{uid}/{token}',
        'USERNAME_RESET_CONFIRM_URL': 'email/reset/confirm/{uid}/{token}',
    },
)
class ActivationEmailLinkTests(SimpleTestCase):
    def test_activation_email_uses_explicit_https_frontend_url(self):
        from djoser.email import ActivationEmail

        email = ActivationEmail(
            context={
                'user': User(
                    pk=123,
                    password='not-a-real-password-hash',
                    last_login=None,
                    email='test@example.com',
                )
            },
        )

        context = email.get_context_data()

        self.assertEqual(context['protocol'], 'https')
        self.assertEqual(context['domain'], 'frontend.example')
        self.assertTrue(context['url'].startswith('activate/'))

    def test_password_reset_email_uses_frontend_confirmation_route(self):
        from djoser.email import PasswordResetEmail

        email = PasswordResetEmail(
            context={
                'user': User(
                    pk=123,
                    password='not-a-real-password-hash',
                    last_login=None,
                    email='test@example.com',
                )
            },
        )

        context = email.get_context_data()

        self.assertEqual(context['protocol'], 'https')
        self.assertEqual(context['domain'], 'frontend.example')
        self.assertTrue(
            context['url'].startswith('password/reset/confirm/')
        )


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
        raw_message = mock_service.users().messages().send.call_args.kwargs['body']['raw']
        decoded_message = base64.urlsafe_b64decode(raw_message).decode('utf-8')
        self.assertIn('From: Test Clinic <clinic@gmail.com>', decoded_message)
        self.assertNotIn('clinic@example.com', decoded_message)

    @patch('communication.services.gmail_service.get_clinic_credentials')
    def test_email_falls_back_to_platform_gmail_api_when_not_connected(self, mock_creds):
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
