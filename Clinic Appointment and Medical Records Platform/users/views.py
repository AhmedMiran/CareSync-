from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.pagination import PageNumberPagination
from djoser.views import UserViewSet as DjoserUserViewSet
from django.shortcuts import get_object_or_404

from users.models import User, PatientProfile, DoctorProfile
from users.serializers import (
    UserDetailSerializer, 
    PatientProfileSerializer, 
    DoctorProfileSerializer
)
from clinics.permissions import IsApprovedDoctor


class CurrentUserDetailView(generics.RetrieveUpdateAPIView):
    """
    GET   /api/v1/users/me/ -> Fetch current authenticated user profile
    PATCH /api/v1/users/me/ -> Update first_name, last_name, or phone
    """
    serializer_class = UserDetailSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ['get', 'patch', 'head', 'options'] 

    def get_object(self):
        # In-memory cache guarantees exactly 1 DB query sequence per request
        if not hasattr(self, '_cached_user'):
            self._cached_user = User.objects.filter(pk=self.request.user.pk).select_related(
                'patient_profile', 
                'doctor_profile'
            ).prefetch_related(
                'memberships__clinic'
            ).get()
            
        return self._cached_user


class PatientProfileManageView(generics.RetrieveUpdateAPIView):
    """
    GET   /api/v1/users/me/patient-profile/ -> Fetch patient medical details
    PATCH /api/v1/users/me/patient-profile/ -> Update patient medical details
    """
    serializer_class = PatientProfileSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_object(self):
        if not hasattr(self, '_cached_patient_profile'):
            self._cached_patient_profile = get_object_or_404(
                PatientProfile, 
                user=self.request.user
            )
        return self._cached_patient_profile


class DoctorProfileView(generics.RetrieveUpdateAPIView):
    """
    GET   /api/v1/users/me/doctor-profile/ -> Fetch doctor credentials
    POST  /api/v1/users/me/doctor-profile/ -> Create doctor profile
    PATCH /api/v1/users/me/doctor-profile/ -> Update doctor credentials
    """
    serializer_class = DoctorProfileSerializer
    permission_classes = [permissions.IsAuthenticated, IsApprovedDoctor]

    def get_object(self):
        if not hasattr(self, '_cached_doctor_profile'):
            self._cached_doctor_profile = get_object_or_404(
                DoctorProfile, 
                user=self.request.user
            )
        return self._cached_doctor_profile

    def post(self, request, *args, **kwargs):
        """Handle POST safely without duplicate existence checks."""
        try:
            # Check cache or DB once
            profile = self.get_object()
            if profile:
                return Response(
                    {"detail": "Doctor profile already exists. Use PUT or PATCH to update."},
                    status=status.HTTP_400_BAD_REQUEST
                )
        except Exception:
            # Profile does not exist yet; proceed with creation
            pass

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        serializer.save(user=request.user)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class UserPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 100


class CustomUserViewSet(DjoserUserViewSet):
    """
    GET /api/v1/users/ -> List all users (Admin view)
    """
    pagination_class = UserPagination

    def get_queryset(self):
        return super().get_queryset().select_related(
            'patient_profile', 
            'doctor_profile'
        ).prefetch_related(
            'memberships__clinic'
        ).order_by('email')