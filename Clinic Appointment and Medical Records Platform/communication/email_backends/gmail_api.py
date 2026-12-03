import base64
import logging

from django.conf import settings
from django.core.exceptions import ImproperlyConfigured
from django.core.mail.backends.base import BaseEmailBackend

from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2.credentials import Credentials
from googleapiclient.discovery import build

logger = logging.getLogger(__name__)

GOOGLE_TOKEN_URI = 'https://oauth2.googleapis.com/token'
GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send'


class GmailAPIEmailBackend(BaseEmailBackend):
    """Deliver Django email messages through the platform Gmail account."""

    def __init__(self, fail_silently=False, **kwargs):
        super().__init__(fail_silently=fail_silently)
        self._service = None

    def open(self):
        if self._service is not None:
            return False

        required_settings = (
            settings.PLATFORM_GMAIL_REFRESH_TOKEN,
            settings.PLATFORM_GMAIL_ADDRESS,
            settings.GOOGLE_OAUTH_CLIENT_ID,
            settings.GOOGLE_OAUTH_CLIENT_SECRET,
        )
        if not all(required_settings):
            raise ImproperlyConfigured(
                'Platform Gmail API email requires its refresh token, sender '
                'address, and Google OAuth client credentials.'
            )

        credentials = Credentials(
            token=None,
            refresh_token=settings.PLATFORM_GMAIL_REFRESH_TOKEN,
            token_uri=GOOGLE_TOKEN_URI,
            client_id=settings.GOOGLE_OAUTH_CLIENT_ID,
            client_secret=settings.GOOGLE_OAUTH_CLIENT_SECRET,
            scopes=[GMAIL_SEND_SCOPE],
        )
        try:
            credentials.refresh(GoogleRequest())
            self._service = build(
                'gmail',
                'v1',
                credentials=credentials,
                cache_discovery=False,
            )
        except Exception as exc:
            if self.fail_silently:
                logger.exception('Could not initialize platform Gmail API email.')
                return None
            raise OSError('Could not authenticate with the platform Gmail API.') from exc

        return True

    def close(self):
        self._service = None

    def send_messages(self, email_messages):
        if not email_messages:
            return 0

        opened = self.open()
        if opened is None:
            return 0

        sent_count = 0
        try:
            for email_message in email_messages:
                try:
                    sent = self._send(email_message)
                except Exception as exc:
                    if not self.fail_silently:
                        if isinstance(exc, OSError):
                            raise
                        raise OSError('Could not send email through the Gmail API.') from exc
                    logger.exception('Could not send email through the platform Gmail API.')
                else:
                    if not sent:
                        continue
                    sent_count += 1
        finally:
            if opened:
                self.close()

        return sent_count

    def _send(self, email_message):
        if not email_message.recipients():
            return False
        if not email_message.from_email:
            email_message.from_email = settings.DEFAULT_FROM_EMAIL

        try:
            raw_message = base64.urlsafe_b64encode(
                email_message.message().as_bytes()
            ).decode('ascii')
            self._service.users().messages().send(
                userId='me',
                body={'raw': raw_message},
            ).execute()
        except Exception as exc:
            raise OSError('Could not send email through the Gmail API.') from exc
        return True
