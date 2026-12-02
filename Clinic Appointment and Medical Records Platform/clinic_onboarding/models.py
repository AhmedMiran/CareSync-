from django.db import models
from django.conf import settings

from clinics.models import Clinic, validate_timezone_name


class ClinicRequest(models.Model):
    class Status(models.TextChoices):
        PENDING_VERIFICATION = "PENDING_VERIFICATION", "Pending email verification"
        PENDING_REVIEW = "PENDING_REVIEW", "Pending review"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    clinic_name = models.CharField(max_length=150)
    clinic_email = models.EmailField()
    clinic_phone = models.CharField(max_length=20)
    clinic_address = models.TextField()
    timezone = models.CharField(
        max_length=64,
        default="UTC",
        validators=[validate_timezone_name],
    )
    contact_name = models.CharField(max_length=150)
    contact_email = models.EmailField()
    contact_role = models.CharField(max_length=100, blank=True)
    message = models.TextField(blank=True)
    verification_token_hash = models.CharField(max_length=64, blank=True)
    verification_token_expires_at = models.DateTimeField(null=True, blank=True)
    email_verified_at = models.DateTimeField(null=True, blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="reviewed_clinic_requests",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    rejection_reason = models.TextField(blank=True)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING_VERIFICATION,
        editable=False,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.clinic_name} ({self.get_status_display()})"


class ClinicAdminInvitation(models.Model):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        ACCEPTED = "ACCEPTED", "Accepted"

    clinic_request = models.OneToOneField(
        ClinicRequest,
        on_delete=models.PROTECT,
        related_name="admin_invitation",
    )
    clinic = models.ForeignKey(
        Clinic,
        on_delete=models.PROTECT,
        related_name="admin_invitations",
    )
    email = models.EmailField()
    token_hash = models.CharField(max_length=64, unique=True, null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(
        max_length=10,
        choices=Status.choices,
        default=Status.PENDING,
    )
    accepted_at = models.DateTimeField(null=True, blank=True)
    accepted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="accepted_clinic_admin_invitations",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.email} -> {self.clinic.name} ({self.get_status_display()})"
