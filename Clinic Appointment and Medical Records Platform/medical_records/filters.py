import django_filters
from medical_records.models import MedicalRecord, Prescription

class MedicalRecordsFilter(django_filters.FilterSet):
    clinic = django_filters.UUIDFilter(field_name='clinic_id')
    doctor = django_filters.UUIDFilter(field_name='doctor_id')
    patient = django_filters.UUIDFilter(field_name='patient_id')
    appointment = django_filters.UUIDFilter(field_name='appointment_id')

    class Meta:
        model = MedicalRecord
        fields = ['clinic', 'patient', 'doctor', 'appointment']

class PrescriptionFilter(django_filters.FilterSet):
    clinic = django_filters.UUIDFilter(field_name='clinic_id')
    patient = django_filters.UUIDFilter(field_name='patient_id')
    doctor = django_filters.UUIDFilter(field_name='doctor_id')
    medical_record = django_filters.UUIDFilter(field_name='medical_record_id')

    class Meta:
        model = Prescription
        fields = ['clinic', 'patient', 'doctor', 'medical_record']