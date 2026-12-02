# pyrefly: ignore [missing-import]
from rest_framework import serializers
from django.db import transaction
from medical_records.models import MedicalRecord, Prescription, PrescriptionItem
from clinics.models import ClinicMembership, Clinic
from appointments.models import Appointment
from users.models import User


class PrescriptionItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = PrescriptionItem
        fields = ['id', 'medication_name', 'dosage', 'frequency', 'duration', 'instructions']


class PrescriptionSerializer(serializers.ModelSerializer):
    items = PrescriptionItemSerializer(many=True)
    doctor_name = serializers.CharField(source='doctor.get_full_name', read_only=True)
    patient_name = serializers.CharField(source='patient.get_full_name', read_only=True)

    clinic = serializers.PrimaryKeyRelatedField(
        queryset=Clinic.objects.all(),
        required=False,
        #style={'base_template': 'input.html'}
    )
    medical_record = serializers.PrimaryKeyRelatedField(
        queryset=MedicalRecord.objects.all(),
        #style={'base_template': 'input.html'}
    )
    doctor = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.all(),
        required=False,
        #style={'base_template': 'input.html'}
    )
    patient = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.all(),
        required=False,
        #style={'base_template': 'input.html'}
    )

    class Meta:
        model = Prescription
        fields = [
            'id', 'clinic', 'medical_record', 'doctor', 'doctor_name',
            'patient', 'patient_name', 'general_instructions', 'items', 'created_at'
        ]
        read_only_fields = ['id', 'doctor', 'patient', 'clinic', 'created_at']

    def create(self, validated_data):
        items_data = validated_data.pop('items')
        medical_record = validated_data['medical_record']
        request_user = self.context['request'].user

        # Auto-derive patient, doctor, and clinic from the linked medical record
        validated_data['doctor'] = request_user
        validated_data['patient'] = medical_record.patient
        validated_data['clinic'] = medical_record.clinic

        with transaction.atomic():
            prescription = Prescription.objects.create(**validated_data)
            for item in items_data:
                PrescriptionItem.objects.create(prescription=prescription, **item)

        return prescription

class NestedPrescriptionSerializer(serializers.ModelSerializer):
    items = PrescriptionItemSerializer(many=True, read_only=True)

    class Meta:
        model = Prescription
        fields = ['id', 'general_instructions', 'items', 'created_at']


class MedicalRecordSerializer(serializers.ModelSerializer):
    prescriptions = NestedPrescriptionSerializer(many=True, read_only=True)
    doctor_name = serializers.CharField(source='doctor.get_full_name', read_only=True)
    patient_name = serializers.CharField(source='patient.get_full_name', read_only=True)
    clinic_name = serializers.CharField(source='clinic.name', read_only=True)
    vital_signs = serializers.JSONField(allow_null=True, required=False)

    clinic = serializers.PrimaryKeyRelatedField(
        queryset=Clinic.objects.all(),
        #style={'base_template': 'input.html'}
    )
    appointment = serializers.PrimaryKeyRelatedField(
        queryset=Appointment.objects.all(),
        required=False,
        allow_null=True,
       # style={'base_template': 'input.html'}
    )
    patient = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.all(),
       # style={'base_template': 'input.html'}
    )

    class Meta:
        model = MedicalRecord
        fields = [
            'id', 'appointment', 'clinic', 'doctor', 'patient', 'clinic_name', 'doctor_name', 'patient_name', 'symptoms', 'diagnosis', 'treatment_plan',
            'vital_signs', 'notes', 'prescriptions', 'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'doctor', 'created_at', 'updated_at']

    def validate_vital_signs(self, value):
        if value is None:
            return {}
        return value

    def validate(self, data):
        request_user = self.context['request'].user
        clinic = data.get('clinic')
        appointment = data.get('appointment')

        # 1. Verify creating user is an active doctor at this clinic
        is_doctor = ClinicMembership.objects.filter(
            user=request_user, clinic=clinic, role='DOCTOR', is_active=True
        ).exists()

        if not is_doctor and not request_user.is_platform_admin:
            raise serializers.ValidationError({
                "role_error": "Only active doctors assigned to this clinic can create medical records."
            })

        # 2. If an appointment is provided, verify it belongs to the target clinic and patient
        if appointment:
            if appointment.clinic != clinic:
                raise serializers.ValidationError({"appointment": "Appointment does not belong to the selected clinic."})
            if appointment.patient != data.get('patient'):
                raise serializers.ValidationError({"appointment": "Appointment patient does not match record patient."})

        return data