import threading

import httpx
from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger("taskforge.errors")


def report_unhandled_error(path: str, method: str, exc: Exception) -> None:
    """Emit structured error telemetry and forward a sanitized event if webhook is configured."""
    webhook = get_settings().error_reporting_webhook_url.strip()
    if not webhook.startswith("https://"):
        return

    def _send() -> None:
        try:
            httpx.post(
                webhook,
                json={"event": "unhandled_exception", "method": method, "path": path, "error_type": type(exc).__name__},
                timeout=3.0,
            )
        except Exception:
            pass

    threading.Thread(target=_send, daemon=True).start()


class TaskForgeError(Exception):
    """Base domain error with safe client-facing message."""

    def __init__(self, message: str, status_code: int = 400, code: str = "bad_request") -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


class NotFoundError(TaskForgeError):
    def __init__(self, message: str = "Resource not found") -> None:
        super().__init__(message, status_code=404, code="not_found")


class ConflictError(TaskForgeError):
    def __init__(self, message: str = "Resource conflict") -> None:
        super().__init__(message, status_code=409, code="conflict")


class ExternalServiceError(TaskForgeError):
    def __init__(self, message: str = "External service unavailable") -> None:
        super().__init__(message, status_code=502, code="external_service_error")


def register_exception_handlers(app: FastAPI) -> None:
    """Register global exception handlers that never expose internal paths or secrets."""

    @app.exception_handler(TaskForgeError)
    async def handle_domain_error(_request: Request, exc: TaskForgeError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.message, "code": exc.code},
        )

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
        sanitized_errors = [
            {
                "loc": err.get("loc", []),
                "msg": err.get("msg", "Invalid input"),
                "type": err.get("type", "value_error"),
            }
            for err in exc.errors()
        ]
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={"detail": sanitized_errors, "code": "validation_error"},
        )

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("unhandled_exception", path=request.url.path, exc_info=exc)
        report_unhandled_error(request.url.path, request.method, exc)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "Internal server error", "code": "internal_error"},
        )
