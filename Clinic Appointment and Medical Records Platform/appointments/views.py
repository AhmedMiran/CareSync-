# pyrefly: ignore [missing-import]
from rest_framework import mixins, status, filters, viewsets
# pyrefly: ignore [missing-import]
from rest_framework.decorators import action
# pyrefly: ignore [missing-import]
from rest_framework.response import Response
from django.db.models import Q
from django.db import transaction, IntegrityError
from django.conf import settings
from clinics.models import Clinic, ClinicMembership
# pyrefly: ignore [missing-import]
from rest_framework.pagination import PageNumberPagination
from appointments.models import Appointment
# pyrefly: ignore [missing-import]
from rest_framework.exceptions import ValidationError
from django_filters.rest_framework import DjangoFilterBackend
from appointments.serializers import (
    AppointmentDetailSerializer,
    AppointmentCreateSerializer,
    AppointmentPaymentCreateSerializer,
    AppointmentStatusUpdateSerializer
)
from appointments.permissions import IsAppointmentParticipantOrAdmin
from payments.serializers import PaymentCreateResponseSerializer
from payments.services import create_appointment_payment
# pyrefly: ignore [missing-import]
from .filters import AppointmentFilter

class StandardResultsSetPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 100


class AppointmentViewSet(
    mixins.CreateModelMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    viewsets.GenericViewSet,
):
    """
    API ViewSet for managing the lifecycle of medical appointments.
    """
    permission_classes = [IsAppointmentParticipantOrAdmin]
    pagination_class = StandardResultsSetPagination

    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    # filterset_fields = ['status', 'clinic', 'doctor', 'patient', 'appointment_date']
    filterset_class = AppointmentFilter
    search_fields = ['patient__first_name', 'patient__last_name', 'doctor__first_name', 'doctor__last_name', 'reason']
    ordering_fields = ['appointment_date', 'start_time', 'created_at']
    ordering = ['-appointment_date', '-start_time']

    def get_queryset(self):
        user = self.request.user

        queryset = Appointment.objects.select_related('patient', 'doctor', 'clinic')

        if user.is_platform_admin:
            return queryset.all()

        staff_clinic_ids = user.memberships.filter(
            role__in=['CLINIC_ADMIN', 'RECEPTIONIST'], is_active=True
        ).values_list('clinic_id', flat=True)

        return queryset.filter(
            Q(patient=user) |
            Q(doctor=user) |
            Q(clinic_id__in=staff_clinic_ids)
        ).distinct()

    def get_serializer_class(self):
        if self.action == 'create':
            return AppointmentCreateSerializer
        if self.action == 'create_payment' or (
            self.action == 'metadata'
            and self.action_map.get('post') == 'create_payment'
        ):
            return AppointmentPaymentCreateSerializer
        if self.action == 'update_status':
            return AppointmentStatusUpdateSerializer
        return AppointmentDetailSerializer

    #1: Wrap creation in an atomic transaction & catch race conditions
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        try:
            with transaction.atomic():
                clinic = serializer.validated_data['clinic']
                doctor = serializer.validated_data['doctor']
                Clinic.objects.select_for_update().get(pk=clinic.pk)
                active_membership = ClinicMembership.objects.select_for_update().filter(
                    clinic=clinic,
                    user=doctor,
                    role=ClinicMembership.Role.DOCTOR,
                    is_active=True,
                ).first()
                if active_membership is None:
                    raise ValidationError({
                        'doctor': (
                            'The selected doctor is no longer active at this '
                            'clinic.'
                        )
                    })
                self.perform_create(serializer)
        except IntegrityError:
            raise ValidationError({
                "slot_error": "This slot was just booked by another user. Please choose a different time."
            })

        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)

    @action(detail=False, methods=['post'], url_path='create-payment')
    def create_payment(self, request):
        """
        Reserves an appointment slot and creates a Stripe PaymentIntent.
        The appointment is confirmed only after a verified Stripe webhook.
        """
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        result = create_appointment_payment(
            user=request.user,
            appointment_data=serializer.validated_data
        )
        payment = result['payment']
        appointment = result['appointment']

        response_serializer = PaymentCreateResponseSerializer({
            "appointment_id": appointment.id,
            "payment_id": payment.id,
            "client_secret": result['client_secret'],
            "publishable_key": settings.STRIPE_PUBLISHABLE_KEY,
            "amount": payment.amount,
            "currency": payment.currency,
            "status": payment.status,
        })
        return Response(response_serializer.data, status=status.HTTP_201_CREATED)

    def perform_create(self, serializer):
        user = self.request.user
        
        # If user is a patient (or non-admin staff creating for self), assign them as patient
        is_staff_or_admin = user.is_platform_admin or user.memberships.filter(
            role__in=['CLINIC_ADMIN', 'RECEPTIONIST'], is_active=True
        ).exists()

        # Validated patient overrides are accepted only for clinic staff by the serializer.
        patient = serializer.validated_data.get('patient', user) if is_staff_or_admin else user
        serializer.save(patient=patient)

    @action(detail=True, methods=['post'], url_path='cancel')
    def cancel_appointment(self, request, pk=None):
        """
        Custom Action: POST /api/v1/appointments/<uuid>/cancel/
        Allows patients, doctors, or admins to cancel an active booking.
        """
        appointment = self.get_object()

        if appointment.status in ['CANCELLED', 'PAYMENT_FAILED', 'COMPLETED']:
            return Response(
                {"error": f"Cannot cancel an appointment that is already {appointment.status.lower()}."},
                status=status.HTTP_400_BAD_REQUEST
            )

        appointment.status = 'CANCELLED'
        appointment.save()

        serializer = AppointmentDetailSerializer(appointment)
        return Response(serializer.data, status=status.HTTP_200_OK)

    @action(detail=True, methods=['patch'], url_path='update-status')
    def update_status(self, request, pk=None):
        """
        Custom Action: PATCH /api/v1/appointments/<uuid>/update-status/
        For doctors and admins to transition states (CONFIRMED, COMPLETED, NO_SHOW).
        """
        appointment = self.get_object()
        serializer = AppointmentStatusUpdateSerializer(appointment, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()

        return Response(AppointmentDetailSerializer(appointment).data, status=status.HTTP_200_OK)
