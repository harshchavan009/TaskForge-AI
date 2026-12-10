import threading
import time

from fastapi import APIRouter, Depends, Query
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.logging import get_logger
from app.db.session import get_db
from app.schemas.common import HealthResponse
from app.services.baseline_service import check_git_runtime, check_harbor_runtime
from app.services.validation.sandbox import DockerSandboxRunner

router = APIRouter(tags=["health"])
logger = get_logger("taskforge.health")

_CACHE_TTL_SECONDS = 30.0
_CACHE_LOCK = threading.Lock()
_CACHED_RUNTIME: tuple[float, tuple[bool, str | None, str | None, bool, bool, str | None]] | None = None


def _probe_toolchain(refresh: bool) -> tuple[bool, str | None, str | None, bool, bool, str | None]:
    """Cache slow CLI toolchain checks (docker info, harbor --version, git --version) for 30s outside tests."""
    global _CACHED_RUNTIME
    settings = get_settings()
    now = time.monotonic()

    if settings.app_env != "test" and not refresh:
        with _CACHE_LOCK:
            if _CACHED_RUNTIME is not None and (now - _CACHED_RUNTIME[0]) < _CACHE_TTL_SECONDS:
                return _CACHED_RUNTIME[1]

    t0 = time.perf_counter()
    docker_ok, docker_reason = DockerSandboxRunner(settings).is_docker_available()
    harbor_version, harbor_compatible = check_harbor_runtime()
    git_ok, git_version = check_git_runtime()
    elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
    if elapsed_ms > 2000:
        logger.warning("slow_health_toolchain_probe", duration_ms=elapsed_ms)

    result = (docker_ok, docker_reason, harbor_version, harbor_compatible, git_ok, git_version)
    if settings.app_env != "test":
        with _CACHE_LOCK:
            _CACHED_RUNTIME = (time.monotonic(), result)
    return result


@router.get("/health", response_model=HealthResponse)
def health_check(
    refresh: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> HealthResponse:
    settings = get_settings()
    database_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        database_ok = False

    docker_ok, docker_reason, harbor_version, harbor_compatible, git_ok, git_version = _probe_toolchain(refresh=refresh)

    issues: list[str] = []
    if not database_ok:
        issues.append("Database connectivity failed")
    if not harbor_compatible:
        issues.append(f"Harbor 0.25.x required (found: {harbor_version or 'not installed'})")
    if not docker_ok:
        issues.append(docker_reason or "Docker daemon unavailable")
    if not git_ok:
        issues.append("Git CLI unavailable")

    return HealthResponse(
        status="ok" if database_ok else "degraded",
        app_name=settings.app_name,
        environment=settings.app_env,
        database_ok=database_ok,
        version="0.1.0",
        sandbox_available=docker_ok,
        sandbox_isolation="docker_non_root_net_none" if docker_ok else "docker_unavailable",
        snapshot_mode_verified=True,
        harbor_version=harbor_version,
        harbor_compatible=harbor_compatible,
        docker_status="available" if docker_ok else "unavailable",
        docker_reason=docker_reason,
        git_status="available" if git_ok else "unavailable",
        git_version=git_version,
        system_ready=len(issues) == 0,
        readiness_issues=issues,
    )
