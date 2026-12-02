from django.db import transaction
from django.conf import settings
from rest_framework import generics, permissions
from rest_framework import status
from rest_framework.response import Response

from clinics.permissions import IsPlatformAdmin
from clinic_onboarding.models import ClinicRequest
from clinic_onboarding.serializers import (
    ClinicAdminInvitationAcceptSerializer,
    ClinicRequestRejectionSerializer,
    ClinicRequestSerializer,
    ClinicRequestVerificationSerializer,
)
from clinic_onboarding.services import (
    EmailServiceUnavailable,
    accept_clinic_admin_invitation,
    approve_clinic_request,
    reject_clinic_request,
    send_verification_email,
    send_invitation_acceptance_email,
    verify_clinic_request_token,
)


class ClinicRequestCreateView(generics.CreateAPIView):
    queryset = ClinicRequest.objects.all()
    serializer_class = ClinicRequestSerializer
    permission_classes = [permissions.AllowAny]

    def perform_create(self, serializer):
        with transaction.atomic():
            clinic_request = serializer.save()
            send_verification_email(
                clinic_request,
                settings.CLINIC_REQUEST_VERIFICATION_URL,
            )


class ClinicRequestVerifyView(generics.GenericAPIView):
    serializer_class = ClinicRequestVerificationSerializer
    permission_classes = [permissions.AllowAny]

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        verify_clinic_request_token(serializer.validated_data["token"])
        return Response(
            {"detail": "Email verified. Your request is pending review."}
        )


class ClinicRequestReviewListView(generics.ListAPIView):
    serializer_class = ClinicRequestSerializer
    permission_classes = [IsPlatformAdmin]

    def get_queryset(self):
        return ClinicRequest.objects.filter(
            status=ClinicRequest.Status.PENDING_REVIEW
        ).select_related("reviewed_by")


class ClinicRequestApproveView(generics.GenericAPIView):
    serializer_class = ClinicRequestSerializer
    permission_classes = [IsPlatformAdmin]

    def post(self, request, request_id):
        clinic_request, clinic, invitation = approve_clinic_request(
            request_id,
            request.user,
        )
        return Response(
            {
                "request_id": clinic_request.pk,
                "status": clinic_request.status,
                "clinic_id": clinic.pk,
                "clinic_name": clinic.name,
                "invitation_email": invitation.email,
                "invitation_expires_at": invitation.expires_at,
            },
            status=status.HTTP_201_CREATED,
        )


class ClinicRequestRejectView(generics.GenericAPIView):
    serializer_class = ClinicRequestRejectionSerializer
    permission_classes = [IsPlatformAdmin]

    def post(self, request, request_id):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        clinic_request = reject_clinic_request(
            request_id,
            request.user,
            serializer.validated_data.get("reason", ""),
        )
        return Response(
            {
                "request_id": clinic_request.pk,
                "status": clinic_request.status,
            }
        )


class ClinicAdminInvitationAcceptView(generics.GenericAPIView):
    serializer_class = ClinicAdminInvitationAcceptSerializer
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        invitation, membership = accept_clinic_admin_invitation(
            serializer.validated_data["token"],
            request.user,
        )
        try:
            send_invitation_acceptance_email(invitation, request.user)
        except EmailServiceUnavailable:
            return Response(
                {
                    "detail": (
                        "Invitation accepted, but the confirmation email "
                        "could not be sent."
                    ),
                    "clinic_id": invitation.clinic_id,
                    "membership_id": membership.pk,
                    "role": membership.role,
                    "confirmation_email_sent": False,
                }
            )

        return Response(
            {
                "detail": "Invitation accepted.",
                "clinic_id": invitation.clinic_id,
                "membership_id": membership.pk,
                "role": membership.role,
                "confirmation_email_sent": True,
            }
        )
