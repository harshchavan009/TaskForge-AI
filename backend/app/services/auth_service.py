import secrets
import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import ConflictError, NotFoundError, TaskForgeError
from app.core.logging import get_logger
from app.core.security import (
    UserRole,
    create_access_token,
    decode_refresh_token,
    hash_password,
    revoke_token_jti,
    verify_password,
)
from app.db.models.user import User
from app.schemas.auth import (
    AdminCreateUserRequest,
    AuthTokenResponse,
    LoginRequest,
    RegisterRequest,
    UpdateUserRoleRequest,
    UserResponse,
)

logger = get_logger("taskforge.auth")


def register_user(db: Session, payload: RegisterRequest) -> AuthTokenResponse:
    """Register an account when public signup is enabled or a valid invite/allowlist matches."""
    settings = get_settings()
    email = payload.email.lower().strip()
    invite_ok = bool(
        settings.signup_invite_code
        and payload.invite_code
        and secrets.compare_digest(payload.invite_code.strip(), settings.signup_invite_code.strip())
    )
    allowlist_ok = email in settings.signup_allowlist_set
    if not settings.allow_public_signup and not invite_ok and not allowlist_ok:
        raise TaskForgeError(
            "Public registration is disabled. Provide a valid invite code or request an admin-provisioned account.",
            status_code=403,
            code="signup_disabled",
        )

    existing = db.scalar(select(User).where(User.email == email))
    if existing is not None:
        raise ConflictError("An account with this email already exists")

    user_count = db.scalar(select(func.count()).select_from(User)) or 0
    role = UserRole.ADMIN.value if user_count == 0 else UserRole.ENGINEER.value

    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        hashed_password=hash_password(payload.password),
        role=role,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(subject=str(user.id), role=user.role)
    logger.info("user_registered", user_id=str(user.id), role=user.role)
    return AuthTokenResponse(
        access_token=token,
        expires_in_minutes=settings.access_token_expire_minutes,
        user=UserResponse.model_validate(user),
    )


def admin_create_user(db: Session, payload: AdminCreateUserRequest) -> User:
    """Provision a workspace user via an authenticated administrator."""
    email = payload.email.lower().strip()
    existing = db.scalar(select(User).where(User.email == email))
    if existing is not None:
        raise ConflictError("An account with this email already exists")

    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        hashed_password=hash_password(payload.password),
        role=payload.role.value,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    logger.info("admin_created_user", user_id=str(user.id), role=user.role)
    return user


def refresh_user_session(db: Session, refresh_token: str | None) -> AuthTokenResponse:
    """Validate httpOnly refresh token cookie, rotate JTI, and mint a fresh short-lived access token."""
    if not refresh_token:
        raise TaskForgeError("Session expired", status_code=401, code="session_expired")

    try:
        payload = decode_refresh_token(refresh_token)
        user_id = uuid.UUID(str(payload["sub"]))
    except (ValueError, KeyError, TypeError) as exc:
        raise TaskForgeError("Session expired", status_code=401, code="session_expired") from exc

    user = db.get(User, user_id)
    if user is None:
        raise TaskForgeError("Session expired", status_code=401, code="session_expired")
    if not user.is_active:
        raise TaskForgeError("Account is disabled", status_code=403, code="account_disabled")

    revoke_token_jti(payload.get("jti"), payload.get("exp"))

    settings = get_settings()
    token = create_access_token(subject=str(user.id), role=user.role)
    logger.info("user_session_refreshed", user_id=str(user.id))
    return AuthTokenResponse(
        access_token=token,
        expires_in_minutes=settings.access_token_expire_minutes,
        user=UserResponse.model_validate(user),
    )


def authenticate_user(db: Session, payload: LoginRequest) -> AuthTokenResponse:
    """Authenticate an existing active user with email and password."""
    email = payload.email.lower().strip()
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise TaskForgeError("Invalid email or password", status_code=401, code="invalid_credentials")
    if not user.is_active:
        raise TaskForgeError("Account is disabled", status_code=403, code="account_disabled")

    settings = get_settings()
    token = create_access_token(subject=str(user.id), role=user.role)
    logger.info("user_authenticated", user_id=str(user.id))
    return AuthTokenResponse(
        access_token=token,
        expires_in_minutes=settings.access_token_expire_minutes,
        user=UserResponse.model_validate(user),
    )


def bootstrap_admin_if_configured(db: Session) -> None:
    """Create initial admin user if database has no users and BOOTSTRAP_ADMIN_PASSWORD is set."""
    settings = get_settings()
    if not settings.bootstrap_admin_password:
        return
    user_count = db.scalar(select(func.count()).select_from(User)) or 0
    if user_count > 0:
        return

    admin = User(
        email=settings.bootstrap_admin_email.lower().strip(),
        full_name="Platform Administrator",
        hashed_password=hash_password(settings.bootstrap_admin_password),
        role=UserRole.ADMIN.value,
        is_active=True,
    )
    db.add(admin)
    db.commit()
    logger.info("bootstrap_admin_created", email=admin.email)


def list_users(db: Session) -> list[User]:
    return list(db.scalars(select(User).order_by(User.created_at.desc())))


def update_user_role(db: Session, user_id, payload: UpdateUserRoleRequest) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise NotFoundError("User not found")
    user.role = payload.role.value
    if payload.is_active is not None:
        user.is_active = payload.is_active
    db.commit()
    db.refresh(user)
    return user
