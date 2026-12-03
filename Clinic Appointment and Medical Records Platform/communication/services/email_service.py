import logging

from django.conf import settings
from django.core.mail import send_mail as django_send_mail
from django.utils import timezone

from clinics.models import Clinic
from communication.models import EmailMessageLog
from communication.services.gmail_service import send_email_via_gmail

logger = logging.getLogger(__name__)


def _get_clinic_or_none(clinic_id):
    if clinic_id is None:
        return None
    try:
        return Clinic.objects.get(pk=clinic_id)
    except Clinic.DoesNotExist:
        return None


def _log_email(clinic, recipient, subject, provider, status, error_message=None,
               source_type=None, source_id=None):
    log = EmailMessageLog.objects.create(
        clinic=clinic,
        recipient=recipient,
        subject=subject,
        provider=provider,
        status=status,
        error_message=error_message or '',
        sent_at=timezone.now() if status == EmailMessageLog.Status.SENT else None,
        source_type=source_type or '',
        source_id=source_id,
    )
    return log


def _has_connected_gmail(clinic):
    if clinic is None:
        return False
    try:
        config = clinic.email_configuration
    except Clinic.email_configuration.RelatedObjectDoesNotExist:
        return False
    return bool(config and config.is_connected and config.encrypted_refresh_token)


def send_clinic_email(
    clinic_id,
    recipient,
    subject,
    body_text,
    body_html=None,
    sender_name=None,
    source_type=None,
    source_id=None,
):
    """
    Centralized email router for clinic-related emails.

    Decision logic:
      1. If the clinic has a connected Gmail account → send via Gmail API.
      2. Otherwise → use the platform Gmail API Django email backend.

    Returns a dict: {success, provider, error_message, message_log_id}
    """
    clinic = _get_clinic_or_none(clinic_id)
    platform_sender_email = (
        getattr(settings, 'DEFAULT_FROM_EMAIL', None)
        or getattr(settings, 'PLATFORM_GMAIL_ADDRESS', '')
    )

    if _has_connected_gmail(clinic):
        provider = EmailMessageLog.Provider.GMAIL
        clinic_sender_email = clinic.email_configuration.sender_email
        success, error = send_email_via_gmail(
            clinic=clinic,
            sender_email=clinic_sender_email,
            sender_name=sender_name or '',
            recipient=recipient,
            subject=subject,
            body_text=body_text,
            body_html=body_html,
        )
        log = _log_email(clinic, recipient, subject, provider,
                   EmailMessageLog.Status.SENT if success else EmailMessageLog.Status.FAILED,
                   error, source_type=source_type, source_id=source_id)
        return {
            'success': success,
            'provider': provider,
            'error_message': error or '',
            'message_log_id': str(log.id),
        }

    # Fall back to the platform-level Django email backend.
    provider = EmailMessageLog.Provider.PLATFORM
    try:
        django_send_mail(
            subject=subject,
            message=body_text,
            from_email=platform_sender_email,
            recipient_list=[recipient],
            html_message=body_html,
            fail_silently=False,
        )
        log = _log_email(clinic, recipient, subject, provider, EmailMessageLog.Status.SENT,
                         source_type=source_type, source_id=source_id)
        return {
            'success': True,
            'provider': provider,
            'error_message': '',
            'message_log_id': str(log.id),
        }
    except Exception as exc:
        logger.exception("Platform email send failed for clinic %s to %s", clinic_id, recipient)
        log = _log_email(clinic, recipient, subject, provider,
                   EmailMessageLog.Status.FAILED, str(exc),
                   source_type=source_type, source_id=source_id)
        return {
            'success': False,
            'provider': provider,
            'error_message': str(exc),
            'message_log_id': str(log.id),
        }


def send_platform_email(recipient, subject, body_text, body_html=None, sender_name=None):
    """
    Send a platform-level email using Django's configured email backend.
    Used for Djoser, registration, password reset, onboarding emails.
    Does NOT log to EmailMessageLog (platform-level, no clinic scope).
    """
    sender_email = (
        getattr(settings, 'DEFAULT_FROM_EMAIL', None)
        or getattr(settings, 'PLATFORM_GMAIL_ADDRESS', '')
    )
    from_email = f"{sender_name} <{sender_email}>" if sender_name else sender_email
    try:
        django_send_mail(
            subject=subject,
            message=body_text,
            from_email=from_email,
            recipient_list=[recipient],
            html_message=body_html,
            fail_silently=False,
        )
        return True, None
    except Exception as exc:
        logger.exception("Platform email send failed to %s", recipient)
        return False, str(exc)
