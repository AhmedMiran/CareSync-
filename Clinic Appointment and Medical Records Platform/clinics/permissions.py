# pyrefly: ignore [missing-import]
from rest_framework import permissions
from clinics.models import ClinicMembership


class IsPlatformAdmin(permissions.BasePermission):
    """Global check: Is this user a platform administrator?"""
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.is_platform_admin)


def is_platform_admin(user):
    return bool(
        user
        and user.is_authenticated
        and (user.is_superuser or getattr(user, "is_platform_admin", False))
    )


class CanManageClinicStaffInvitations(permissions.BasePermission):
    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if is_platform_admin(user):
            return True

        clinic_id = view.kwargs.get("clinic_id")
        if not clinic_id:
            return False
        return ClinicMembership.objects.filter(
            user=user,
            clinic_id=clinic_id,
            role=ClinicMembership.Role.CLINIC_ADMIN,
            is_active=True,
        ).exists()


class BaseClinicRolePermission(permissions.BasePermission):
    """
    Helper class that looks at the URL for a 'clinic_pk', 
    then checks if the user has a specific role at that clinic.
    """
    allowed_roles = []

    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
            
        # Get the clinic ID from the URL (e.g., /api/v1/clinics/<clinic_pk>/memberships/)
        clinic_id = view.kwargs.get('clinic_pk') or view.kwargs.get('pk')
        if not clinic_id:
            return False
            
        # Check if a membership exists for this user, clinic, and role
        return ClinicMembership.objects.filter(
            user=request.user.pk,
            clinic_id=clinic_id,
            role__in=self.allowed_roles,
            is_active=True
        ).exists()

        # TEMPORARY FAULTY CODE FOR TESTING:
        # ClinicMembership.objects.filter(
        #     user=request.user,
        #     clinic_id=clinic_id,
        #     role__in=self.allowed_roles,
        #     is_active=True
        # ).exists()

class IsClinicAdmin(BaseClinicRolePermission):
    allowed_roles = ['CLINIC_ADMIN']

class IsDoctor(BaseClinicRolePermission):
    allowed_roles = ['DOCTOR']

class IsReceptionist(BaseClinicRolePermission):
    allowed_roles = ['RECEPTIONIST']
    
class IsClinicAdminOrPlatformAdmin(permissions.BasePermission):
    """Allows either the global admin or the specific clinic admin."""
    def has_permission(self, request, view):
        if request.user.is_platform_admin:
            return True
        # Reuse the Clinic Admin check
        return IsClinicAdmin().has_permission(request, view)


class IsClinicBookingStaffOrPlatformAdmin(permissions.BasePermission):
    """Allows staff authorized to create manual bookings for this clinic."""
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
        if request.user.is_platform_admin:
            return True

        clinic_id = view.kwargs.get('pk')
        return ClinicMembership.objects.filter(
            user=request.user.pk,
            clinic_id=clinic_id,
            role__in=['CLINIC_ADMIN', 'RECEPTIONIST'],
            is_active=True,
        ).exists()


class IsApprovedDoctor(permissions.BasePermission):
    """
    Allows access only if the user is an active DOCTOR in at least one clinic 
    or is a Platform Admin.
    """
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
            
        if request.user.is_platform_admin:
            return True

        return ClinicMembership.objects.filter(
            user=request.user.pk,
            role='DOCTOR',
            is_active=True
        ).exists()
        
        # TEMPORARY FAULTY CODE FOR TESTING:
