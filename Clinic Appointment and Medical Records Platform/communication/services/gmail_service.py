import base64
import logging
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

from django.conf import settings
from django.core.signing import BadSignature, SignatureExpired, TimestampSigner
from django.utils import timezone
from rest_framework.exceptions import ValidationError as RestFrameworkValidationError

from google.oauth2.credentials import Credentials
from google.auth.transport.requests import Request as GoogleRequest
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

from communication.models import ClinicEmailConfiguration
from communication.utils.encryption import decrypt_token

logger = logging.getLogger(__name__)

GOOGLE_TOKEN_URI = 'https://oauth2.googleapis.com/token'
GOOGLE_USERINFO_URI = 'https://www.googleapis.com/oauth2/v2/userinfo'
STATE_MAX_AGE_SECONDS = 600  # 10 minutes


def _signer():
    return TimestampSigner(key=settings.SECRET_KEY)


def make_oauth_state(clinic_id, user_id):
    """Create a signed, time-bound state token binding clinic + admin."""
    payload = f"{clinic_id}:{user_id}"
    return _signer().sign(payload)


def verify_oauth_state(state):
    """Verify and decode an OAuth state token. Returns (clinic_id, user_id)."""
    try:
        payload = _signer().unsign(state, max_age=STATE_MAX_AGE_SECONDS)
    except (BadSignature, SignatureExpired) as exc:
        raise ValueError("Invalid or expired OAuth state.") from exc
    parts = payload.split(':')
    if len(parts) != 2:
        raise ValueError("Invalid OAuth state payload.")
    return parts[0], parts[1]


def build_authorization_url(clinic_id, user_id, redirect_uri):
    """Build Google OAuth consent URL with offline access and forced consent."""
    from google_auth_oauthlib.flow import Flow

    state = make_oauth_state(clinic_id, user_id)
    flow = Flow.from_client_config(
        {
            'web': {
                'client_id': settings.GOOGLE_OAUTH_CLIENT_ID,
                'client_secret': settings.GOOGLE_OAUTH_CLIENT_SECRET,
                'auth_uri': 'https://accounts.google.com/o/oauth2/v2/auth',
                'token_uri': GOOGLE_TOKEN_URI,
                'redirect_uris': [redirect_uri],
            }
        },
        scopes=settings.GOOGLE_OAUTH_SCOPES,
        autogenerate_code_verifier=False,
    )
    flow.redirect_uri = redirect_uri
    auth_url, _ = flow.authorization_url(
        access_type='offline',
        include_granted_scopes='true',
        prompt='consent',
        state=state,
    )
    return auth_url


def exchange_code_for_tokens(code, redirect_uri):
    """Exchange an authorization code for access + refresh tokens."""
    import os

    from google_auth_oauthlib.flow import Flow

    flow = Flow.from_client_config(
        {
            'web': {
                'client_id': settings.GOOGLE_OAUTH_CLIENT_ID,
                'client_secret': settings.GOOGLE_OAUTH_CLIENT_SECRET,
                'auth_uri': 'https://accounts.google.com/o/oauth2/v2/auth',
                'token_uri': GOOGLE_TOKEN_URI,
                'redirect_uris': [redirect_uri],
            }
        },
        scopes=settings.GOOGLE_OAUTH_SCOPES,
        autogenerate_code_verifier=False,
    )
    flow.redirect_uri = redirect_uri
    prev = os.environ.get('OAUTHLIB_RELAX_TOKEN_SCOPE')
    os.environ['OAUTHLIB_RELAX_TOKEN_SCOPE'] = '1'
    try:
        flow.fetch_token(code=code)
    finally:
        if prev is None:
            os.environ.pop('OAUTHLIB_RELAX_TOKEN_SCOPE', None)
        else:
            os.environ['OAUTHLIB_RELAX_TOKEN_SCOPE'] = prev
    credentials = flow.credentials
    return {
        'access_token': credentials.token,
        'refresh_token': credentials.refresh_token,
        'token_uri': credentials.token_uri,
        'client_id': credentials.client_id,
        'client_secret': credentials.client_secret,
        'scopes': list(credentials.scopes or []),
    }


def get_google_user_info(access_token):
    """Fetch the authenticated user's email from Google."""
    import requests

    resp = requests.get(
        GOOGLE_USERINFO_URI,
        headers={'Authorization': f'Bearer {access_token}'},
        timeout=10,
    )
    if resp.status_code != 200:
        logger.error("Google userinfo failed: %s %s", resp.status_code, resp.text)
        raise ValueError("Failed to retrieve email from Google.")
    data = resp.json()
    return {
        'email': data.get('email'),
        'verified_email': data.get('verified_email', False),
    }


def get_clinic_credentials(clinic):
    """
    Build google.oauth2.credentials.Credentials from a clinic's stored,
    encrypted refresh token. The credentials object auto-refreshes the
    access token when needed.
    """
    try:
        config = ClinicEmailConfiguration.objects.get(clinic=clinic)
    except ClinicEmailConfiguration.DoesNotExist:
        return None

    if not config.is_connected or not config.encrypted_refresh_token:
        return None

    try:
        refresh_token = decrypt_token(config.encrypted_refresh_token)
    except RestFrameworkValidationError:
        logger.warning(
            "Could not decrypt Gmail refresh token for clinic %s; check the "
            "encryption key and reconnect the clinic account.",
            clinic.id,
        )
        return None

    credentials = Credentials(
        token=None,
        refresh_token=refresh_token,
        token_uri=GOOGLE_TOKEN_URI,
        client_id=settings.GOOGLE_OAUTH_CLIENT_ID,
        client_secret=settings.GOOGLE_OAUTH_CLIENT_SECRET,
        scopes=settings.GOOGLE_OAUTH_SCOPES,
    )

    # Proactively refresh so we surface config errors early.
    try:
        credentials.refresh(GoogleRequest())
    except Exception as exc:
        logger.warning(
            "Gmail credentials refresh failed for clinic %s: %s",
            clinic.id,
            exc,
        )
        return None

    return credentials


def send_email_via_gmail(clinic, sender_email, sender_name, recipient, subject, body_text, body_html=None):
    """
    Send an email through the clinic's connected Gmail account using the Gmail API.
    Returns (success, error_message).
    """
    credentials = get_clinic_credentials(clinic)
    if credentials is None:
        return False, "Clinic Gmail account is not connected or token is invalid."

    try:
        service = build('gmail', 'v1', credentials=credentials, cache_discovery=False)

        message = MIMEMultipart('alternative')
        message['To'] = recipient
        message['From'] = f"{sender_name} <{sender_email}>" if sender_name else sender_email
        message['Subject'] = subject

        message.attach(MIMEText(body_text, 'plain'))
        if body_html:
            message.attach(MIMEText(body_html, 'html'))

        raw = base64.urlsafe_b64encode(message.as_bytes()).decode()
        service.users().messages().send(userId='me', body={'raw': raw}).execute()

        return True, None
    except HttpError as exc:
        logger.error("Gmail API error for clinic %s: %s", clinic.id, exc)
        return False, f"Gmail API error: {exc.resp.status}"
    except Exception as exc:
        logger.exception("Unexpected Gmail send error for clinic %s", clinic.id)
        return False, str(exc)


def revoke_clinic_credentials(clinic):
    """
    Revoke the clinic's refresh token with Google and clear local storage.
    Returns True if revocation attempted (regardless of Google response).
    """
    try:
        config = ClinicEmailConfiguration.objects.get(clinic=clinic)
    except ClinicEmailConfiguration.DoesNotExist:
        return True

    refresh_token = None
    if config.encrypted_refresh_token:
        try:
            refresh_token = decrypt_token(config.encrypted_refresh_token)
        except Exception:
            refresh_token = None

    if refresh_token:
        import requests

        try:
            requests.post(
                'https://oauth2.googleapis.com/revoke',
                params={'token': refresh_token},
                timeout=10,
            )
        except Exception as exc:
            logger.warning("Google token revocation failed for clinic %s: %s", clinic.id, exc)

    config.encrypted_refresh_token = None
    config.is_connected = False
    config.connected_at = None
    config.save(update_fields=['encrypted_refresh_token', 'is_connected', 'connected_at', 'updated_at'])
    return True
