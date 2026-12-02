# pyrefly: ignore [missing-import]
from rest_framework_simplejwt.authentication import JWTAuthentication

class CustomJWTAuthentication(JWTAuthentication):
    def get_user(self, validated_token):
        user = super().get_user(validated_token)

        # Attach token claims directly onto the user object in memory
        user._jwt_is_platform_admin = validated_token.get('is_platform_admin', user.is_platform_admin)
        user._jwt_roles = set(validated_token.get('roles', []))
        user._jwt_admin_clinic_ids = set(validated_token.get('admin_clinic_ids', []))

        return user