from rest_framework import permissions, status
from django.shortcuts import get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView

from payments.models import Payment
from payments.serializers import PaymentSerializer
from payments.services import StripeWebhookError, process_stripe_webhook


class PaymentDetailAPIView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, pk):
        payment = get_object_or_404(Payment.objects.select_related('appointment'), pk=pk)
        if not (
            request.user.is_platform_admin
            or payment.patient_id == request.user.id
            or payment.appointment.doctor_id == request.user.id
            or request.user.memberships.filter(
                clinic=payment.appointment.clinic,
                role__in=['CLINIC_ADMIN', 'RECEPTIONIST'],
                is_active=True
            ).exists()
        ):
            return Response(status=status.HTTP_403_FORBIDDEN)

        return Response(PaymentSerializer(payment).data)


class StripeWebhookAPIView(APIView):
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        signature = request.headers.get('Stripe-Signature', '')

        try:
            result = process_stripe_webhook(
                payload=request.body,
                signature=signature
            )
        except StripeWebhookError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

        return Response(result, status=status.HTTP_200_OK)
