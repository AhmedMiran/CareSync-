import uuid

from django.conf import settings
from django.db import models
from django.utils import timezone

from clinics.models import Clinic


class ClinicEmailConfiguration(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    clinic = models.OneToOneField(
        Clinic,
        on_delete=models.CASCADE,
        related_name='email_configuration',
    )

    sender_email = models.EmailField()
    sender_name = models.CharField(max_length=100, blank=True, default='')

    encrypted_refresh_token = models.TextField(blank=True, null=True)
    is_connected = models.BooleanField(default=False)
    connected_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'Clinic Email Configuration'
        verbose_name_plural = 'Clinic Email Configurations'

    def __str__(self):
        return f"Email config for {self.clinic.name} ({'connected' if self.is_connected else 'disconnected'})"


class EmailMessageLog(models.Model):
    class Provider(models.TextChoices):
        PLATFORM = 'platform', 'Platform Gmail API'
        GMAIL = 'gmail', 'Gmail API'

    class Status(models.TextChoices):
        PENDING = 'pending', 'Pending'
        SENT = 'sent', 'Sent'
        FAILED = 'failed', 'Failed'

    class SourceType(models.TextChoices):
        STAFF_INVITATION = 'staff_invitation', 'Staff Invitation'

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)

    clinic = models.ForeignKey(
        Clinic,
        on_delete=models.CASCADE,
        related_name='email_logs',
        null=True,
        blank=True,
    )

    recipient = models.EmailField()
    subject = models.CharField(max_length=255)
    provider = models.CharField(max_length=20, choices=Provider.choices)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    error_message = models.TextField(blank=True, null=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    source_type = models.CharField(max_length=50, choices=SourceType.choices, blank=True, null=True)
    source_id = models.UUIDField(blank=True, null=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [
            models.Index(fields=['clinic', 'status']),
            models.Index(fields=['provider', 'status']),
            models.Index(fields=['created_at']),
            models.Index(fields=['source_type', 'source_id']),
        ]

    def __str__(self):
        return f"{self.provider} → {self.recipient} ({self.status})"
