import threading
import time
import uuid
from datetime import UTC, datetime, timedelta
from enum import StrEnum

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from jwt import InvalidTokenError

from app.core.config import get_settings


class UserRole(StrEnum):
    ADMIN = "admin"
    ENGINEER = "engineer"
    VIEWER = "viewer"


_password_hasher = PasswordHasher(
    time_cost=2,
    memory_cost=65536,
    parallelism=2,
)

_REVOKED_LOCK = threading.Lock()
_REVOKED_JTIS: dict[str, int] = {}


def revoke_token_jti(jti: str | None, exp: int | None = None) -> None:
    """Record a revoked JWT ID until its natural expiration timestamp."""
    if not jti:
        return
    now = int(time.time())
    expiry = int(exp) if exp is not None else now + 7 * 24 * 60 * 60
    with _REVOKED_LOCK:
        stale = [key for key, ts in _REVOKED_JTIS.items() if ts <= now]
        for key in stale:
            _REVOKED_JTIS.pop(key, None)
        _REVOKED_JTIS[jti] = expiry


def is_token_jti_revoked(jti: str | None) -> bool:
    """Return True if a token JTI was explicitly revoked via logout or rotation."""
    if not jti:
        return False
    now = int(time.time())
    with _REVOKED_LOCK:
        expiry = _REVOKED_JTIS.get(jti)
        if expiry is None:
            return False
        if expiry <= now:
            _REVOKED_JTIS.pop(jti, None)
            return False
        return True


def reset_revoked_tokens() -> None:
    """Clear the in-memory JTI revocation cache (used between tests)."""
    with _REVOKED_LOCK:
        _REVOKED_JTIS.clear()


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plaintext password against an Argon2id hash."""
    try:
        return _password_hasher.verify(hashed_password, plain_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def create_access_token(
    subject: str,
    role: str,
    expires_delta: timedelta | None = None,
) -> str:
    """Create a signed JWT access token."""
    settings = get_settings()
    now = datetime.now(UTC)
    expire = now + (expires_delta or timedelta(minutes=settings.access_token_expire_minutes))
    payload = {
        "sub": subject,
        "role": role,
        "type": "access",
        "jti": str(uuid.uuid4()),
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    return jwt.encode(payload, settings.jwt_signing_key, algorithm=settings.jwt_algorithm)


def create_refresh_token(
    subject: str,
    role: str,
    expires_delta: timedelta | None = None,
) -> str:
    """Create a signed JWT refresh token for httpOnly cookie rotation."""
    settings = get_settings()
    now = datetime.now(UTC)
    expire = now + (expires_delta or timedelta(days=7))
    payload = {
        "sub": subject,
        "role": role,
        "type": "refresh",
        "jti": str(uuid.uuid4()),
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    return jwt.encode(payload, settings.jwt_signing_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> dict:
    """Decode and validate a JWT access token."""
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.jwt_signing_key,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "role", "exp", "iat", "type"]},
        )
    except InvalidTokenError as exc:
        raise ValueError("Invalid or expired authentication token") from exc

    if payload.get("type") != "access" or is_token_jti_revoked(payload.get("jti")):
        raise ValueError("Invalid token type or revoked token")
    return payload


def decode_refresh_token(token: str) -> dict:
    """Decode and validate a JWT refresh token from httpOnly cookie."""
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            settings.jwt_signing_key,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "role", "exp", "iat", "type"]},
        )
    except InvalidTokenError as exc:
        raise ValueError("Session expired") from exc

    if payload.get("type") != "refresh" or is_token_jti_revoked(payload.get("jti")):
        raise ValueError("Invalid token type or revoked session")
    return payload
