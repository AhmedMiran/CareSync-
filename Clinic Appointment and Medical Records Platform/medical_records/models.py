import uuid
from django.db import models
from django.conf import settings
from clinics.models import Clinic, TimeStampedModel
from appointments.models import Appointment


class MedicalRecord(TimeStampedModel):
    """
    Represents an Electronic Health Record (EHR) created by a doctor during or after a consultation.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    
    clinic = models.ForeignKey(Clinic, on_delete=models.CASCADE, related_name='medical_records')
    appointment = models.OneToOneField(
        Appointment, 
        on_delete=models.SET_NULL, 
        null=True, 
        blank=True, 
        related_name='medical_record'
    )
    doctor = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        on_delete=models.CASCADE, 
        related_name='authored_medical_records'
    )
    patient = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        on_delete=models.CASCADE, 
        related_name='patient_medical_records'
    )

    symptoms = models.TextField(help_text="Patient reported symptoms")
    diagnosis = models.TextField(help_text="Doctor's clinical diagnosis")
    treatment_plan = models.TextField(blank=True, help_text="Recommended treatment or therapy")
    vital_signs = models.JSONField(
        default=dict, 
        blank=True, 
        help_text="JSON payload for vitals e.g., {'bp': '120/80', 'pulse': 72, 'temp': '98.6F'}"
    )
    notes = models.TextField(blank=True, help_text="Internal clinical notes")

    class Meta:
        ordering = ['-created_at']  
        indexes = [
            models.Index(fields=['-created_at']),
            models.Index(fields=['clinic', 'patient']),
            models.Index(fields=['clinic', 'doctor']),
        ]

    def __str__(self):
        return f"Medical Record ({self.id}) - Patient: {self.patient.get_full_name()} by Dr. {self.doctor.get_full_name()}"


class Prescription(TimeStampedModel):
    """
    Container for prescribed medications tied to a medical record.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    
    clinic = models.ForeignKey(Clinic, on_delete=models.CASCADE, related_name='prescriptions')
    medical_record = models.ForeignKey(
        MedicalRecord, 
        on_delete=models.CASCADE, 
        related_name='prescriptions'
    )
    doctor = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        on_delete=models.CASCADE, 
        related_name='issued_prescriptions'
    )
    patient = models.ForeignKey(
        settings.AUTH_USER_MODEL, 
        on_delete=models.CASCADE, 
        related_name='patient_prescriptions'
    )

    general_instructions = models.TextField(blank=True, help_text="Overall instructions e.g. Take after meals")

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f"Prescription ({self.id}) for {self.patient.get_full_name()}"


class PrescriptionItem(models.Model):
    """
    Individual medication item inside a prescription.
    """
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    prescription = models.ForeignKey(
        Prescription, 
        on_delete=models.CASCADE, 
        related_name='items'
    )
    medication_name = models.CharField(max_length=255)
    dosage = models.CharField(max_length=100, help_text="e.g. 500mg")
    frequency = models.CharField(max_length=100, help_text="e.g. Twice daily")
    duration = models.CharField(max_length=100, help_text="e.g. 7 days")
    instructions = models.CharField(max_length=255, blank=True, help_text="e.g. Before sleep")

    def __str__(self):
        return f"{self.medication_name} ({self.dosage}) - {self.frequency}"