# pyrefly: ignore [missing-import]
from rest_framework import serializers
from clinics.models import (
    Clinic,
    ClinicClosure,
    ClinicMembership,
    ClinicStaffInvitation,
)
from clinics.services import is_clinic_effectively_active
from users.models import DoctorProfile, User

class ClinicSerializer(serializers.ModelSerializer):
    effective_is_active = serializers.SerializerMethodField()

    class Meta:
        model = Clinic
        fields = [
            'id',
            'name',
            'email',
            'phone',
            'address',
            'timezone',
            'is_active',
            'effective_is_active',
        ]
        read_only_fields = ['id', 'effective_is_active']

    def get_effective_is_active(self, obj):
        return is_clinic_effectively_active(obj)


class ClinicClosureSerializer(serializers.ModelSerializer):
    class Meta:
        model = ClinicClosure
        fields = [
            'id',
            'clinic',
            'closure_date',
            'is_full_day',
            'start_time',
            'end_time',
            'reason',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'clinic', 'created_at', 'updated_at']

    def validate(self, attrs):
        is_full_day = attrs.get('is_full_day')
        start_time = attrs.get('start_time')
        end_time = attrs.get('end_time')

        if is_full_day:
            if start_time is not None or end_time is not None:
                raise serializers.ValidationError({
                    'time': 'start_time and end_time must be empty for full-day closures.'
                })
        else:
            if not start_time or not end_time:
                raise serializers.ValidationError({
                    'time': 'start_time and end_time are required for partial-day closures.'
                })
            if start_time >= end_time:
                raise serializers.ValidationError({
                    'end_time': 'end_time must be after start_time.'
                })

        return attrs


class ClinicDoctorSerializer(serializers.ModelSerializer):
    doctor_id = serializers.UUIDField(source='user_id', read_only=True)
    full_name = serializers.SerializerMethodField()
    specialization = serializers.SerializerMethodField()

    class Meta:
        model = ClinicMembership
        fields = ['doctor_id', 'full_name', 'specialization', 'consultation_fee']

    def get_full_name(self, membership):
        return membership.user.get_full_name().strip() or membership.user.username

    def get_specialization(self, membership):
        try:
            profile = membership.user.doctor_profile
        except DoctorProfile.DoesNotExist:
            return ''
        return profile.specialization


class ClinicPatientSerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ['id', 'full_name', 'email', 'phone']

    def get_full_name(self, user):
        return user.get_full_name().strip() or user.username


class ClinicMembershipAssignSerializer(serializers.ModelSerializer):
    """Used by Admins to assign a user to a clinic with a specific role."""

    class Meta:
        model = ClinicMembership
        fields = ['id', 'user', 'clinic', 'role', 'is_active', 'consultation_fee']
        read_only_fields = ['is_active']
    
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        
        request = self.context.get('request')
        if request and hasattr(request, 'user'):
            user = request.user
            is_platform_admin = user.is_superuser or getattr(user, 'is_platform_admin', False)

            # Restrict non-platform admins (Clinic Admins)
            if not is_platform_admin:
                if self.instance is not None:
                    # ON UPDATE (PUT/PATCH): Lock 'clinic' as read-only
                    self.fields['clinic'].read_only = True
                else:
                    # ON CREATE (POST): Limit choices strictly to the clinic they manage
                    self.fields['clinic'].queryset = Clinic.objects.filter(
                        memberships__user=user,
                        memberships__role='CLINIC_ADMIN',
                        memberships__is_active=True
                    ).distinct()

    def to_representation(self, instance):
        representation = super().to_representation(instance)
        # Nest basic user details for GET responses
        if instance.user:
            representation['user'] = {
                "id": str(instance.user.id),
                "email": instance.user.email,
                "first_name": instance.user.first_name,
                "last_name": instance.user.last_name,
            }
        if instance.clinic:
            representation['clinic'] = {
                "id": str(instance.clinic.id),
                "Clinic_name": instance.clinic.name,
                "role": instance.role,
            }
        return representation

    def validate(self, attrs):
        if self.instance is not None and 'is_active' in self.initial_data:
            raise serializers.ValidationError({
                'is_active': (
                    'Use the membership deactivate or reactivate action.'
                )
            })

        # 1. Safely retrieve values (fallback to existing instance values for PATCH requests)
        user = attrs.get('user', getattr(self.instance, 'user', None))
        clinic = attrs.get('clinic', getattr(self.instance, 'clinic', None))
        role = attrs.get('role', getattr(self.instance, 'role', None))

        request = self.context.get('request')
        actor = getattr(request, 'user', None)
        is_platform_admin = bool(
            actor
            and (
                actor.is_superuser
                or getattr(actor, 'is_platform_admin', False)
            )
        )
        if (
            role == ClinicMembership.Role.CLINIC_ADMIN
            and not is_platform_admin
        ):
            raise serializers.ValidationError({
                'role': (
                    'Clinic admin access must be granted by accepting a '
                    'clinic administrator invitation.'
                )
            })

        # 2. Build duplicate membership query
        queryset = ClinicMembership.objects.filter(
            user=user, 
            clinic=clinic, 
            role=role
        )

        # 3. Exclude the current record if performing an UPDATE operation
        if self.instance:
            queryset = queryset.exclude(pk=self.instance.pk)

        if queryset.exists():
            raise serializers.ValidationError("This user already has this role in this clinic.")

        consultation_fee = attrs.get(
            'consultation_fee',
            getattr(self.instance, 'consultation_fee', 0)
        )
        if role == ClinicMembership.Role.DOCTOR and consultation_fee <= 0:
            raise serializers.ValidationError({
                "consultation_fee": "Doctor memberships must have a consultation fee greater than zero."
            })
        if role != ClinicMembership.Role.DOCTOR and consultation_fee:
            raise serializers.ValidationError({
                "consultation_fee": "Consultation fee can only be set for doctor memberships."
            })

        return attrs


class ClinicMembershipLifecycleSerializer(serializers.Serializer):
    confirm_future_appointments = serializers.BooleanField(
        required=False,
        default=False,
    )


class ClinicStaffInvitationCreateSerializer(serializers.Serializer):
    email = serializers.EmailField()
    role = serializers.ChoiceField(choices=ClinicStaffInvitation.Role.choices)
    consultation_fee = serializers.DecimalField(
        max_digits=10,
        decimal_places=2,
    )

    def validate_email(self, value):
        return value.strip().casefold()

    def validate(self, attrs):
        fee = attrs["consultation_fee"]
        if attrs["role"] == ClinicStaffInvitation.Role.DOCTOR and fee <= 0:
            raise serializers.ValidationError({
                "consultation_fee": "Doctor invitations require a positive fee."
            })
        if (
            attrs["role"] != ClinicStaffInvitation.Role.DOCTOR
            and fee != 0
        ):
            raise serializers.ValidationError({
                "consultation_fee": (
                    "Consultation fee must be 0.00 for non-doctor roles."
                )
            })
        return attrs


class ClinicStaffInvitationSerializer(serializers.ModelSerializer):
    clinic = serializers.UUIDField(source="clinic_id", read_only=True)
    invited_by = serializers.UUIDField(
        source="invited_by_id",
        read_only=True,
        allow_null=True,
    )
    is_pending = serializers.SerializerMethodField()
    status = serializers.SerializerMethodField()

    class Meta:
        model = ClinicStaffInvitation
        fields = [
            "id",
            "clinic",
            "email",
            "role",
            "consultation_fee",
            "invited_by",
            "expires_at",
            "accepted_at",
            "revoked_at",
            "is_pending",
            "status",
            "email_status",
            "email_error",
            "email_sent_at",
            "created_at",
        ]
        read_only_fields = fields

    def get_is_pending(self, invitation):
        return invitation.is_pending

    def get_status(self, invitation):
        if (
            invitation.status == ClinicStaffInvitation.Status.PENDING
            and not invitation.is_pending
        ):
            return "EXPIRED"
        return invitation.status


class ClinicStaffInvitationAcceptSerializer(serializers.Serializer):
    token = serializers.CharField(
        max_length=128,
        trim_whitespace=False,
        write_only=True,
    )
    first_name = serializers.CharField(max_length=150, required=False)
    last_name = serializers.CharField(max_length=150, required=False)
    username = serializers.CharField(max_length=150, required=False)
    phone = serializers.CharField(max_length=20, required=False, allow_blank=True)
    password = serializers.CharField(
        max_length=128,
        required=False,
        write_only=True,
    )
    re_password = serializers.CharField(
        max_length=128,
        required=False,
        write_only=True,
    )

    def validate(self, attrs):
        request = self.context["request"]
        server_owned_fields = ("email", "user_id", "role")
        supplied_server_fields = [
            field
            for field in server_owned_fields
            if field in self.initial_data
        ]
        if supplied_server_fields:
            raise serializers.ValidationError({
                field: "This value is determined by the invitation."
                for field in supplied_server_fields
            })

        account_fields = (
            "first_name",
            "last_name",
            "username",
            "phone",
            "password",
            "re_password",
        )
        if request.user.is_authenticated:
            supplied = [field for field in account_fields if field in attrs]
            if supplied:
                raise serializers.ValidationError(
                    "Send only the invitation token when accepting as a signed-in user."
                )
            return attrs

        missing = [
            field
            for field in (
                "first_name",
                "last_name",
                "username",
                "password",
                "re_password",
            )
            if not attrs.get(field)
        ]
        if missing:
            raise serializers.ValidationError({
                field: "This field is required to create your account."
                for field in missing
            })
        if attrs["password"] != attrs["re_password"]:
            raise serializers.ValidationError({
                "re_password": "The passwords do not match."
            })
        return attrs
