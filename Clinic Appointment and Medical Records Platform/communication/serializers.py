# pyrefly: ignore [missing-import]
from rest_framework import serializers

from communication.models import EmailMessageLog


class EmailMessageLogSerializer(serializers.ModelSerializer):
    clinic_name = serializers.CharField(source='clinic.name', read_only=True)

    class Meta:
        model = EmailMessageLog
        fields = [
            'id',
            'clinic',
            'clinic_name',
            'recipient',
            'subject',
            'provider',
            'status',
            'error_message',
            'sent_at',
            'created_at',
            'source_type',
            'source_id',
        ]
        read_only_fields = fields
