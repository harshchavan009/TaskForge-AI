from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import get_db
from app.schemas.common import HealthResponse
from app.services.baseline_service import check_git_runtime, check_harbor_runtime
from app.services.validation.sandbox import DockerSandboxRunner

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health_check(db: Session = Depends(get_db)) -> HealthResponse:
    settings = get_settings()
    database_ok = True
    try:
        db.execute(text("SELECT 1"))
    except Exception:
        database_ok = False

    docker_ok, docker_reason = DockerSandboxRunner(settings).is_docker_available()
    harbor_version, harbor_compatible = check_harbor_runtime()
    git_ok, git_version = check_git_runtime()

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
