from django.urls import path

from clinic_onboarding.views import (
    ClinicAdminInvitationAcceptView,
    ClinicRequestApproveView,
    ClinicRequestCreateView,
    ClinicRequestRejectView,
    ClinicRequestReviewListView,
    ClinicRequestVerifyView,
)


urlpatterns = [
    path(
        "clinic-requests/",
        ClinicRequestCreateView.as_view(),
        name="clinic-request-create",
    ),
    path(
        "clinic-requests/verify/",
        ClinicRequestVerifyView.as_view(),
        name="clinic-request-verify",
    ),
    path(
        "admin/clinic-requests/",
        ClinicRequestReviewListView.as_view(),
        name="clinic-request-review-list",
    ),
    path(
        "admin/clinic-requests/<int:request_id>/approve/",
        ClinicRequestApproveView.as_view(),
        name="clinic-request-approve",
    ),
    path(
        "admin/clinic-requests/<int:request_id>/reject/",
        ClinicRequestRejectView.as_view(),
        name="clinic-request-reject",
    ),
    path(
        "clinic-invitations/accept/",
        ClinicAdminInvitationAcceptView.as_view(),
        name="clinic-admin-invitation-accept",
    ),
]
