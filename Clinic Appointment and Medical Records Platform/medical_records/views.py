# pyrefly: ignore [missing-import]
from django.db.models import Prefetch
# pyrefly: ignore [missing-import]
from rest_framework import viewsets, permissions, filters
# pyrefly: ignore [missing-import]
from rest_framework.pagination import PageNumberPagination
from django.db.models import Q
from django_filters.rest_framework import DjangoFilterBackend

from medical_records.models import MedicalRecord, Prescription
from medical_records.serializers import MedicalRecordSerializer, PrescriptionSerializer
from medical_records.permissions import CanManageMedicalRecords
from .filters import MedicalRecordsFilter, PrescriptionFilter


class MedicalRecordPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 100


class MedicalRecordViewSet(viewsets.ModelViewSet):
    """
    API ViewSet for managing patient Electronic Health Records (EHR).
    """
    permission_classes = [CanManageMedicalRecords]
    serializer_class = MedicalRecordSerializer
    pagination_class = MedicalRecordPagination
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_class = MedicalRecordsFilter
    search_fields = ['diagnosis', 'symptoms', 'patient__first_name', 'patient__last_name']
    ordering_fields = ['created_at']
    ordering = ['-created_at']

    def get_queryset(self):
        user = self.request.user

        # Optimize queries with select_related and prefetch_related
        queryset = MedicalRecord.objects.select_related(
            'clinic', 'doctor', 'patient',
        ).prefetch_related(Prefetch('prescriptions',queryset=Prescription.objects.prefetch_related('items')))

        if user.is_platform_admin:
            return queryset.all()

        # admin_clinic_ids = user.memberships.filter(
        #     role='CLINIC_ADMIN', is_active=True
        # ).values_list('clinic_id', flat=True)

        return queryset.filter(
            Q(patient=user) |
            Q(doctor=user) |
            Q(clinic_id__in=user.admin_clinic_ids)
        )

    def perform_create(self, serializer):
        serializer.save(doctor=self.request.user)


class PrescriptionViewSet(viewsets.ModelViewSet):
    """
    API ViewSet for issuing and retrieving structured prescriptions.
    """
    permission_classes = [CanManageMedicalRecords]
    serializer_class = PrescriptionSerializer
    pagination_class = MedicalRecordPagination
    filter_backends = [DjangoFilterBackend, filters.OrderingFilter]
    filterset_class = PrescriptionFilter
    ordering_fields = ['created_at']
    ordering = ['-created_at']

    def get_queryset(self):
        user = self.request.user

        queryset = Prescription.objects.select_related(
            'clinic', 'doctor', 'patient', 'medical_record'
        ).prefetch_related('items')

        if user.is_platform_admin:
            return queryset.all()

        admin_clinic_ids = user.memberships.filter(
            role='CLINIC_ADMIN', is_active=True
        ).values_list('clinic_id', flat=True)

        return queryset.filter(
            Q(patient=user) |
            Q(doctor=user) |
            Q(clinic_id__in=admin_clinic_ids)
        )