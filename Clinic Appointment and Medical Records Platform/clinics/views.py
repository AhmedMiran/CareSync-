# pyrefly: ignore [missing-import]
from rest_framework import viewsets, permissions
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.pagination import PageNumberPagination
from django.db.models import Q
from clinics.models import Clinic, ClinicClosure, ClinicMembership
from clinics.serializers import (
    ClinicClosureSerializer,
    ClinicDoctorSerializer,
    ClinicPatientSerializer,
    ClinicSerializer,
    ClinicMembershipAssignSerializer,
)
from clinics.permissions import (
    IsPlatformAdmin,
    IsClinicAdminOrPlatformAdmin,
    IsClinicBookingStaffOrPlatformAdmin,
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
    permission_classes = [IsClinicAdminOrPlatformAdmin]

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