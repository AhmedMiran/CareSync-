# pyrefly: ignore [missing-import]
from rest_framework import serializers

from payments.models import Payment


class PaymentSerializer(serializers.ModelSerializer):
    appointment_id = serializers.UUIDField(source='appointment.id', read_only=True)

    class Meta:
        model = Payment
        fields = [
            'id',
            'appointment_id',
            'amount',
            'currency',
            'status',
            'created_at',
            'updated_at',
        ]
        read_only_fields = fields


class PaymentCreateResponseSerializer(serializers.Serializer):
    appointment_id = serializers.UUIDField()
    payment_id = serializers.UUIDField()
    client_secret = serializers.CharField()
    publishable_key = serializers.CharField()
    amount = serializers.DecimalField(max_digits=10, decimal_places=2)
    currency = serializers.CharField()
    status = serializers.CharField()
