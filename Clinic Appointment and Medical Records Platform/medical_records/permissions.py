# # pyrefly: ignore [missing-import]
# from rest_framework import permissions

# class CanManageMedicalRecords(permissions.BasePermission):
#     """
#     RBAC for Medical Records & Prescriptions:
#     - Patients: Read-only access (GET, HEAD, OPTIONS). The POST form is hidden from them.
#     - Doctors & Admins: Full access to create (POST) and update records.
#     """

#     def has_permission(self, request, view):
#         if not (request.user and request.user.is_authenticated):
#             return False

#         # 1. Allow all logged-in users (including Patients) to view records (GET)
#         if request.method in permissions.SAFE_METHODS:
#             return True

#         # 2. COMPLIANCE: Only Platform Admins can hard-delete medical data
#         if request.method == 'DELETE':
#             return request.user.is_platform_admin

#         # 3. For POST, PUT, PATCH: User MUST be a Doctor, Clinic Admin, or Platform Admin
#         user = request.user
#         if user.is_platform_admin:
#             return True

#         # Check if user holds an active DOCTOR or CLINIC_ADMIN role in any clinic
#         # return user.memberships.filter(
#         #     role__in=['DOCTOR', 'CLINIC_ADMIN'],
#         #     is_active=True
#         # ).exists()

#         return user.is_doctor or bool(user.admin_clinic_ids)

#     def has_object_permission(self, request, view, obj):
#         user = request.user

#         if user.is_platform_admin:
#             return True

#         is_clinic_admin = user.memberships.filter(
#             clinic=obj.clinic, role='CLINIC_ADMIN', is_active=True
#         ).exists()
#         if is_clinic_admin:
#             return True

#         # Patients can only view their own specific medical records
#         if obj.patient == user:
#             return request.method in permissions.SAFE_METHODS

#         # Doctors assigned to the record have full object access
#         if obj.doctor == user:
#             return True

#         return False

# pyrefly: ignore [missing-import]
from rest_framework import permissions

class CanManageMedicalRecords(permissions.BasePermission):
    """
    RBAC for Medical Records & Prescriptions:
    - Patients: Read-only access (GET, HEAD, OPTIONS).
    - Doctors & Admins: Full access to create (POST) and update records.
    """

    def has_permission(self, request, view):
        if not (request.user and request.user.is_authenticated):
            return False

        # 1. Allow all authenticated users (including Patients) to view (GET)
        if request.method in permissions.SAFE_METHODS:
            return True

        user = request.user

        # 2. COMPLIANCE: Only Platform Admins can hard-delete medical data
        if request.method == 'DELETE':
            return user.is_platform_admin

        # 3. For POST, PUT, PATCH: User MUST be a Doctor, Clinic Admin, or Platform Admin
        if user.is_platform_admin:
            return True

        # ⚡ 0 DB QUERIES: Uses JWT-cached properties instead of querying PostgreSQL
        return user.is_doctor or bool(user.admin_clinic_ids)

    def has_object_permission(self, request, view, obj):
        user = request.user

        if user.is_platform_admin:
            return True

        # ⚡ 0 DB QUERIES: Checks if the object's clinic ID exists in the user's JWT admin list
        if str(obj.clinic_id) in user.admin_clinic_ids:
            return True

        # ⚡ Compare raw FK IDs to prevent extra User model fetches
        if obj.patient_id == user.id:
            return request.method in permissions.SAFE_METHODS

        if obj.doctor_id == user.id:
            return True

        return False