import smtplib
from datetime import timedelta
from urllib.parse import parse_qs, urlparse
from unittest.mock import patch

from django.core import mail
from django.test import override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from clinic_onboarding.models import ClinicRequest
from clinic_onboarding.models import ClinicAdminInvitation
from clinics.models import Clinic
from clinics.models import ClinicMembership
from users.models import User


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    DEFAULT_FROM_EMAIL="onboarding@example.com",
)
class ClinicRequestCreateTests(APITestCase):
    endpoint = "/onboarding/clinic-requests/"

    def request_data(self):
        return {
            "clinic_name": "Northside Clinic",
            "clinic_email": "contact@northside.example",
            "clinic_phone": "+1-555-0100",
            "clinic_address": "10 Main Street",
            "timezone": "Asia/Karachi",
            "contact_name": "Alex Smith",
            "contact_email": "alex@northside.example",
            "contact_role": "Clinic owner",
            "message": "We would like to join the platform.",
            "status": ClinicRequest.Status.APPROVED,
        }

    def submit_request(self):
        return self.client.post(self.endpoint, self.request_data(), format="json")

    def emailed_token(self):
        verification_link = next(
            line
            for line in mail.outbox[-1].body.splitlines()
            if line.startswith("http")
        )
        return parse_qs(urlparse(verification_link).query)["token"][0]

    def test_submit_sends_link_and_does_not_create_clinic(self):
        response = self.submit_request()

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        clinic_request = ClinicRequest.objects.get()
        self.assertEqual(
            clinic_request.status,
            ClinicRequest.Status.PENDING_VERIFICATION,
        )
        self.assertTrue(clinic_request.verification_token_hash)
        self.assertNotIn(
            clinic_request.verification_token_hash,
            str(response.data),
        )
        self.assertNotIn(self.emailed_token(), str(response.data))
        self.assertIsNotNone(clinic_request.verification_token_expires_at)
        self.assertIsNone(clinic_request.email_verified_at)
        self.assertEqual(len(mail.outbox), 1)
        verification_link = next(
            line
            for line in mail.outbox[0].body.splitlines()
            if line.startswith("http")
        )
        self.assertEqual(
            urlparse(verification_link).scheme
            + "://"
            + urlparse(verification_link).netloc
            + urlparse(verification_link).path,
            "http://localhost:3000/clinic-requests/verify",
        )
        self.assertEqual(Clinic.objects.count(), 0)

    def test_frontend_submits_email_token_to_verification_api(self):
        self.submit_request()
        token = self.emailed_token()
        response = self.client.post(
            f"{self.endpoint}verify/",
            {"token": token},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        clinic_request = ClinicRequest.objects.get()
        clinic_request.refresh_from_db()
        self.assertEqual(clinic_request.status, ClinicRequest.Status.PENDING_REVIEW)
        self.assertIsNotNone(clinic_request.email_verified_at)
        self.assertEqual(clinic_request.verification_token_hash, "")
        self.assertIsNone(clinic_request.verification_token_expires_at)

    def test_api_verification_rejects_reuse_and_expired_tokens(self):
        self.submit_request()
        token = self.emailed_token()
        response = self.client.post(
            f"{self.endpoint}verify/",
            {"token": token},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

        response = self.client.post(
            f"{self.endpoint}verify/",
            {"token": token},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        self.submit_request()
        expired_request = ClinicRequest.objects.get(
            status=ClinicRequest.Status.PENDING_VERIFICATION
        )
        expired_request.verification_token_expires_at = (
            timezone.now() - timedelta(seconds=1)
        )
        expired_request.save(update_fields=["verification_token_expires_at"])
        expired_token = self.emailed_token()

        response = self.client.post(
            f"{self.endpoint}verify/",
            {"token": expired_token},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_email_failure_does_not_leave_an_unusable_request(self):
        with patch(
            "clinic_onboarding.services.send_mail",
            side_effect=smtplib.SMTPException("SMTP unavailable"),
        ):
            response = self.submit_request()

        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(ClinicRequest.objects.count(), 0)

    def test_missing_required_contact_fields_are_rejected(self):
        response = self.client.post(
            self.endpoint,
            {"clinic_name": "Northside Clinic"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(ClinicRequest.objects.count(), 0)
        self.assertEqual(len(mail.outbox), 0)

    def test_timezone_is_required_and_must_be_a_valid_iana_name(self):
        data = self.request_data()
        data.pop("timezone")
        response = self.client.post(self.endpoint, data, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        data = self.request_data()
        data["timezone"] = "Not/A_Timezone"
        response = self.client.post(self.endpoint, data, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(ClinicRequest.objects.count(), 0)


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    DEFAULT_FROM_EMAIL="onboarding@example.com",
    CLINIC_ADMIN_INVITATION_URL=(
        "http://localhost:3000/clinic-invitations/accept"
    ),
)
class ClinicRequestReviewAndInvitationTests(APITestCase):
    review_url = "/onboarding/admin/clinic-requests/"

    def setUp(self):
        self.admin = User.objects.create_user(
            username="platform-admin",
            email="platform-admin@example.com",
            password="pass12345",
            is_platform_admin=True,
        )
        self.request = ClinicRequest.objects.create(
            clinic_name="Northside Clinic",
            clinic_email="clinic@northside.example",
            clinic_phone="+1-555-0100",
            clinic_address="10 Main Street",
            timezone="Asia/Karachi",
            contact_name="Alex Smith",
            contact_email="alex@northside.example",
            status=ClinicRequest.Status.PENDING_REVIEW,
            email_verified_at=timezone.now(),
        )

    def test_only_platform_admin_can_list_requests(self):
        response = self.client.get(self.review_url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

        self.client.force_authenticate(self.admin)
        response = self.client.get(self.review_url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["id"], self.request.pk)

    def test_approval_creates_clinic_and_emails_admin_invitation(self):
        self.client.force_authenticate(self.admin)
        response = self.client.post(
            f"{self.review_url}{self.request.pk}/approve/",
            {},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        clinic = Clinic.objects.get(email="clinic@northside.example")
        invitation = ClinicAdminInvitation.objects.get(
            clinic_request=self.request
        )
        self.request.refresh_from_db()
        self.assertEqual(self.request.status, ClinicRequest.Status.APPROVED)
        self.assertEqual(self.request.reviewed_by, self.admin)
        self.assertEqual(invitation.email, self.request.contact_email)
        self.assertEqual(invitation.status, ClinicAdminInvitation.Status.PENDING)
        self.assertEqual(ClinicMembership.objects.count(), 0)
        self.assertEqual(clinic.timezone, "Asia/Karachi")

        invitation_link = next(
            line
            for line in mail.outbox[0].body.splitlines()
            if line.startswith("http")
        )
        self.assertTrue(
            invitation_link.startswith(
                "http://localhost:3000/clinic-invitations/accept?token="
            )
        )
        raw_token = parse_qs(urlparse(invitation_link).query)["token"][0]
        self.assertNotEqual(
            invitation.token_hash,
            raw_token,
        )

        invitee = User.objects.create_user(
            username="alex",
            email="alex@northside.example",
            password="pass12345",
        )
        self.client.force_authenticate(invitee)
        response = self.client.post(
            "/onboarding/clinic-invitations/accept/",
            {"token": raw_token},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        membership = ClinicMembership.objects.get(
            user=invitee,
            clinic=clinic,
            role=ClinicMembership.Role.CLINIC_ADMIN,
        )
        self.assertTrue(membership.is_active)
        invitation.refresh_from_db()
        self.assertEqual(invitation.status, ClinicAdminInvitation.Status.ACCEPTED)
        self.assertEqual(invitation.accepted_by, invitee)
        self.assertIsNone(invitation.token_hash)
        self.assertEqual(len(mail.outbox), 2)
        self.assertTrue(response.data["confirmation_email_sent"])

    def test_invitation_cannot_be_accepted_by_another_email(self):
        self.client.force_authenticate(self.admin)
        self.client.post(
            f"{self.review_url}{self.request.pk}/approve/",
            {},
            format="json",
        )
        invitation = ClinicAdminInvitation.objects.get(
            clinic_request=self.request
        )
        invitation_link = next(
            line
            for line in mail.outbox[0].body.splitlines()
            if line.startswith("http")
        )
        token = parse_qs(urlparse(invitation_link).query)["token"][0]
        other_user = User.objects.create_user(
            username="other",
            email="other@example.com",
            password="pass12345",
        )
        self.client.force_authenticate(other_user)

        response = self.client.post(
            "/onboarding/clinic-invitations/accept/",
            {"token": token},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(ClinicMembership.objects.count(), 0)
        invitation.refresh_from_db()
        self.assertEqual(invitation.status, ClinicAdminInvitation.Status.PENDING)

    def test_approval_email_failure_rolls_back_clinic_and_request_status(self):
        self.client.force_authenticate(self.admin)
        with patch(
            "clinic_onboarding.services.send_mail",
            side_effect=smtplib.SMTPException("SMTP unavailable"),
        ):
            response = self.client.post(
                f"{self.review_url}{self.request.pk}/approve/",
                {},
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(Clinic.objects.count(), 0)
        self.assertEqual(ClinicAdminInvitation.objects.count(), 0)
        self.request.refresh_from_db()
        self.assertEqual(self.request.status, ClinicRequest.Status.PENDING_REVIEW)
