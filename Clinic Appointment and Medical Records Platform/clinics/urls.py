# pyrefly: ignore [missing-import]
from django.urls import path, include
# pyrefly: ignore [missing-import]
from rest_framework.routers import DefaultRouter
from clinics.views import ClinicViewSet, ClinicClosureViewSet, ClinicMembershipViewSet
from clinics.invitation_views import (
    ClinicStaffAssignmentPolicyView,
    ClinicStaffInvitationAcceptView,
    ClinicStaffInvitationDetailView,
    ClinicStaffInvitationListCreateView,
    ClinicStaffInvitationRevokeView,
    ClinicStaffInvitationResendEmailView,
)
from schedules.views import DoctorLeaveViewSet

router = DefaultRouter()
router.register(r'', ClinicViewSet, basename='clinic')

# Helper view mapping for nested membership actions
membership_list = ClinicMembershipViewSet.as_view({
    'get': 'list',
    'post': 'create',
})
membership_detail = ClinicMembershipViewSet.as_view({
    'get': 'retrieve',
    'put': 'update',
    'patch': 'partial_update',
})
membership_deactivate = ClinicMembershipViewSet.as_view({
    'post': 'deactivate',
})
membership_reactivate = ClinicMembershipViewSet.as_view({
    'post': 'reactivate',
})

closure_list = ClinicClosureViewSet.as_view({
    'get': 'list',
    'post': 'create',
})
closure_detail = ClinicClosureViewSet.as_view({
    'get': 'retrieve',
    'delete': 'destroy',
})
doctor_leave_list = DoctorLeaveViewSet.as_view({
    'get': 'list',
    'post': 'create',
})
doctor_leave_detail = DoctorLeaveViewSet.as_view({
    'get': 'retrieve',
    'put': 'update',
    'patch': 'partial_update',
})

urlpatterns = [
    path(
        'staff-invitations/accept/',
        ClinicStaffInvitationAcceptView.as_view(),
        name='clinic-staff-invitation-accept',
    ),
    # Clinic ViewSet CRUD (/api/v1/clinics/ and /api/v1/clinics/<pk>/)
    path('', include(router.urls)),

    path(
        '<uuid:clinic_id>/staff-assignment-policy/',
        ClinicStaffAssignmentPolicyView.as_view(),
        name='clinic-staff-assignment-policy',
    ),
    path(
        '<uuid:clinic_id>/staff-invitations/',
        ClinicStaffInvitationListCreateView.as_view(),
        name='clinic-staff-invitation-list-create',
    ),
    path(
        '<uuid:clinic_id>/staff-invitations/<uuid:invitation_id>/',
        ClinicStaffInvitationDetailView.as_view(),
        name='clinic-staff-invitation-detail',
    ),
    path(
        '<uuid:clinic_id>/staff-invitations/<uuid:invitation_id>/revoke/',
        ClinicStaffInvitationRevokeView.as_view(),
        name='clinic-staff-invitation-revoke',
    ),
    path(
        '<uuid:clinic_id>/staff-invitations/<uuid:invitation_id>/resend-email/',
        ClinicStaffInvitationResendEmailView.as_view(),
        name='clinic-staff-invitation-resend-email',
    ),
    
    # Nested Staff & Role Membership endpoints
    path('<uuid:clinic_pk>/memberships/', membership_list, name='clinic-membership-list'),
    path('<uuid:clinic_pk>/memberships/<int:pk>/', membership_detail, name='clinic-membership-detail'),
    path(
        '<uuid:clinic_pk>/memberships/<int:pk>/deactivate/',
        membership_deactivate,
        name='clinic-membership-deactivate',
    ),
    path(
        '<uuid:clinic_pk>/memberships/<int:pk>/reactivate/',
        membership_reactivate,
        name='clinic-membership-reactivate',
    ),

    # Nested Clinic Closure endpoints
    path('<uuid:clinic_pk>/closures/', closure_list, name='clinic-closure-list'),
    path('<uuid:clinic_pk>/closures/<uuid:pk>/', closure_detail, name='clinic-closure-detail'),

    # Nested Doctor Leave endpoints
    path(
        '<uuid:clinic_pk>/doctor-leaves/',
        doctor_leave_list,
        name='clinic-doctor-leave-list',
    ),
    path(
        '<uuid:clinic_pk>/doctor-leaves/<uuid:pk>/',
        doctor_leave_detail,
        name='clinic-doctor-leave-detail',
    ),
]