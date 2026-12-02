import uuid
from django.db import models
from django.conf import settings
from clinics.models import Clinic, TimeStampedModel

class Appointment(TimeStampedModel):
    STATUS_CHOICES = (
        ('PENDING_PAYMENT', 'Pending Payment'),
        ('PENDING', 'Pending'),
        ('CONFIRMED', 'Confirmed'),
        ('CANCELLED', 'Cancelled'),
        ('PAYMENT_FAILED', 'Payment Failed'),
        ('COMPLETED', 'Completed'),
        ('NO_SHOW', 'No Show'),
    )

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    
    # Foreign Keys linking Multi-Tenant core
    clinic = models.ForeignKey(Clinic, on_delete=models.CASCADE, related_name='appointments')
    doctor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='doctor_appointments')
    patient = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='patient_appointments')

    # Date and Slot Timing
    appointment_date = models.DateField()
    start_time = models.TimeField()
    end_time = models.TimeField()
    
    reason = models.TextField(blank=True, help_text="Reason for the visit")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default='PENDING')
    cancellation_actor_role = models.CharField(max_length=20, blank=True, default='')
    cancellation_reason = models.TextField(blank=True, default='')

    class Meta:
        ordering = ['-appointment_date', '-start_time']
        constraints = [
            # Prevents double-booking the exact same doctor slot on the same date
            models.UniqueConstraint(
                fields=['doctor', 'clinic', 'appointment_date', 'start_time'],
                condition=models.Q(status__in=['PENDING_PAYMENT', 'PENDING', 'CONFIRMED']),
                name='prevent_double_booking'
            )
        ]

    def __str__(self):
        return f"Appointment ({self.status}): Patient {self.patient.username} with Dr. {self.doctor.username} on {self.appointment_date}"
