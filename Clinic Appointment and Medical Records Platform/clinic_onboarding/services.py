import hashlib
import secrets
import smtplib
from datetime import timedelta
from urllib.parse import urlencode

from django.conf import settings
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError

from clinic_onboarding.models import ClinicAdminInvitation, ClinicRequest
from clinics.models import Clinic, ClinicMembership


VERIFICATION_TOKEN_LIFETIME = timedelta(hours=24)
CLINIC_ADMIN_INVITATION_LIFETIME = timedelta(days=7)


class EmailServiceUnavailable(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_detail = "The verification email service is unavailable."
    default_code = "email_service_unavailable"


def _send_email(subject, message, recipient_email):
    if not settings.DEFAULT_FROM_EMAIL:
        raise EmailServiceUnavailable(
            "The email service is not configured."
        )
    if settings.EMAIL_BACKEND == (
        "communication.email_backends.gmail_api.GmailAPIEmailBackend"
    ) and not all(
        (
            settings.PLATFORM_GMAIL_REFRESH_TOKEN,
            settings.PLATFORM_GMAIL_ADDRESS,
            settings.GOOGLE_OAUTH_CLIENT_ID,
            settings.GOOGLE_OAUTH_CLIENT_SECRET,
        )
    ):
        raise EmailServiceUnavailable(
            "The email service is not configured."
        )

    try:
        sent_count = send_mail(
            subject=subject,
            message=message,
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[recipient_email],
            fail_silently=False,
        )
    except (OSError, smtplib.SMTPException) as exc:
        raise EmailServiceUnavailable(
            "The email could not be sent. Please try again."
        ) from exc

    if sent_count != 1:
        raise EmailServiceUnavailable(
            "The email could not be sent. Please try again."
        )


def send_verification_email(clinic_request, verification_page_url):
    raw_token = secrets.token_urlsafe(32)
    clinic_request.verification_token_hash = hashlib.sha256(
        raw_token.encode("utf-8")
    ).hexdigest()
    clinic_request.verification_token_expires_at = (
        timezone.now() + VERIFICATION_TOKEN_LIFETIME
    )
    clinic_request.save(
        update_fields=[
            "verification_token_hash",
            "verification_token_expires_at",
            "updated_at",
        ]
    )

    verification_url = (
        f"{verification_page_url}?{urlencode({'token': raw_token})}"
    )
    message = (
        f"Hello {clinic_request.contact_name},\n\n"
        "Please confirm your email address by opening this link and selecting "
        f"the confirmation button:\n{verification_url}\n\n"
        "This link expires in 24 hours."
    )

    _send_email(
        "Verify your clinic request email",
        message,
        clinic_request.contact_email,
    )


def approve_clinic_request(request_id, reviewer):
    with transaction.atomic():
        clinic_request = (
            ClinicRequest.objects.select_for_update()
            .filter(pk=request_id)
            .first()
        )
        if clinic_request is None:
            raise ValidationError({"request": "Clinic request not found."})
        if clinic_request.status != ClinicRequest.Status.PENDING_REVIEW:
            raise ValidationError(
                {"status": "Only requests pending review can be approved."}
            )
        if Clinic.objects.filter(email__iexact=clinic_request.clinic_email).exists():
            raise ValidationError(
                {"clinic_email": "A clinic already exists with this email."}
            )

        clinic = Clinic.objects.create(
            name=clinic_request.clinic_name,
            email=clinic_request.clinic_email,
            phone=clinic_request.clinic_phone,
            address=clinic_request.clinic_address,
            timezone=clinic_request.timezone,
        )
        raw_token = secrets.token_urlsafe(32)
        invitation = ClinicAdminInvitation.objects.create(
            clinic_request=clinic_request,
            clinic=clinic,
            email=clinic_request.contact_email,
            token_hash=hashlib.sha256(raw_token.encode("utf-8")).hexdigest(),
            expires_at=timezone.now() + CLINIC_ADMIN_INVITATION_LIFETIME,
        )

        clinic_request.status = ClinicRequest.Status.APPROVED
        clinic_request.reviewed_by = reviewer
        clinic_request.reviewed_at = timezone.now()
        clinic_request.save(
            update_fields=[
                "status",
                "reviewed_by",
                "reviewed_at",
                "updated_at",
            ]
        )

        invitation_url = (
            f"{settings.CLINIC_ADMIN_INVITATION_URL}"
            f"?{urlencode({'token': raw_token})}"
        )
        _send_email(
            "Your clinic request was approved",
            (
                f"Hello {clinic_request.contact_name},\n\n"
                f"Your request for {clinic.name} has been approved. "
                "Accept this invitation to become its clinic administrator:\n"
                f"{invitation_url}\n\n"
                "Sign in or create an account using this email address before "
                "accepting. This one-time link expires in 7 days."
            ),
            invitation.email,
        )

    return clinic_request, clinic, invitation


def reject_clinic_request(request_id, reviewer, reason=""):
    with transaction.atomic():
        clinic_request = (
            ClinicRequest.objects.select_for_update()
            .filter(pk=request_id)
            .first()
        )
        if clinic_request is None:
            raise ValidationError({"request": "Clinic request not found."})
        if clinic_request.status != ClinicRequest.Status.PENDING_REVIEW:
            raise ValidationError(
                {"status": "Only requests pending review can be rejected."}
            )

        clinic_request.status = ClinicRequest.Status.REJECTED
        clinic_request.reviewed_by = reviewer
        clinic_request.reviewed_at = timezone.now()
        clinic_request.rejection_reason = reason
        clinic_request.save(
            update_fields=[
                "status",
                "reviewed_by",
                "reviewed_at",
                "rejection_reason",
                "updated_at",
            ]
        )
        _send_email(
            "Update on your clinic request",
            (
                f"Hello {clinic_request.contact_name},\n\n"
                f"We're unable to approve the request for "
                f"{clinic_request.clinic_name} at this time."
                + (f"\n\nReason: {reason}" if reason else "")
            ),
            clinic_request.contact_email,
        )

    return clinic_request


def accept_clinic_admin_invitation(raw_token, user):
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    now = timezone.now()
    with transaction.atomic():
        invitation = (
            ClinicAdminInvitation.objects.select_for_update()
            .select_related("clinic")
            .filter(token_hash=token_hash)
            .first()
        )
        if (
            invitation is None
            or invitation.status != ClinicAdminInvitation.Status.PENDING
            or invitation.expires_at is None
            or invitation.expires_at <= now
        ):
            raise ValidationError(
                {"token": "This invitation is invalid or expired."}
            )
        if invitation.email.casefold() != user.email.casefold():
            raise PermissionDenied(
                "Sign in with the email address this invitation was sent to."
            )

        membership, _ = ClinicMembership.objects.get_or_create(
            user=user,
            clinic=invitation.clinic,
            role=ClinicMembership.Role.CLINIC_ADMIN,
        )
        if not membership.is_active:
            membership.is_active = True
            membership.save(update_fields=["is_active", "updated_at"])

        invitation.status = ClinicAdminInvitation.Status.ACCEPTED
        invitation.accepted_at = now
        invitation.accepted_by = user
        invitation.token_hash = None
        invitation.expires_at = None
        invitation.save(
            update_fields=[
                "status",
                "accepted_at",
                "accepted_by",
                "token_hash",
                "expires_at",
            ]
        )

    return invitation, membership


def send_invitation_acceptance_email(invitation, user):
    _send_email(
        "Clinic administrator invitation accepted",
        (
            f"Hello {user.get_full_name().strip() or user.email},\n\n"
            f"You are now a clinic administrator for {invitation.clinic.name}."
        ),
        invitation.email,
    )


def verify_clinic_request_token(raw_token):
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    now = timezone.now()

    with transaction.atomic():
        clinic_request = (
            ClinicRequest.objects.select_for_update()
            .filter(verification_token_hash=token_hash)
            .first()
        )
        if (
            clinic_request is None
            or clinic_request.status != ClinicRequest.Status.PENDING_VERIFICATION
            or clinic_request.verification_token_expires_at is None
            or clinic_request.verification_token_expires_at <= now
        ):
            raise ValidationError(
                {"token": "This verification link is invalid or expired."}
            )

        clinic_request.status = ClinicRequest.Status.PENDING_REVIEW
        clinic_request.email_verified_at = now
        clinic_request.verification_token_hash = ""
        clinic_request.verification_token_expires_at = None
        clinic_request.save(
            update_fields=[
                "status",
                "email_verified_at",
                "verification_token_hash",
                "verification_token_expires_at",
                "updated_at",
            ]
        )

    return clinic_request
