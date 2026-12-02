from rest_framework import serializers
from users.models import User, PatientProfile, DoctorProfile
from clinics.models import ClinicMembership
from djoser.serializers import UserCreateSerializer as BaseUserCreateSerializer
# from djoser.serializers import TokenCreateSerializer
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from users.models import User


class CustomUserCreateSerializer(BaseUserCreateSerializer):
    class Meta(BaseUserCreateSerializer.Meta):
        model = User
        fields = (
            'id', 
            'first_name', 
            'last_name',
            'username', 
            'email', 
            'password',  
            'phone'
        )


class PatientProfileSerializer(serializers.ModelSerializer):
    """
    Handles reading and updating patient medical details.
    """
    class Meta:
        model = PatientProfile
        fields = ['id', 'date_of_birth', 'gender', 'blood_group', 'emergency_contact']


class DoctorProfileSerializer(serializers.ModelSerializer):
    """
    Handles reading and updating professional doctor credentials.
    """
    class Meta:
        model = DoctorProfile
        fields = ['id', 'license_number', 'specialization', 'bio']


class ClinicMembershipSummarySerializer(serializers.ModelSerializer):
    """
    Read-only serializer showing which clinics a user belongs to
    and their role in each clinic.
    """
    clinic_id = serializers.UUIDField(source='clinic.id', read_only=True)
    clinic_name = serializers.CharField(source='clinic.name', read_only=True)

    class Meta:
        model = ClinicMembership
        fields = ['id', 'clinic_id', 'clinic_name', 'role', 'is_active']


class UserDetailSerializer(serializers.ModelSerializer):
    """
    Central identity serializer returning the user's base account details,
    nested profile objects, and an array of all active clinic memberships.
    """
    patient_profile = PatientProfileSerializer(read_only=True)
    doctor_profile = DoctorProfileSerializer(read_only=True)
    memberships = ClinicMembershipSummarySerializer(many=True, read_only=True)

    class Meta:
        model = User
        fields = [
            'id', 'username', 'email', 'first_name', 'last_name',
            'phone', 'is_platform_admin', 'patient_profile',
            'doctor_profile', 'memberships','is_active'
        ]
        read_only_fields = ['id', 'email', 'is_platform_admin','is_active']

    def to_representation(self, instance):
        """
        Dynamically remove staff/admin fields if the user is just a normal patient.
        """
        ret = super().to_representation(instance)

        if self.context['request'].method =='PATCH':
            allowed_fields = [
                'username',
                'first_name',
                'last_name',
                'phone',
            ]
            ret = {
                field: ret[field]
                for field in allowed_fields
                if field in ret
            }

        else:
            is_admin = getattr(instance, 'is_platform_admin', False)
            # Check if they have any active clinic memberships
            # instance.memberships.all() uses pre-fetched cache.
            has_memberships = any(m.is_active for m in instance.memberships.all())
            # If they are just a normal patient, hide doctor & membership info
            if not is_admin and not has_memberships:
                ret.pop('doctor_profile', None)
                ret.pop('memberships', None)
            
        return ret  

class CustomTokenCreateSerializer(TokenObtainPairSerializer):
    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)

        # Query memberships once during token generation
        memberships = list(user.memberships.filter(is_active=True).values_list('clinic_id', 'role'))

        token['is_platform_admin'] = getattr(user, 'is_platform_admin', False)
        token['roles'] = list(set(role for _, role in memberships))
        token['admin_clinic_ids'] = [str(c_id) for c_id, role in memberships if role == 'CLINIC_ADMIN']

        return token