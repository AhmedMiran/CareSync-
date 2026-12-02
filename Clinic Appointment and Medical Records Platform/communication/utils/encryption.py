from django.conf import settings
from rest_framework.exceptions import ValidationError


def _get_fernet():
    from cryptography.fernet import Fernet, InvalidToken

    key = getattr(settings, 'EMAIL_TOKEN_ENCRYPTION_KEY', '')
    if not key:
        raise ValidationError({
            "encryption": "EMAIL_TOKEN_ENCRYPTION_KEY is not configured."
        })
    try:
        return Fernet(key.encode() if isinstance(key, str) else key)
    except Exception as exc:
        raise ValidationError({
            "encryption": "EMAIL_TOKEN_ENCRYPTION_KEY is invalid."
        }) from exc


def encrypt_token(token: str) -> str:
    fernet = _get_fernet()
    return fernet.encrypt(token.encode()).decode()


def decrypt_token(encrypted_token: str) -> str:
    from cryptography.fernet import InvalidToken

    fernet = _get_fernet()
    try:
        return fernet.decrypt(encrypted_token.encode()).decode()
    except InvalidToken as exc:
        raise ValidationError({
            "encryption": "Stored token is invalid or the encryption key has changed."
        }) from exc
