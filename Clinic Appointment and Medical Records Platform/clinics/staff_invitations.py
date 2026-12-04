import hashlib
import logging
import secrets
from datetime import timedelta
from urllib.parse import urlencode

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from clinics.models import Clinic, ClinicMembership, ClinicStaffInvitation
from clinics.permissions import is_platform_admin
from communication.services.email_service import send_clinic_email
from users.models import User


STAFF_INVITATION_LIFETIME = timedelta(days=7)

logger = logging.getLogger(__name__)


def _send_clinic_email(clinic, subject, message, recipient_email, source_type=None, source_id=None):
    """Send via clinic Gmail, with the platform email backend as fallback.

    Does not raise on failure: the invitation/business action should not be blocked
    by email delivery problems. Errors are logged and returned.
    """
    result = send_clinic_email(
        clinic_id=str(clinic.id),
        recipient=recipient_email,
        subject=subject,
        body_text=message,
        sender_name=clinic.name,
        source_type=source_type,
        source_id=source_id,
    )
    if not result.get("success"):
        logger.warning(
            "Clinic email failed to %s via %s: %s",
            recipient_email,
            result.get("provider", "unknown"),
            result.get("error_message", ""),
        )
    return result.get("success", False)


def create_staff_invitation(clinic_id, invited_by, validated_data):
    now = timezone.now()
    with transaction.atomic():
        clinic = (
            Clinic.objects.select_for_update()
            .filter(pk=clinic_id)
            .first()
        )
        if clinic is None:
            raise ValidationError({"clinic": "Clinic not found."})
        if not clinic.is_active:
            raise ValidationError(
                {"clinic": "Staff cannot be invited to an inactive clinic."}
            )

        email = validated_data["email"].strip().casefold()
        role = validated_data["role"]
        if (
            role == ClinicStaffInvitation.Role.CLINIC_ADMIN
            and is_platform_admin(invited_by)
        ):
            raise ValidationError({
                "role": (
                    "Platform administrators can invite doctors and "
                    "receptionists only."
                )
            })
        if ClinicStaffInvitation.objects.filter(
            clinic=clinic,
            email__iexact=email,
            role=role,
            status=ClinicStaffInvitation.Status.PENDING,
            expires_at__gt=now,
        ).exists():
            raise ValidationError(
                {"email": "A pending invitation already exists for this role."}
            )

        existing_user = User.objects.filter(email__iexact=email).first()
        if existing_user and ClinicMembership.objects.filter(
            user=existing_user,
            clinic=clinic,
            role=role,
            is_active=True,
        ).exists():
            raise ValidationError(
                {"email": "This user already has an active membership for this role."}
            )

        raw_token = secrets.token_urlsafe(32)
        invitation = ClinicStaffInvitation.objects.create(
            clinic=clinic,
            email=email,
            role=role,
            consultation_fee=validated_data["consultation_fee"],
            invited_by=invited_by,
            token_hash=hashlib.sha256(raw_token.encode("utf-8")).hexdigest(),
            expires_at=now + STAFF_INVITATION_LIFETIME,
        )
        invitation_url = (
            f"{settings.CLINIC_STAFF_INVITATION_URL}"
            f"?{urlencode({'token': raw_token})}"
        )
        email_sent = _send_clinic_email(
            clinic,
            f"Invitation to join {clinic.name}",
            (
                f"You have been invited to join {clinic.name} as a "
                f"{invitation.get_role_display()}.\n\n"
                "Open this link to accept the invitation:\n"
                f"{invitation_url}\n\n"
                "This one-time link expires in 7 days. If you do not have an "
                "account, you can register using this invitation."
            ),
            invitation.email,
            source_type='staff_invitation',
            source_id=invitation.id,
        )
        if email_sent:
            invitation.email_status = ClinicStaffInvitation.EmailStatus.SENT
            invitation.email_sent_at = timezone.now()
            invitation.email_error = None
        else:
            invitation.email_status = ClinicStaffInvitation.EmailStatus.FAILED
            invitation.email_error = "Email delivery failed"
        invitation.save(
            update_fields=["email_status", "email_sent_at", "email_error"]
        )

    return invitation


def accept_staff_invitation(raw_token, *, user=None, registration_data=None):
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    now = timezone.now()
    with transaction.atomic():
        invitation = (
            ClinicStaffInvitation.objects.select_for_update()
            .select_related("clinic")
            .filter(token_hash=token_hash)
            .first()
        )
        if (
            invitation is None
            or invitation.status != ClinicStaffInvitation.Status.PENDING
            or invitation.expires_at <= now
        ):
            raise ValidationError(
                {"token": "This invitation is invalid or expired."}
            )

        created_user = False
        if user is None:
            if User.objects.filter(email__iexact=invitation.email).exists():
                raise ValidationError({
                    "email": (
                        "An account already exists for this invitation. "
                        "Sign in with that account, then accept the invitation."
                    )
                })
            if registration_data is None:
                raise ValidationError(
                    {"registration": "Account details are required."}
                )

            username = registration_data["username"].strip()
            phone = registration_data.get("phone", "").strip()
            if User.objects.filter(username__iexact=username).exists():
                raise ValidationError({
                    "username": "A user with this username already exists."
                })
            if phone and User.objects.filter(phone=phone).exists():
                raise ValidationError({
                    "phone": "A user with this phone number already exists."
                })

            candidate = User(
                username=username,
                email=invitation.email,
                first_name=registration_data["first_name"],
                last_name=registration_data["last_name"],
                phone=phone or None,
            )
            try:
                validate_password(registration_data["password"], candidate)
            except DjangoValidationError as exc:
                raise ValidationError({"password": exc.messages}) from exc

            try:
                user = User.objects.create_user(
                    username=username,
                    email=invitation.email,
                    first_name=registration_data["first_name"],
                    last_name=registration_data["last_name"],
                    phone=phone or None,
                    password=registration_data["password"],
                    is_active=True,
                )
            except IntegrityError as exc:
                raise ValidationError(
                    {"account": "These account details are already in use."}
                ) from exc
            created_user = True
        elif invitation.email.casefold() != user.email.casefold():
            raise PermissionDenied(
                "Sign in with the email address this invitation was sent to."
            )

        membership, _ = ClinicMembership.objects.get_or_create(
            user=user,
            clinic=invitation.clinic,
            role=invitation.role,
            defaults={"consultation_fee": invitation.consultation_fee},
        )
        update_fields = []
        if not membership.is_active:
            membership.is_active = True
            update_fields.append("is_active")
        if membership.consultation_fee != invitation.consultation_fee:
            membership.consultation_fee = invitation.consultation_fee
            update_fields.append("consultation_fee")
        if update_fields:
            membership.save(update_fields=[*update_fields, "updated_at"])

        invitation.status = ClinicStaffInvitation.Status.ACCEPTED
        invitation.accepted_at = now
        invitation.accepted_by = user
        invitation.token_hash = None
        invitation.save(
            update_fields=[
                "status",
                "accepted_at",
                "accepted_by",
                "token_hash",
            ]
        )

    return invitation, membership, user, created_user


def send_staff_invitation_acceptance_email(invitation, user):
    name = user.get_full_name().strip() or user.email
    email_sent = _send_clinic_email(
        invitation.clinic,
        "Staff invitation accepted",
        (
            f"Hello {name},\n\n"
            f"You have joined {invitation.clinic.name} as "
            f"{invitation.get_role_display()}."
        ),
        invitation.email,
        source_type='staff_invitation',
        source_id=invitation.id,
    )
    if email_sent:
        invitation.email_status = ClinicStaffInvitation.EmailStatus.SENT
        invitation.email_sent_at = timezone.now()
        invitation.email_error = None
    else:
        invitation.email_status = ClinicStaffInvitation.EmailStatus.FAILED
        invitation.email_error = "Acceptance email delivery failed"
    invitation.save(
        update_fields=["email_status", "email_sent_at", "email_error"]
    )
    return email_sent


def revoke_staff_invitation(invitation):
    with transaction.atomic():
        invitation = (
            ClinicStaffInvitation.objects.select_for_update()
            .filter(pk=invitation.pk)
            .first()
        )
        if (
            invitation is None
            or invitation.status != ClinicStaffInvitation.Status.PENDING
            or invitation.expires_at <= timezone.now()
        ):
            raise ValidationError(
                {"invitation": "Only a pending, unexpired invitation can be revoked."}
            )

        invitation.status = ClinicStaffInvitation.Status.REVOKED
        invitation.revoked_at = timezone.now()
        invitation.token_hash = None
        invitation.save(
            update_fields=["status", "revoked_at", "token_hash"]
        )

    return invitation
