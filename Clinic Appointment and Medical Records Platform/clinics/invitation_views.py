from datetime import timedelta
from urllib.parse import urlencode

from django.conf import settings
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, permissions, status
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.views import APIView
import hashlib
import secrets

from clinics.models import Clinic, ClinicStaffInvitation
from clinics.permissions import (
    CanManageClinicStaffInvitations,
    is_platform_admin,
)
from clinics.serializers import (
    ClinicStaffInvitationAcceptSerializer,
    ClinicStaffInvitationCreateSerializer,
    ClinicStaffInvitationSerializer,
)
from clinics.staff_invitations import (
    accept_staff_invitation,
    create_staff_invitation,
    revoke_staff_invitation,
    send_staff_invitation_acceptance_email,
    _send_clinic_email,
)


class ClinicStaffInvitationPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


class ClinicStaffAssignmentPolicyView(APIView):
    permission_classes = [CanManageClinicStaffInvitations]

    def get(self, request, clinic_id):
        clinic = get_object_or_404(Clinic, pk=clinic_id)
        can_assign = clinic.is_active
        allowed_roles = list(ClinicStaffInvitation.Role.values)
        if is_platform_admin(request.user):
            allowed_roles = [
                role
                for role in allowed_roles
                if role != ClinicStaffInvitation.Role.CLINIC_ADMIN
            ]
        return Response({
            "can_assign": can_assign,
            "allowed_roles": allowed_roles if can_assign else [],
            "actor_scope": (
                "PLATFORM" if is_platform_admin(request.user) else "CLINIC"
            ),
            "clinic_active": clinic.is_active,
        })


class ClinicStaffInvitationListCreateView(generics.ListCreateAPIView):
    permission_classes = [CanManageClinicStaffInvitations]
    pagination_class = ClinicStaffInvitationPagination

    def get_queryset(self):
        return ClinicStaffInvitation.objects.filter(
            clinic_id=self.kwargs["clinic_id"]
        ).select_related("clinic", "invited_by", "accepted_by")

    def get_serializer_class(self):
        if self.request.method == "POST":
            return ClinicStaffInvitationCreateSerializer
        return ClinicStaffInvitationSerializer

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        invitation = create_staff_invitation(
            self.kwargs["clinic_id"],
            request.user,
            serializer.validated_data,
        )
        return Response(
            ClinicStaffInvitationSerializer(
                invitation,
                context=self.get_serializer_context(),
            ).data,
            status=status.HTTP_201_CREATED,
        )


class ClinicStaffInvitationDetailView(generics.RetrieveAPIView):
    serializer_class = ClinicStaffInvitationSerializer
    permission_classes = [CanManageClinicStaffInvitations]
    lookup_url_kwarg = "invitation_id"

    def get_queryset(self):
        return ClinicStaffInvitation.objects.filter(
            clinic_id=self.kwargs["clinic_id"]
        ).select_related("clinic", "invited_by", "accepted_by")


class ClinicStaffInvitationRevokeView(APIView):
    permission_classes = [CanManageClinicStaffInvitations]

    def post(self, request, clinic_id, invitation_id):
        invitation = get_object_or_404(
            ClinicStaffInvitation.objects.filter(clinic_id=clinic_id),
            pk=invitation_id,
        )
        invitation = revoke_staff_invitation(invitation)
        return Response(ClinicStaffInvitationSerializer(invitation).data)


class ClinicStaffInvitationResendEmailView(APIView):
    """Re-send the invitation email (e.g. after a previous failure)."""

    permission_classes = [CanManageClinicStaffInvitations]

    def post(self, request, clinic_id, invitation_id):
        invitation = get_object_or_404(
            ClinicStaffInvitation.objects.filter(clinic_id=clinic_id),
            pk=invitation_id,
        )

        if invitation.status != ClinicStaffInvitation.Status.PENDING:
            return Response(
                {"detail": "Can only re-send emails for pending invitations."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if invitation.is_pending and invitation.email_status in [
            ClinicStaffInvitation.EmailStatus.SENT,
        ]:
            return Response(
                {"detail": "Invitation email was already sent."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Regenerate a fresh token if the old one is expired/consumed.
        import hashlib
        import secrets

        raw_token = secrets.token_urlsafe(32)
        invitation.token_hash = hashlib.sha256(
            raw_token.encode("utf-8")
        ).hexdigest()
        from django.utils import timezone
        from datetime import timedelta

        invitation.expires_at = timezone.now() + timedelta(days=7)
        invitation.status = ClinicStaffInvitation.Status.PENDING
        invitation.email_status = ClinicStaffInvitation.EmailStatus.PENDING
        invitation.email_error = None
        invitation.accepted_at = None
        invitation.accepted_by = None
        invitation.revoked_at = None
        invitation.save(
            update_fields=[
                "token_hash",
                "expires_at",
                "status",
                "email_status",
                "email_error",
                "accepted_at",
                "accepted_by",
                "revoked_at",
            ]
        )

        invitation_url = (
            f"{settings.CLINIC_STAFF_INVITATION_URL}"
            f"?{urlencode({'token': raw_token})}"
        )
        email_sent = _send_clinic_email(
            invitation.clinic,
            f"Invitation to join {invitation.clinic.name}",
            (
                f"You have been invited to join {invitation.clinic.name} as a "
                f"{invitation.get_role_display()}.\n\n"
                "Open this link to accept the invitation:\n"
                f"{invitation_url}\n\n"
                "This one-time link expires in 7 days. If you do not have an "
                "account, you can register using this invitation."
            ),
            invitation.email,
            source_type='staff_invitation',
            source_id=invitation.id,
        )
        if email_sent:
            invitation.email_status = ClinicStaffInvitation.EmailStatus.SENT
            invitation.email_sent_at = timezone.now()
            invitation.email_error = None
        else:
            invitation.email_status = ClinicStaffInvitation.EmailStatus.FAILED
            invitation.email_error = "Email delivery failed"
        invitation.save(
            update_fields=[
                "email_status",
                "email_sent_at",
                "email_error",
            ]
        )

        return Response(
            ClinicStaffInvitationSerializer(invitation).data,
            status=status.HTTP_200_OK,
        )


class ClinicStaffInvitationAcceptView(generics.GenericAPIView):
    serializer_class = ClinicStaffInvitationAcceptSerializer
    permission_classes = [permissions.AllowAny]

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        registration_data = None
        user = request.user if request.user.is_authenticated else None
        if user is None:
            registration_data = {
                key: value
                for key, value in values.items()
                if key != "token"
            }
            registration_data.pop("re_password", None)

        invitation, membership, user, created_user = accept_staff_invitation(
            values["token"],
            user=user,
            registration_data=registration_data,
        )
        try:
            email_sent = send_staff_invitation_acceptance_email(invitation, user)
        except Exception:
            email_sent = False

        return Response({
            "detail": "Invitation accepted.",
            "clinic_id": invitation.clinic_id,
            "membership_id": membership.pk,
            "role": membership.role,
            "user_id": str(user.pk),
            "account_created": created_user,
            "confirmation_email_sent": email_sent,
        })
