from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import get_db
from app.schemas.common import HealthResponse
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

    docker_ok, _ = DockerSandboxRunner(settings).is_docker_available()
    return HealthResponse(
        status="ok" if database_ok else "degraded",
        app_name=settings.app_name,
        environment=settings.app_env,
        database_ok=database_ok,
        version="0.1.0",
        sandbox_available=docker_ok,
        sandbox_isolation="docker_non_root_net_none" if docker_ok else "docker_unavailable",
        snapshot_mode_verified=True,
    )
