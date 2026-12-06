from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.core.security import UserRole
from app.db.models.repository import Repository, RepositoryStatus
from app.db.models.task import Task, TaskStatus, ValidationRun, WorkflowRun
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.common import DashboardSummaryResponse
from app.services.showcase_service import load_verified_evidence_for_user

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("/summary", response_model=DashboardSummaryResponse)
def get_dashboard_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardSummaryResponse:
    is_admin = current_user.role == UserRole.ADMIN.value

    repo_filter = [] if is_admin else [Repository.owner_id == current_user.id]
    task_filter = [] if is_admin else [Task.created_by_id == current_user.id]
    workflow_filter = [] if is_admin else [WorkflowRun.triggered_by_id == current_user.id]

    connected_repositories = db.scalar(select(func.count()).select_from(Repository).where(*repo_filter)) or 0
    if connected_repositories == 0 and get_settings().auto_hydrate_verified_evidence:
        try:
            load_verified_evidence_for_user(db, owner_id=current_user.id, allow_network_clone=False)
            connected_repositories = db.scalar(select(func.count()).select_from(Repository).where(*repo_filter)) or 0
        except Exception:
            pass
    ready_repositories = (
        db.scalar(
            select(func.count())
            .select_from(Repository)
            .where(*repo_filter, Repository.status == RepositoryStatus.READY.value)
        )
        or 0
    )
    failed_repositories = (
        db.scalar(
            select(func.count())
            .select_from(Repository)
            .where(*repo_filter, Repository.status == RepositoryStatus.FAILED.value)
        )
        or 0
    )

    generated_tasks = db.scalar(select(func.count()).select_from(Task).where(*task_filter)) or 0
    validated_tasks = (
        db.scalar(
            select(func.count())
            .select_from(Task)
            .where(*task_filter, Task.status.in_([TaskStatus.VALIDATED.value, TaskStatus.EXPORTED.value]))
        )
        or 0
    )
    failed_tasks = (
        db.scalar(
            select(func.count())
            .select_from(Task)
            .where(*task_filter, Task.status == TaskStatus.FAILED.value)
        )
        or 0
    )
    running_workflows = (
        db.scalar(
            select(func.count())
            .select_from(WorkflowRun)
            .where(*workflow_filter, WorkflowRun.status.in_(["queued", "running"]))
        )
        or 0
    )

    recent_repos = list(
        db.scalars(
            select(Repository)
            .where(*repo_filter)
            .order_by(Repository.created_at.desc())
            .limit(5)
        )
    )
    recent_wfs = list(
        db.scalars(
            select(WorkflowRun)
            .where(*workflow_filter)
            .order_by(WorkflowRun.created_at.desc())
            .limit(5)
        )
    )
    recent_vals = list(
        db.scalars(
            select(ValidationRun)
            .join(Task, ValidationRun.task_id == Task.id)
            .where(*task_filter)
            .order_by(ValidationRun.created_at.desc())
            .limit(10)
        )
    )

    return DashboardSummaryResponse(
        connected_repositories=connected_repositories,
        ready_repositories=ready_repositories,
        failed_repositories=failed_repositories,
        generated_tasks=generated_tasks,
        validated_tasks=validated_tasks,
        failed_tasks=failed_tasks,
        running_workflows=running_workflows,
        recent_repositories=[
            {
                "id": str(r.id),
                "owner_name": r.owner_name,
                "repo_name": r.repo_name,
                "status": r.status,
                "resolved_commit_sha": r.resolved_commit_sha,
                "created_at": r.created_at.isoformat(),
            }
            for r in recent_repos
        ],
        recent_workflows=[
            {
                "id": str(w.id),
                "repository_id": str(w.repository_id),
                "status": w.status,
                "current_stage": w.current_stage,
                "created_at": w.created_at.isoformat(),
            }
            for w in recent_wfs
        ],
        validation_history=[
            {
                "id": str(v.id),
                "task_id": str(v.task_id),
                "overall_state": v.overall_state,
                "duration_seconds": v.duration_seconds,
                "created_at": v.created_at.isoformat(),
            }
            for v in recent_vals
        ],
    )
