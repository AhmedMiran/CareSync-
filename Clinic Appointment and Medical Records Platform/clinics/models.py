import uuid
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.core.exceptions import ValidationError
from django.db import models
from django.conf import settings
from django.utils import timezone


def validate_timezone_name(value):
    try:
        ZoneInfo(value)
    except (ValueError, ZoneInfoNotFoundError) as exc:
        raise ValidationError("Enter a valid IANA time zone.") from exc


# ADVANCED: Abstract Base Class. 
# This will not create a database table. Other models will inherit these fields.
class TimeStampedModel(models.Model):
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True

class Clinic(TimeStampedModel):
    # class ClosureStatus(models.TextChoices):
    #     Active = "Active", "ACTIVE"
    #     Disabled = "Disabled", "DISABLED"
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=150)
    email = models.EmailField(unique=True)
    phone = models.CharField(max_length=20)
    address = models.TextField()
    timezone = models.CharField(
        max_length=64,
        default="UTC",
        validators=[validate_timezone_name],
    )
    is_active = models.BooleanField(default=True)
    # closure_status = models.CharField(
    #     max_length=20,
    #     choices=ClosureStatus.choices,
    #     default=ClosureStatus.Active,
    # )
    # disabled_until = models.DateField(null=True, blank=True)
    # closure_reason = models.TextField( blank=True)

    def __str__(self):
        return self.name

class ClinicMembership(TimeStampedModel):
    class Role(models.TextChoices):
        CLINIC_ADMIN = "CLINIC_ADMIN", "Clinic Admin"
        DOCTOR = "DOCTOR", "Doctor"
        RECEPTIONIST = "RECEPTIONIST", "Receptionist"
        PATIENT = "PATIENT", "Patient"

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="memberships")
    clinic = models.ForeignKey(Clinic, on_delete=models.CASCADE, related_name="memberships")
    role = models.CharField(max_length=20, choices=Role.choices)
    is_active = models.BooleanField(default=True)
    consultation_fee = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=0,
        help_text="Appointment fee for doctor memberships at this clinic."
    )

    class Meta:
        # ADVANCED: Modern replacement for unique_together
        constraints = [
            models.UniqueConstraint(fields=['user', 'clinic', 'role'], name='unique_clinic_membership')
        ]
        # Indexing to speed up permission lookups
        indexes = [
            models.Index(fields=['user', 'clinic']),
        ]

    def __str__(self):
        return f"{self.user.username} - {self.role} @ {self.clinic.name}"   


class ClinicClosure(TimeStampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    clinic = models.ForeignKey(
        Clinic,
        on_delete=models.CASCADE,
        related_name="closures",
    )
    closure_date = models.DateField()
    is_full_day = models.BooleanField(default=True)
    start_time = models.TimeField(null=True, blank=True)
    end_time = models.TimeField(null=True, blank=True)
    reason = models.TextField(blank=True)

    class Meta:
        ordering = ["-closure_date", "-created_at"]
        indexes = [
            models.Index(fields=["clinic", "closure_date"]),
        ]

    def clean(self):
        super().clean()
        if not self.is_full_day:
            if not self.start_time or not self.end_time:
                raise ValidationError({
                    "time": "start_time and end_time are required for partial-day closures."
                })
            if self.start_time >= self.end_time:
                raise ValidationError({
                    "end_time": "end_time must be after start_time."
                })
        else:
            if self.start_time is not None or self.end_time is not None:
                raise ValidationError({
                    "time": "start_time and end_time must be empty for full-day closures."
                })

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)

    @property
    def is_closed_all_day(self):
        return self.is_full_day

    def __str__(self):
        if self.is_full_day:
            return f"{self.clinic.name} closed all day {self.closure_date}"
        return f"{self.clinic.name} closed {self.closure_date} {self.start_time}-{self.end_time}"


class ClinicStaffInvitation(models.Model):
    class Role(models.TextChoices):
        CLINIC_ADMIN = "CLINIC_ADMIN", "Clinic Admin"
        DOCTOR = "DOCTOR", "Doctor"
        RECEPTIONIST = "RECEPTIONIST", "Receptionist"

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        ACCEPTED = "ACCEPTED", "Accepted"
        REVOKED = "REVOKED", "Revoked"

    class EmailStatus(models.TextChoices):
        PENDING = "PENDING", "Email Pending"
        SENT = "SENT", "Email Sent"
        FAILED = "FAILED", "Email Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    clinic = models.ForeignKey(
        Clinic,
        on_delete=models.CASCADE,
        related_name="staff_invitations",
    )
    email = models.EmailField()
    role = models.CharField(max_length=20, choices=Role.choices)
    consultation_fee = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        default=0,
    )
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        on_delete=models.SET_NULL,
        related_name="sent_clinic_staff_invitations",
    )
    token_hash = models.CharField(max_length=64, unique=True, null=True, blank=True)
    status = models.CharField(
        max_length=10,
        choices=Status.choices,
        default=Status.PENDING,
    )
    email_status = models.CharField(
        max_length=10,
        choices=EmailStatus.choices,
        default=EmailStatus.PENDING,
    )
    email_error = models.TextField(blank=True, null=True)
    email_sent_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField()
    accepted_at = models.DateTimeField(null=True, blank=True)
    accepted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="accepted_clinic_staff_invitations",
    )
    revoked_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    @property
    def is_pending(self):
        return (
            self.status == self.Status.PENDING
            and self.expires_at > timezone.now()
        )

    def __str__(self):
        return f"{self.email} - {self.role} @ {self.clinic.name}"

