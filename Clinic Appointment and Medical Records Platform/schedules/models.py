import uuid

from django.db import models
from django.conf import settings
from django.db.models import F, Q
from django.core.exceptions import ValidationError
from clinics.models import Clinic, TimeStampedModel


class DoctorSchedule(TimeStampedModel):
    clinic = models.ForeignKey(Clinic, on_delete=models.CASCADE, related_name="schedules")
    doctor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="schedules")
    
    day_of_week = models.IntegerField(help_text="0=Monday, 6=Sunday")
    start_time = models.TimeField()
    end_time = models.TimeField()
    slot_duration_mins = models.IntegerField(default=30)
    is_active = models.BooleanField(default=True)

    class Meta:
        constraints = [
            # ADVANCED: Database-level rule preventing impossible time ranges
            models.CheckConstraint(
                condition=Q(end_time__gt=F('start_time')),
                name='schedule_end_time_after_start_time'
            ),
            # A doctor can't have two overlapping schedules on the same day in the same clinic
            models.UniqueConstraint(
                fields=['clinic', 'doctor', 'day_of_week', 'start_time'], 
                name='unique_doctor_shift_start'
            )
        ]

    def __str__(self):
        return f"Dr. {self.doctor.username} - Day {self.day_of_week} ({self.start_time} to {self.end_time})"


class DoctorLeave(TimeStampedModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    clinic = models.ForeignKey(
        Clinic,
        on_delete=models.CASCADE,
        related_name="doctor_leaves",
    )
    doctor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="doctor_leaves",
    )
    start_date = models.DateField()
    end_date = models.DateField()
    is_full_day = models.BooleanField(default=True)
    start_time = models.TimeField(null=True, blank=True)
    end_time = models.TimeField(null=True, blank=True)
    reason = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="created_doctor_leaves",
    )

    class Meta:
        ordering = ["-start_date", "-created_at"]
        indexes = [
            models.Index(fields=["clinic", "doctor", "start_date", "end_date"]),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(end_date__gte=F("start_date")),
                name="doctor_leave_end_date_on_or_after_start",
            ),
            models.CheckConstraint(
                condition=(
                    Q(
                        is_full_day=True,
                        start_time__isnull=True,
                        end_time__isnull=True,
                    )
                    | Q(
                        is_full_day=False,
                        start_date=F("end_date"),
                        start_time__isnull=False,
                        end_time__isnull=False,
                        end_time__gt=F("start_time"),
                    )
                ),
                name="doctor_leave_full_or_single_day_partial",
            ),
        ]

    def clean(self):
        super().clean()
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValidationError({
                "end_date": "End date must be on or after start date."
            })
        if self.is_full_day:
            if self.start_time is not None or self.end_time is not None:
                raise ValidationError({
                    "time": "Start and end times must be empty for full-day leave."
                })
        else:
            if self.start_date != self.end_date:
                raise ValidationError({
                    "is_full_day": "Date-range leave must be full-day."
                })
            if self.start_time is None or self.end_time is None:
                raise ValidationError({
                    "time": "Start and end times are required for partial-day leave."
                })
            if self.start_time >= self.end_time:
                raise ValidationError({
                    "end_time": "End time must be after start time."
                })

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)

    def __str__(self):
        return f"Dr. {self.doctor.username} leave at {self.clinic.name}: {self.start_date}"