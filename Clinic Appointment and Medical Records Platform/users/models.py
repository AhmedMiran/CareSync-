import uuid
from django.contrib.auth.models import AbstractUser
from django.db import models

class User(AbstractUser):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    phone = models.CharField(max_length=20, unique=True, null=True, blank=True)
    is_platform_admin = models.BooleanField(default=False)
    email = models.EmailField(unique=True)
    
    # Sets EMAIL as the field used for LOGGING IN
    USERNAME_FIELD = 'email'
    # We will track created/updated automatically
    updated_at = models.DateTimeField(auto_now=True)

    REQUIRED_FIELDS = ['username', 'first_name', 'last_name']

    def __str__(self):
        return self.email or self.username
    
    @property
    def is_doctor(self):
        if hasattr(self, '_jwt_roles'):
            return 'DOCTOR' in self._jwt_roles
        # Fallback for unit tests or management commands (non-HTTP)
        return self.memberships.filter(role='DOCTOR', is_active=True).exists()

    @property
    def admin_clinic_ids(self):
        if hasattr(self, '_jwt_admin_clinic_ids'):
            return self._jwt_admin_clinic_ids
        # Fallback for non-HTTP calls
        return list(self.memberships.filter(role='CLINIC_ADMIN', is_active=True).values_list('clinic_id', flat=True))

class PatientProfile(models.Model):
    class Gender(models.TextChoices):
        MALE = "MALE", "Male"
        FEMALE = "FEMALE", "Female"
        OTHER = "OTHER", "Other"

    # OneToOne ensures a user can only have ONE patient profile
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="patient_profile")
    date_of_birth = models.DateField(null=True, blank=True)
    gender = models.CharField(max_length=10, choices=Gender.choices, blank=True)
    blood_group = models.CharField(max_length=5, blank=True)
    emergency_contact = models.CharField(max_length=20, blank=True)

    def __str__(self):
        return f"Patient Profile: {self.user.username}"

class DoctorProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="doctor_profile")
    license_number = models.CharField(max_length=50, unique=True)
    specialization = models.CharField(max_length=100)
    bio = models.TextField(blank=True)

    def __str__(self):
        return f"Dr. {self.user.get_full_name()} ({self.specialization})"