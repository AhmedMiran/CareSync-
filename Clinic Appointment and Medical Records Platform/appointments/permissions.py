# pyrefly: ignore [missing-import]
from rest_framework import permissions

class IsAppointmentParticipantOrAdmin(permissions.BasePermission):
    """
    Object-level permission for appointments:
    - Platform Admin: Full access.
    - Clinic Admin: Full access to appointments in their clinic.
    - Doctor: Can view and update status of their assigned appointments.
    - Patient: Can view and cancel their own appointments.
    """

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated)

    def has_object_permission(self, request, view, obj):
        user = request.user

        if user.is_platform_admin:
            return True

        is_clinic_staff = user.memberships.filter(
            clinic=obj.clinic, role__in=['CLINIC_ADMIN','RECEPTIONIST'], is_active=True  
        ).exists()
        if is_clinic_staff:
            return True

        if view.action == 'update_status':
            return obj.doctor_id == user.id

        if view.action == 'cancel_appointment':
            return obj.doctor_id == user.id or obj.patient_id == user.id

        if request.method in permissions.SAFE_METHODS:
            return obj.doctor_id == user.id or obj.patient_id == user.id

        return False
