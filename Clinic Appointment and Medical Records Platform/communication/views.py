from urllib.parse import urlencode

from django.conf import settings
from django.contrib.auth import get_user_model
from django.shortcuts import redirect

from django.core import paginator
from django.db.migrations import serializer
from rest_framework import status,generics
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.pagination import PageNumberPagination

from clinics.models import Clinic, ClinicMembership
from communication.models import ClinicEmailConfiguration, EmailMessageLog
from communication.permissions import IsClinicAdminForEmailConfig
from communication.services import gmail_service
from communication.utils.encryption import encrypt_token
from communication.serializers import EmailMessageLogSerializer
from django.utils import timezone


class GmailConnectView(APIView):
    """
    GET /communications/connect/?clinic_id=<uuid>

    Returns a Google OAuth consent URL. The frontend redirects the user there.
    Only clinic admins (or platform admins) can initiate this.
    """
    permission_classes = [IsAuthenticated, IsClinicAdminForEmailConfig]

    def get(self, request):
        clinic_id = request.query_params.get('clinic_id')
        if not clinic_id:
            return Response(
                {'detail': 'clinic_id query parameter is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not settings.GOOGLE_OAUTH_CLIENT_ID or not settings.GOOGLE_OAUTH_CLIENT_SECRET:
            return Response(
                {'detail': 'Google OAuth is not configured on the server.'},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        try:
            auth_url = gmail_service.build_authorization_url(
                clinic_id=clinic_id,
                user_id=str(request.user.id),
                redirect_uri=settings.GOOGLE_OAUTH_REDIRECT_URI,
            )
        except Exception as exc:
            return Response(
                {'detail': f'Failed to build OAuth URL: {exc}'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        return Response({'auth_url': auth_url}, status=status.HTTP_200_OK)


class GmailOAuthCallbackView(APIView):
    """
    GET /communications/oauth/callback/?code=<code>&state=<state>

    Google redirects here after the user grants permission. Exchanges the code
    for tokens, fetches the user's email, and saves the encrypted refresh token
    against the clinic.
    """
    permission_classes = [AllowAny]

    def _redirect(self, clinic_id, connected, error=None):
        base_url = getattr(settings, 'FRONTEND_BASE_URL', 'http://localhost:3000')
        path = f"/clinics/{clinic_id}/email-config"
        params = {'connected': 'true' if connected else 'false'}
        if error:
            params['error'] = error
        return redirect(f"{base_url.rstrip('/')}{path}?{urlencode(params)}")

    def get(self, request):
        code = request.query_params.get('code')
        state = request.query_params.get('state')
        error = request.query_params.get('error')

        clinic_id = None
        if state:
            try:
                clinic_id, _ = gmail_service.verify_oauth_state(state)
            except ValueError:
                clinic_id = None

        if error:
            if clinic_id:
                return self._redirect(clinic_id, False, error=f'Google OAuth cancelled: {error}')
            return Response(
                {'detail': f'Google OAuth cancelled: {error}'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not code or not state:
            if clinic_id:
                return self._redirect(clinic_id, False, error='Missing code or state parameter.')
            return Response(
                {'detail': 'Missing code or state parameter.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            clinic_id, user_id = gmail_service.verify_oauth_state(state)
        except ValueError as exc:
            return Response(
                {'detail': str(exc)},
                status=status.HTTP_400_BAD_REQUEST,
            )

        User = get_user_model()
        try:
            actor = User.objects.get(pk=user_id, is_active=True)
        except User.DoesNotExist:
            return self._redirect(clinic_id, False, error='Invalid OAuth state user.')

        try:
            tokens = gmail_service.exchange_code_for_tokens(
                code=code,
                redirect_uri=settings.GOOGLE_OAUTH_REDIRECT_URI,
            )
        except Exception as exc:
            return self._redirect(clinic_id, False, error=f'Failed to exchange OAuth code: {exc}')

        refresh_token = tokens.get('refresh_token')
        if not refresh_token:
            return self._redirect(
                clinic_id, False,
                error='Google did not return a refresh token. Re-authenticate with prompt=consent.',
            )

        try:
            user_info = gmail_service.get_google_user_info(tokens['access_token'])
        except Exception as exc:
            return self._redirect(clinic_id, False, error=f'Failed to fetch email from Google: {exc}')

        sender_email = user_info.get('email') or ''
        if not sender_email:
            return self._redirect(clinic_id, False, error='Google account has no email address.')

        try:
            clinic = Clinic.objects.get(pk=clinic_id)
        except Clinic.DoesNotExist:
            return self._redirect(clinic_id, False, error='Clinic not found.')

        is_admin = ClinicMembership.objects.filter(
            user=actor,
            clinic=clinic,
            role=ClinicMembership.Role.CLINIC_ADMIN,
            is_active=True,
        ).exists()
        if not is_admin and not getattr(actor, 'is_platform_admin', False):
            return self._redirect(clinic_id, False, error='You are not a clinic admin for this clinic.')

        encrypted_token = encrypt_token(refresh_token)

        ClinicEmailConfiguration.objects.update_or_create(
            clinic=clinic,
            defaults={
                'sender_email': sender_email,
                'sender_name': '',
                'encrypted_refresh_token': encrypted_token,
                'is_connected': True,
                'connected_at': timezone.now(),
            },
        )

        return self._redirect(clinic_id, True)


class GmailDisconnectView(APIView):
    """
    POST /communications/disconnect/

    Body: { clinic_id: <uuid> }

    Revokes the clinic's Gmail refresh token and clears local storage.
    Only clinic admins (or platform admins) can disconnect.
    """
    permission_classes = [IsAuthenticated, IsClinicAdminForEmailConfig]

    def post(self, request):
        clinic_id = request.data.get('clinic_id')
        if not clinic_id:
            return Response(
                {'detail': 'clinic_id is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            clinic = Clinic.objects.get(pk=clinic_id)
        except Clinic.DoesNotExist:
            return Response(
                {'detail': 'Clinic not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            gmail_service.revoke_clinic_credentials(clinic)
        except Exception as exc:
            return Response(
                {'detail': f'Disconnect failed: {exc}'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        return Response(
            {'detail': 'Gmail disconnected.', 'clinic_id': clinic_id},
            status=status.HTTP_200_OK,
        )


class GmailStatusView(APIView):
    """
    GET /communications/status/?clinic_id=<uuid>

    Returns the clinic's Gmail connection status.
    """
    permission_classes = [IsAuthenticated, IsClinicAdminForEmailConfig]

    def get(self, request):
        clinic_id = request.query_params.get('clinic_id')
        if not clinic_id:
            return Response(
                {'detail': 'clinic_id query parameter is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            clinic = Clinic.objects.get(pk=clinic_id)
        except Clinic.DoesNotExist:
            return Response(
                {'detail': 'Clinic not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            config = ClinicEmailConfiguration.objects.get(clinic=clinic)
            return Response(
                {
                    'clinic_id': str(clinic.id),
                    'is_connected': config.is_connected,
                    'sender_email': config.sender_email,
                    'sender_name': config.sender_name,
                    'connected_at': config.connected_at,
                    'updated_at': config.updated_at,
                },
                status=status.HTTP_200_OK,
            )
        except ClinicEmailConfiguration.DoesNotExist:
            return Response(
                {
                    'clinic_id': str(clinic.id),
                    'is_connected': False,
                    'sender_email': '',
                    'sender_name': '',
                    'connected_at': None,
                    'updated_at': None,
                },
                status=status.HTTP_200_OK,
            )


class EmailListPagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = 'page_size'
    max_page_size = 100


class EmailTrackingListView(APIView):
    """
    GET /communications/emails/?clinic_id=<uuid>

    Returns paginated list of all emails sent for a clinic.
    Used by the frontend email management page.
    """
    permission_classes = [IsAuthenticated, IsClinicAdminForEmailConfig]
    pagination_class = EmailListPagination

    def get(self, request):
        clinic_id = request.query_params.get('clinic_id')
        if not clinic_id:
            return Response(
                {'detail': 'clinic_id query parameter is required.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            clinic = Clinic.objects.get(pk=clinic_id)
        except Clinic.DoesNotExist:
            return Response(
                {'detail': 'Clinic not found.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        queryset = EmailMessageLog.objects.filter(
            clinic=clinic
        ).order_by('-created_at')

        paginator = EmailListPagination()
        page = paginator.paginate_queryset(queryset, request, view=self)
        serializer = EmailMessageLogSerializer(page, many=True)
        return paginator.get_paginated_response(serializer.data)
        
        # page = self.paginate_queryset(queryset)
        # if page is not None:
        #     serializer = EmailMessageLogSerializer(page, many=True)
        #     return self.get_paginated_response(serializer.data)

        # serializer = EmailMessageLogSerializer(queryset, many=True)
        # return Response(serializer.data, status=status.HTTP_200_OK)
