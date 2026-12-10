import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.api.routes.repositories import _authorize_repo_access
from app.core.exceptions import NotFoundError
from app.core.security import UserRole
from app.db.models.task import BenchmarkRun
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.benchmark import (
    BenchmarkLeaderboardEntry,
    BenchmarkRunRequest,
    BenchmarkRunResponse,
)
from app.services.benchmark.runner import (
    BenchmarkService,
    build_leaderboard,
    list_benchmark_runs,
)
from app.services.quota_service import enforce_user_quota
from app.services.repo_service import get_repository_or_404
from app.services.tasks.task_service import get_task_or_404

router = APIRouter(prefix="/benchmarks", tags=["benchmarks"])


def _to_response(record: BenchmarkRun) -> BenchmarkRunResponse:
    model = BenchmarkRunResponse.model_validate(record)
    model.has_execution_log = bool(record.execution_log_key)
    return model


@router.get("", response_model=list[BenchmarkRunResponse])
def get_benchmark_runs(
    task_id: uuid.UUID | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[BenchmarkRunResponse]:
    owner_filter = None if current_user.role == UserRole.ADMIN.value else current_user.id
    runs = list_benchmark_runs(db, owner_id=owner_filter, task_id=task_id)
    return [_to_response(r) for r in runs]


@router.get("/leaderboard", response_model=list[BenchmarkLeaderboardEntry])
def get_benchmark_leaderboard(
    task_id: uuid.UUID | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[BenchmarkLeaderboardEntry]:
    owner_filter = None if current_user.role == UserRole.ADMIN.value else current_user.id
    runs = list_benchmark_runs(db, owner_id=owner_filter, task_id=task_id)
    return build_leaderboard(runs)


@router.post("/run", response_model=BenchmarkRunResponse, status_code=status.HTTP_201_CREATED)
def run_benchmark(
    payload: BenchmarkRunRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> BenchmarkRunResponse:
    task = get_task_or_404(db, payload.task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)
    enforce_user_quota(db, current_user)

    record = BenchmarkService().run_benchmark(db, run_by_id=current_user.id, payload=payload)
    return _to_response(record)


@router.get("/{benchmark_id}/log")
def get_benchmark_log(
    benchmark_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    record = db.get(BenchmarkRun, benchmark_id)
    if record is None:
        raise NotFoundError("Benchmark run not found")
    task = get_task_or_404(db, record.task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)
    return {"benchmark_id": str(record.id), "content": BenchmarkService().read_log(record)}
