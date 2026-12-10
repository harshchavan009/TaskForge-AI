import time
import uuid
from collections import defaultdict, deque

from fastapi import Request, Response
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger("taskforge.http")


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Attach strict HTTP security headers to every response."""

    async def dispatch(self, request: Request, call_next) -> Response:
        response = await call_next(request)
        settings = get_settings()

        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; "
            "script-src 'self'; "
            "style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data: blob:; "
            "font-src 'self'; "
            "media-src 'self'; "
            "connect-src 'self'; "
            "frame-ancestors 'none'; "
            "base-uri 'self'; "
            "form-action 'self'"
        )
        if settings.app_env == "production":
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response


class RequestContextMiddleware(BaseHTTPMiddleware):
    """Attach request ID and emit structured access logs."""

    async def dispatch(self, request: Request, call_next) -> Response:
        request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        start = time.perf_counter()
        response = await call_next(request)
        elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
        response.headers["X-Request-ID"] = request_id
        logger.info(
            "http_request",
            request_id=request_id,
            method=request.method,
            path=request.url.path,
            status_code=response.status_code,
            duration_ms=elapsed_ms,
        )
        return response


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Sliding-window in-memory rate limiter per client IP and route tier."""

    def __init__(self, app) -> None:
        super().__init__(app)
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def reset(self) -> None:
        self._buckets.clear()

    async def dispatch(self, request: Request, call_next) -> Response:
        settings = get_settings()
        if request.method == "OPTIONS" or request.url.path in {"/api/v1/health", "/health"}:
            return await call_next(request)

        client_ip = request.client.host if request.client else "unknown"
        path = request.url.path
        is_auth = path.startswith("/api/v1/auth")
        is_expensive = (
            request.method == "POST"
            and any(
                path.startswith(prefix)
                for prefix in (
                    "/api/v1/task-sets",
                    "/api/v1/tasks/generate",
                    "/api/v1/workflows/run",
                    "/api/v1/benchmarks/run",
                    "/api/v1/repositories",
                    "/api/v1/validations",
                    "/api/v1/analysis",
                )
            )
            and not path.endswith("/evidence-status")
        )
        if is_auth:
            tier = "auth"
            limit = settings.auth_rate_limit_per_minute
        elif is_expensive:
            tier = "expensive"
            limit = settings.expensive_rate_limit_per_minute
        else:
            tier = "api"
            limit = settings.rate_limit_requests_per_minute

        now = time.monotonic()
        window_start = now - 60.0
        key = f"{tier}:{client_ip}"
        bucket = self._buckets[key]

        while bucket and bucket[0] < window_start:
            bucket.popleft()

        if len(bucket) >= limit:
            return JSONResponse(
                status_code=429,
                content={
                    "detail": "Rate limit exceeded. Retry after 60 seconds.",
                    "code": "rate_limit_exceeded",
                },
            )

        bucket.append(now)
        return await call_next(request)
