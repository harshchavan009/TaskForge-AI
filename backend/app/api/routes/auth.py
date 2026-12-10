from urllib.parse import urlparse

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.exceptions import TaskForgeError
from app.core.security import (
    create_refresh_token,
    decode_access_token,
    decode_refresh_token,
    revoke_token_jti,
)
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.auth import AuthTokenResponse, LoginRequest, RegisterRequest, UserResponse
from app.services.auth_service import authenticate_user, refresh_user_session, register_user

router = APIRouter(prefix="/auth", tags=["auth"])

REFRESH_COOKIE_NAME = "tf_refresh"
REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60


def _set_refresh_cookie(response: Response, user_id: str, role: str) -> None:
    settings = get_settings()
    refresh_token = create_refresh_token(subject=user_id, role=role)
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        max_age=REFRESH_COOKIE_MAX_AGE,
        httponly=True,
        samesite="lax",
        secure=settings.app_env == "production",
        path="/api/v1/auth",
    )


def _enforce_csrf_origin(request: Request) -> None:
    """Block cross-origin cookie-authenticated CSRF state changes when Origin/Referer is present."""
    settings = get_settings()
    allowed = {origin.rstrip("/") for origin in settings.cors_origin_list}
    if request.url.scheme and request.url.netloc:
        allowed.add(f"{request.url.scheme}://{request.url.netloc}".rstrip("/"))
    # Include both http/https and common loopback ports for same-site proxy requests
    host_header = request.headers.get("host")
    if host_header:
        allowed.add(f"http://{host_header}".rstrip("/"))
        allowed.add(f"https://{host_header}".rstrip("/"))

    origin = request.headers.get("origin")
    referer = request.headers.get("referer")
    candidate = origin
    if not candidate and referer:
        parsed = urlparse(referer)
        if parsed.scheme and parsed.netloc:
            candidate = f"{parsed.scheme}://{parsed.netloc}"

    if candidate and candidate.rstrip("/") not in allowed:
        raise TaskForgeError(
            "Cross-origin cookie request rejected by CSRF guard",
            status_code=403,
            code="csrf_origin_blocked",
        )


def _clear_refresh_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        httponly=True,
        samesite="lax",
        secure=settings.app_env == "production",
        path="/api/v1/auth",
    )


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthTokenResponse:
    token_response = register_user(db, payload)
    _set_refresh_cookie(response, str(token_response.user.id), token_response.user.role.value)
    return token_response


@router.post("/login", response_model=AuthTokenResponse)
def login(
    payload: LoginRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthTokenResponse:
    token_response = authenticate_user(db, payload)
    _set_refresh_cookie(response, str(token_response.user.id), token_response.user.role.value)
    return token_response


@router.post("/refresh", response_model=AuthTokenResponse)
def refresh_session(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthTokenResponse:
    _enforce_csrf_origin(request)
    cookie_token = request.cookies.get(REFRESH_COOKIE_NAME)
    token_response = refresh_user_session(db, cookie_token)
    _set_refresh_cookie(response, str(token_response.user.id), token_response.user.role.value)
    return token_response


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(request: Request) -> Response:
    _enforce_csrf_origin(request)
    cookie_token = request.cookies.get(REFRESH_COOKIE_NAME)
    if cookie_token:
        try:
            payload = decode_refresh_token(cookie_token)
            revoke_token_jti(payload.get("jti"), payload.get("exp"))
        except ValueError:
            pass
    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        bearer = auth_header.split(" ", 1)[1].strip()
        try:
            access_payload = decode_access_token(bearer)
            revoke_token_jti(access_payload.get("jti"), access_payload.get("exp"))
        except ValueError:
            pass

    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    _clear_refresh_cookie(response)
    return response


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)) -> UserResponse:
    return UserResponse.model_validate(current_user)
