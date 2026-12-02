import django_filters
from appointments.models import Appointment

class AppointmentFilter(django_filters.FilterSet):
    clinic = django_filters.UUIDFilter(field_name='clinic_id')
    doctor = django_filters.UUIDFilter(field_name='doctor_id')
    patient = django_filters.UUIDFilter(field_name='patient_id')

    class Meta:
        model = Appointment
        fields = ['status', 'clinic', 'doctor', 'patient', 'appointment_date']