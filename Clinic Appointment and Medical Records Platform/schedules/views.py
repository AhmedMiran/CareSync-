from datetime import datetime
from django.shortcuts import get_object_or_404
# pyrefly: ignore [missing-import]
from rest_framework import viewsets, permissions, status
# pyrefly: ignore [missing-import]
from rest_framework.views import APIView
# pyrefly: ignore [missing-import]
from rest_framework.pagination import PageNumberPagination
# pyrefly: ignore [missing-import]
from rest_framework.response import Response
# pyrefly: ignore [missing-import]
from rest_framework.exceptions import ValidationError
from django.utils import timezone

from .models import DoctorLeave, DoctorSchedule
from clinics.models import Clinic, ClinicMembership
from clinics.permissions import is_platform_admin
from .serializers import (
    AdminScheduleSerializer,
    DoctorLeaveSerializer,
    DoctorOwnScheduleSerializer,
)
from .permissions import CanAccessClinicDoctorLeaves, CanManageSchedules
from .services import generate_doctor_slots


class SchedulePagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 100


class DoctorScheduleViewSet(viewsets.ModelViewSet):
    """
    Management Endpoint: /api/v1/schedules/
    Restricted to Platform Admins, Clinic Admins, and Doctors.
    """
    permission_classes = [CanManageSchedules]
    pagination_class = SchedulePagination

    def get_queryset(self):
        user = self.request.user
        
        # Platform Admins see all schedules
        if user.is_platform_admin:
            return DoctorSchedule.objects.order_by('pk')

        # Clinic Admins see schedules for their clinics
        admin_clinic_ids = user.memberships.filter(
            role='CLINIC_ADMIN', is_active=True
        ).values_list('clinic_id', flat=True)

        # Doctors see their own schedules + Clinic Admins see their clinic's schedules
        return (DoctorSchedule.objects.filter(
            doctor=user
        ) | DoctorSchedule.objects.filter(
            clinic_id__in=admin_clinic_ids
        )).order_by('pk')

    def get_serializer_class(self):
        """Pick serializer dynamically based on role."""
        user = self.request.user
        if user.is_platform_admin or user.memberships.filter(role='CLINIC_ADMIN', is_active=True).exists():
            return AdminScheduleSerializer
        return DoctorOwnScheduleSerializer

    def perform_create(self, serializer):
        """
        Doctors  → auto-assign request.user as the doctor (they can't pick someone else).
        Admins   → doctor_id is required in the JSON body (handled by AdminScheduleSerializer).
        """
        if isinstance(serializer, DoctorOwnScheduleSerializer):
            serializer.save(doctor=self.request.user)
        else:
            serializer.save()


class DoctorLeaveViewSet(viewsets.ModelViewSet):
    serializer_class = DoctorLeaveSerializer
    permission_classes = [CanAccessClinicDoctorLeaves]
    pagination_class = SchedulePagination
    http_method_names = ["get", "post", "put", "patch", "head", "options"]

    def get_queryset(self):
        user = self.request.user
        leaves = DoctorLeave.objects.filter(
            clinic_id=self.kwargs["clinic_pk"],
        ).select_related("clinic", "doctor", "created_by")

        if is_platform_admin(user) or user.memberships.filter(
            clinic_id=self.kwargs["clinic_pk"],
            role=ClinicMembership.Role.CLINIC_ADMIN,
            is_active=True,
        ).exists():
            return leaves
        return leaves.filter(doctor=user)

    def perform_create(self, serializer):
        clinic = get_object_or_404(Clinic, pk=self.kwargs["clinic_pk"])
        serializer.save(clinic=clinic, created_by=self.request.user)


class DoctorAvailableSlotsAPIView(APIView):
    """
    Patient-Facing Query Endpoint: GET /api/v1/schedules/available-slots/?doctor=1&clinic=2&date=2026-08-10
    Accessible by ALL authenticated users (patients, receptionists, doctors).
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, *args, **kwargs):
        doctor_id = request.query_params.get('doctor')
        clinic_id = request.query_params.get('clinic')
        date_str = request.query_params.get('date')

        if not all([doctor_id, clinic_id, date_str]):
            return Response(
                {"error": "Query parameters 'doctor', 'clinic', and 'date' (YYYY-MM-DD) are required."},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            target_date = datetime.strptime(date_str, "%Y-%m-%d").date()
        except ValueError:
            return Response(
                {"error": "Invalid date format. Use YYYY-MM-DD."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if target_date < timezone.localdate():
            return Response(
                {"date": "Cannot request appointment slots in the past."},
                status=status.HTTP_400_BAD_REQUEST
            )

        if not ClinicMembership.objects.filter(
            user_id=doctor_id,
            clinic_id=clinic_id,
            role='DOCTOR',
            is_active=True,
            clinic__is_active=True,
        ).exists():
            return Response(
                {"doctor": "This doctor is not active at the selected clinic."},
                status=status.HTTP_400_BAD_REQUEST
            )

        slots = generate_doctor_slots(
            doctor_id=doctor_id, 
            clinic_id=clinic_id, 
            target_date=target_date
        )

        response_data = {
            "doctor_id": doctor_id,
            "clinic_id": clinic_id,
            "date": date_str,
            "total_slots": len(slots),
            "slots": slots
        }
        if not slots:
            response_data["message"] = "The doctor has no active schedule at this clinic on this day."

        return Response(response_data, status=status.HTTP_200_OK)
