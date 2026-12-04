# pyrefly: ignore [missing-import]
from zoneinfo import ZoneInfo

from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import viewsets, permissions, status
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.pagination import PageNumberPagination
from appointments.models import Appointment
from appointments.cancellation import (
    cancel_appointments_for_doctor_deactivation,
    notify_patients_about_cancelled_appointments,
)
from clinics.models import Clinic, ClinicClosure, ClinicMembership
from clinics.serializers import (
    ClinicClosureSerializer,
    ClinicDoctorSerializer,
    ClinicPatientSerializer,
    ClinicSerializer,
    ClinicMembershipAssignSerializer,
    ClinicMembershipLifecycleSerializer,
)
from clinics.permissions import (
    IsPlatformAdmin,
    IsClinicAdminOrPlatformAdmin,
    IsClinicBookingStaffOrPlatformAdmin,
    is_platform_admin,
)
from users.models import User


class ClinicPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 100


class ClinicViewSet(viewsets.ModelViewSet):
    """
    Endpoint: clinics/
    """
    queryset = Clinic.objects.order_by('name')
    serializer_class = ClinicSerializer
    pagination_class = ClinicPagination

    def get_permissions(self):
        # 1. Only Platform Admins can create or delete clinics
        if self.action in ['create', 'destroy']:
            permission_classes = [IsPlatformAdmin]
            
        # 2. Clinic Admins can update their own clinic details
        elif self.action in ['update', 'partial_update']:
            permission_classes = [IsClinicAdminOrPlatformAdmin]

        # 3. Only staff authorized to book at a clinic can search its patients
        elif self.action == 'patients':
            permission_classes = [IsClinicBookingStaffOrPlatformAdmin]
            
        # 4. Any logged-in user can view the list of clinics
        else:
            permission_classes = [permissions.IsAuthenticated]
            
        return [permission() for permission in permission_classes]

    @action(detail=True, methods=['get'], permission_classes=[permissions.IsAuthenticated])
    def doctors(self, request, pk=None):
        clinic = self.get_object()
        doctors = ClinicMembership.objects.filter(
            clinic=clinic,
            clinic__is_active=True,
            role=ClinicMembership.Role.DOCTOR,
            is_active=True,
            user__is_active=True,
        ).select_related(
            'user',
            'user__doctor_profile',
        ).order_by(
            'user__last_name',
            'user__first_name',
            'user__username',
            'pk',
        )

        page = self.paginate_queryset(doctors)
        serializer = ClinicDoctorSerializer(page, many=True)
        return self.get_paginated_response(serializer.data)

    @action(detail=True, methods=['get'], permission_classes=[IsClinicBookingStaffOrPlatformAdmin])
    def patients(self, request, pk=None):
        search = request.query_params.get('search', '').strip()
        if len(search) < 2:
            raise ValidationError({
                'search': 'Enter at least 2 characters to search for patients.'
            })

        patients = User.objects.filter(
            is_active=True,
        ).filter(
            Q(first_name__icontains=search)
            | Q(last_name__icontains=search)
            | Q(username__icontains=search)
            | Q(email__icontains=search)
            | Q(phone__icontains=search)
        ).order_by('first_name', 'last_name', 'email', 'pk')

        page = self.paginate_queryset(patients)
        serializer = ClinicPatientSerializer(page, many=True)
        return self.get_paginated_response(serializer.data)


class ClinicMembershipViewSet(viewsets.ModelViewSet):
    """
    Endpoint: clinics/<clinic_pk>/memberships/
    Manages who works at the clinic (Doctors, Receptionists).
    """
    serializer_class = ClinicMembershipAssignSerializer
    pagination_class = ClinicPagination
    
    # SECURITY: Only Clinic Admins (or Platform Admins) can assign/remove staff
    permission_classes = [
        permissions.IsAuthenticated,
        IsClinicAdminOrPlatformAdmin,
    ]

    def get_queryset(self):
        # Filter memberships so they only see staff for this specific clinic
        clinic_id = self.kwargs.get('clinic_pk')
        return ClinicMembership.objects.filter(
            clinic_id=clinic_id
        ).select_related('user', 'clinic').order_by('pk')
        #ClinicMembership.objects.filter(clinic_id=clinic_id)

    def perform_create(self, serializer):
        # Ensure the membership is created for the clinic specified in the URL
        clinic_id = self.kwargs.get('clinic_pk')
        serializer.save(clinic_id=clinic_id)

    def deactivate(self, request, clinic_pk, pk):
        serializer = ClinicMembershipLifecycleSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return self._set_membership_active(
            request,
            clinic_pk,
            pk,
            is_active=False,
            confirm_future_appointments=serializer.validated_data[
                'confirm_future_appointments'
            ],
        )

    def reactivate(self, request, clinic_pk, pk):
        return self._set_membership_active(
            request,
            clinic_pk,
            pk,
            is_active=True,
            confirm_future_appointments=False,
        )

    def _set_membership_active(
        self,
        request,
        clinic_pk,
        pk,
        *,
        is_active,
        confirm_future_appointments,
    ):
        cancelled_appointments = []
        with transaction.atomic():
            clinic = get_object_or_404(
                Clinic.objects.select_for_update(),
                pk=clinic_pk,
            )
            membership = get_object_or_404(
                self.get_queryset().select_for_update(),
                pk=pk,
            )

            if not is_platform_admin(request.user) and not ClinicMembership.objects.filter(
                user=request.user,
                clinic=clinic,
                role=ClinicMembership.Role.CLINIC_ADMIN,
                is_active=True,
            ).exists():
                return Response(
                    {'detail': 'Active clinic administrator access is required.'},
                    status=status.HTTP_403_FORBIDDEN,
                )

            if not is_active and membership.is_active:
                if membership.role == ClinicMembership.Role.CLINIC_ADMIN:
                    active_admins = ClinicMembership.objects.filter(
                        clinic=clinic,
                        role=ClinicMembership.Role.CLINIC_ADMIN,
                        is_active=True,
                    ).count()
                    if active_admins <= 1:
                        return Response(
                            {
                                'detail': (
                                    'You cannot deactivate the last active '
                                    'clinic administrator. Invite another '
                                    'administrator and wait until they accept.'
                                )
                            },
                            status=status.HTTP_400_BAD_REQUEST,
                        )

                if membership.role == ClinicMembership.Role.DOCTOR:
                    clinic_now = timezone.now().astimezone(
                        ZoneInfo(clinic.timezone)
                    )
                    future_date_or_today = (
                        Q(appointment_date__gt=clinic_now.date())
                        | Q(
                            appointment_date=clinic_now.date(),
                            start_time__gt=clinic_now.time(),
                        )
                    )
                    future_appointment_ids = list(
                        Appointment.objects.filter(
                            clinic=clinic,
                            doctor=membership.user,
                            status__in=[
                                'PENDING_PAYMENT',
                                'PENDING',
                                'CONFIRMED',
                            ],
                        )
                        .filter(future_date_or_today)
                        .values_list('pk', flat=True)
                    )
                    if (
                        future_appointment_ids
                        and not confirm_future_appointments
                    ):
                        return Response(
                            {
                                'code': 'future_appointments',
                                'count': len(future_appointment_ids),
                                'detail': (
                                    f'This doctor has '
                                    f'{len(future_appointment_ids)} upcoming '
                                    'appointment(s). Confirm again to cancel '
                                    'them and deactivate this membership. '
                                    'Paid appointments will not be refunded.'
                                ),
                            },
                            status=status.HTTP_409_CONFLICT,
                        )

                    if future_appointment_ids:
                        actor_role = (
                            'PLATFORM_ADMIN'
                            if is_platform_admin(request.user)
                            else 'CLINIC_ADMIN'
                        )
                        cancelled_appointments = (
                            cancel_appointments_for_doctor_deactivation(
                                future_appointment_ids,
                                actor_role,
                            )
                        )

                membership.is_active = False
                membership.save(update_fields=['is_active', 'updated_at'])
            elif is_active and not membership.is_active:
                membership.is_active = True
                membership.save(update_fields=['is_active', 'updated_at'])

            response_data = dict(self.get_serializer(membership).data)

        notification_failures = (
            notify_patients_about_cancelled_appointments(
                cancelled_appointments
            )
            if cancelled_appointments
            else 0
        )
        response_data['cancelled_appointments'] = len(
            cancelled_appointments
        )
        response_data['patient_notifications_failed'] = notification_failures
        return Response(response_data)


class ClinicClosureViewSet(viewsets.ModelViewSet):
    """
    Endpoint: /clinics/<clinic_pk>/closures/
    Clinic admins / platform admins manage closure windows.
    """
    serializer_class = ClinicClosureSerializer
    pagination_class = ClinicPagination
    permission_classes = [IsClinicAdminOrPlatformAdmin]

    def get_queryset(self):
        clinic_id = self.kwargs.get('clinic_pk')
        return ClinicClosure.objects.filter(
            clinic_id=clinic_id,
        ).select_related('clinic').order_by('-closure_date', '-created_at')

    def perform_create(self, serializer):
        clinic_id = self.kwargs.get('clinic_pk')
        serializer.save(clinic_id=clinic_id)