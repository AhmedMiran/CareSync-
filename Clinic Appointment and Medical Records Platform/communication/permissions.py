from rest_framework import permissions

from clinics.models import ClinicMembership


class IsClinicAdminForEmailConfig(permissions.BasePermission):
    """
    Allows access only to clinic admins for a specific clinic's email configuration.
    Platform admins are also allowed.
    """

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False

        if getattr(user, 'is_platform_admin', False):
            return True

        clinic_id = (
            view.kwargs.get('clinic_id')
            or view.kwargs.get('clinic_pk')
            or request.query_params.get('clinic_id')
            or (request.data.get('clinic_id') if hasattr(request, 'data') else None)
        )
        if not clinic_id:
            return False

        return ClinicMembership.objects.filter(
            user=user,
            clinic_id=clinic_id,
            role=ClinicMembership.Role.CLINIC_ADMIN,
            is_active=True,
        ).exists()
