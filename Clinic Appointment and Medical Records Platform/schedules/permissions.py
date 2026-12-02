# pyrefly: ignore [missing-import]
from rest_framework import permissions
from clinics.models import ClinicMembership
from clinics.permissions import is_platform_admin

class CanManageSchedules(permissions.BasePermission):
    """
    Allows access only to Platform Admins, Clinic Admins, or Doctors.
    Normal patients will get a 403 Forbidden.
    """
    def has_permission(self, request, view):
        if not request.user or not request.user.is_authenticated:
            return False
            
        if request.user.is_platform_admin:
            return True
            
        # Check if user has ANY active Doctor or Clinic Admin role
        return request.user.memberships.filter(
            role__in=['DOCTOR', 'CLINIC_ADMIN'], 
            is_active=True
        ).exists()


class CanAccessClinicDoctorLeaves(permissions.BasePermission):
    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if is_platform_admin(user):
            return True

        clinic_id = view.kwargs.get("clinic_pk")
        return bool(
            clinic_id
            and ClinicMembership.objects.filter(
                user=user,
                clinic_id=clinic_id,
                role__in=[
                    ClinicMembership.Role.CLINIC_ADMIN,
                    ClinicMembership.Role.DOCTOR,
                ],
                is_active=True,
            ).exists()
        )