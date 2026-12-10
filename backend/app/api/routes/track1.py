import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.api.routes.repositories import _authorize_repo_access
from app.core.config import get_settings
from app.core.exceptions import TaskForgeError
from app.core.security import UserRole
from app.db.models.repository import Repository
from app.db.models.task import ReferenceImplementation, Task
from app.db.models.track1 import TaskSet
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.task import TaskResponse
from app.schemas.track1 import (
    ManualFixCreateRequest,
    ManualFixResponse,
    TaskSetCreateRequest,
    TaskSetDeclarationsResponse,
    TaskSetResponse,
    TaskSetWithTasksResponse,
)
from app.services.evidence_service import (
    build_declarations_report,
    export_task_set_evidence_bundle,
    get_task_set_or_404,
    record_manual_fix,
)
from app.services.export.harbor_builder import render_instruction_md
from app.services.quota_service import enforce_user_quota
from app.services.repo_service import get_repository_or_404, safe_resolve_under
from app.services.showcase_service import load_verified_evidence_for_user, resolve_verified_evidence_dir
from app.services.starter_repos import get_starter_spec_by_owner_repo
from app.services.tasks.task_service import get_task_or_404
from app.services.tasks.variation_matrix import UpstreamExistenceChecker, VariationMatrixPlanner
from app.services.validation.quality_gates import QualityGateService

router = APIRouter(tags=["track1"])


@router.post("/task-sets", response_model=TaskSetWithTasksResponse, status_code=status.HTTP_201_CREATED)
def create_task_set(
    payload: TaskSetCreateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> TaskSetWithTasksResponse:
    repo = get_repository_or_404(db, payload.repository_id)
    _authorize_repo_access(repo, current_user)
    enforce_user_quota(db, current_user)
    task_set, tasks = VariationMatrixPlanner().generate_task_set(
        db,
        repository=repo,
        created_by_id=current_user.id,
        count=payload.count,
        run_config=payload.run_config,
        require_baseline_verified=payload.require_baseline_verified,
    )
    return TaskSetWithTasksResponse(
        task_set=TaskSetResponse.model_validate(task_set),
        tasks=[TaskResponse.model_validate(t) for t in tasks],
    )


@router.get("/task-sets", response_model=list[TaskSetResponse])
def list_task_sets(
    repository_id: uuid.UUID | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TaskSetResponse]:
    stmt = select(TaskSet).join(Repository, TaskSet.repository_id == Repository.id)
    if current_user.role != UserRole.ADMIN.value:
        stmt = stmt.where(Repository.owner_id == current_user.id)
    if repository_id is not None:
        stmt = stmt.where(TaskSet.repository_id == repository_id)
    stmt = stmt.order_by(TaskSet.created_at.desc())
    return [TaskSetResponse.model_validate(ts) for ts in db.scalars(stmt)]


@router.get("/task-sets/{task_set_id}", response_model=TaskSetWithTasksResponse)
def get_task_set(
    task_set_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskSetWithTasksResponse:
    ts = get_task_set_or_404(db, task_set_id)
    repo = get_repository_or_404(db, ts.repository_id)
    _authorize_repo_access(repo, current_user)
    tasks = list(db.scalars(select(Task).where(Task.task_set_id == ts.id).order_by(Task.created_at.asc())))
    return TaskSetWithTasksResponse(
        task_set=TaskSetResponse.model_validate(ts),
        tasks=[TaskResponse.model_validate(t) for t in tasks],
    )


@router.post(
    "/task-sets/{task_set_id}/manual-fixes",
    response_model=ManualFixResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_manual_fix(
    task_set_id: uuid.UUID,
    payload: ManualFixCreateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> ManualFixResponse:
    ts = get_task_set_or_404(db, task_set_id)
    repo = get_repository_or_404(db, ts.repository_id)
    _authorize_repo_access(repo, current_user)
    if payload.task_id is not None:
        task = get_task_or_404(db, payload.task_id)
        if task.task_set_id != ts.id:
            raise TaskForgeError("Task does not belong to this task set", status_code=400)
    fix = record_manual_fix(
        db,
        task_set_id=ts.id,
        task_id=payload.task_id,
        recorded_by_id=current_user.id,
        stage=payload.stage,
        fix_type=payload.fix_type,
        description=payload.description,
    )
    return ManualFixResponse.model_validate(fix)


@router.get("/task-sets/{task_set_id}/declarations", response_model=TaskSetDeclarationsResponse)
def get_task_set_declarations(
    task_set_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskSetDeclarationsResponse:
    ts = get_task_set_or_404(db, task_set_id)
    repo = get_repository_or_404(db, ts.repository_id)
    _authorize_repo_access(repo, current_user)
    return TaskSetDeclarationsResponse(**build_declarations_report(db, ts.id))


@router.post("/task-sets/{task_set_id}/export-evidence")
def export_task_set_bundle(
    task_set_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> dict:
    ts = get_task_set_or_404(db, task_set_id)
    repo = get_repository_or_404(db, ts.repository_id)
    _authorize_repo_access(repo, current_user)
    out_dir = safe_resolve_under(get_settings().exports_dir, f"task_sets/{ts.id}")
    return export_task_set_evidence_bundle(db, task_set_id=ts.id, out_dir=out_dir)


@router.post("/tasks/{task_id}/quality-gates")
def evaluate_task_quality_gates(
    task_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> dict:
    task = get_task_or_404(db, task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)
    spec = get_starter_spec_by_owner_repo(repo.owner_name, repo.repo_name)
    instruction_text = render_instruction_md(task, repo, spec) if spec else f"# {task.title}\n{task.problem_statement}"

    siblings = list(db.scalars(select(Task).where(Task.repository_id == repo.id, Task.id != task.id)))
    impl = db.scalar(
        select(ReferenceImplementation)
        .where(ReferenceImplementation.task_id == task.id)
        .order_by(ReferenceImplementation.created_at.desc())
    )
    report = QualityGateService().evaluate_task(
        task=task,
        siblings=siblings,
        instruction_text=instruction_text,
        implementation=impl,
    )
    payload = report.to_dict()
    task.quality_gate_status = "passed" if report.passed else "failed"
    task.quality_gate_report = payload
    db.commit()
    db.refresh(task)
    return {"task_id": str(task.id), "quality_gate_status": task.quality_gate_status, **payload}


@router.post("/tasks/{task_id}/upstream-check")
def check_task_upstream(
    task_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> dict:
    task = get_task_or_404(db, task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)
    keywords = [w for w in task.title.split() if len(w) >= 5][:5]
    if task.variation_key:
        keywords.append(task.variation_key.split(":")[0])
    res = UpstreamExistenceChecker().check_task_against_upstream(
        repository=repo,
        candidate_keywords=keywords,
    )
    return {"task_id": str(task.id), **res.to_dict()}


@router.get("/track1/evidence-status")
def get_verified_evidence_status(
    _current_user: User = Depends(get_current_user),
) -> dict:
    bundle_dir = resolve_verified_evidence_dir()
    return {
        "available": bundle_dir is not None,
        "bundle_name": "click_release" if bundle_dir is not None else None,
    }


@router.post("/track1/load-verified-evidence")
def load_verified_evidence_endpoint(
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> dict:
    return load_verified_evidence_for_user(db, owner_id=current_user.id)
