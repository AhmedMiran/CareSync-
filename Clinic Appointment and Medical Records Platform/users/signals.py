from django.db.models.signals import post_save
from django.dispatch import receiver
from users.models import User, PatientProfile

@receiver(post_save, sender=User)
def create_patient_profile(sender, instance, created, **kwargs):
    """
    Every time a new User registers, automatically generate 
    an empty PatientProfile for them.
    """
    if created:
        PatientProfile.objects.create(user=instance)