from rest_framework import serializers

from clinics.models import validate_timezone_name
from clinic_onboarding.models import ClinicRequest


class ClinicRequestSerializer(serializers.ModelSerializer):
    timezone = serializers.CharField(
        max_length=64,
        validators=[validate_timezone_name],
    )

    class Meta:
        model = ClinicRequest
        fields = [
            "id",
            "clinic_name",
            "clinic_email",
            "clinic_phone",
            "clinic_address",
            "timezone",
            "contact_name",
            "contact_email",
            "contact_role",
            "message",
            "status",
            "created_at",
        ]
        read_only_fields = ["id", "status", "created_at"]


class ClinicRequestVerificationSerializer(serializers.Serializer):
    token = serializers.CharField(
        max_length=128,
        trim_whitespace=False,
        write_only=True,
    )


class ClinicRequestRejectionSerializer(serializers.Serializer):
    reason = serializers.CharField(required=False, allow_blank=True)


class ClinicAdminInvitationAcceptSerializer(serializers.Serializer):
    token = serializers.CharField(
        max_length=128,
        trim_whitespace=False,
        write_only=True,
    )
