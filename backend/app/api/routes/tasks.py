import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.api.routes.repositories import _authorize_repo_access
from app.core.security import UserRole
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.task import (
    OpportunityDiscoverRequest,
    TaskGenerateRequest,
    TaskOpportunityResponse,
    TaskResponse,
    TaskReviewRequest,
    TaskUpdateRequest,
)
from app.services.quota_service import enforce_user_quota
from app.services.repo_service import get_repository_or_404
from app.services.tasks.duplicate_detector import run_duplicate_and_variation_check
from app.services.tasks.opportunity_service import discover_opportunities, list_opportunities
from app.services.tasks.task_service import (
    generate_task,
    get_task_or_404,
    list_tasks,
    review_task,
    update_task,
)

router = APIRouter(tags=["tasks"])


@router.get("/repositories/{repository_id}/opportunities", response_model=list[TaskOpportunityResponse])
def get_repository_opportunities(
    repository_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TaskOpportunityResponse]:
    repo = get_repository_or_404(db, repository_id)
    _authorize_repo_access(repo, current_user)
    return [TaskOpportunityResponse.model_validate(o) for o in list_opportunities(db, repository_id)]


@router.post(
    "/repositories/{repository_id}/opportunities/discover",
    response_model=list[TaskOpportunityResponse],
    status_code=status.HTTP_201_CREATED,
)
def discover_repository_opportunities(
    repository_id: uuid.UUID,
    payload: OpportunityDiscoverRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> list[TaskOpportunityResponse]:
    repo = get_repository_or_404(db, repository_id)
    _authorize_repo_access(repo, current_user)
    created = discover_opportunities(db, repo, payload)
    return [TaskOpportunityResponse.model_validate(o) for o in created]


@router.get("/tasks", response_model=list[TaskResponse])
def get_tasks(
    repository_id: uuid.UUID | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TaskResponse]:
    owner_filter = None if current_user.role == UserRole.ADMIN.value else current_user.id
    tasks = list_tasks(db, owner_id=owner_filter, repository_id=repository_id, status_filter=status_filter)
    return [TaskResponse.model_validate(t) for t in tasks]


@router.post("/tasks/generate", response_model=TaskResponse, status_code=status.HTTP_201_CREATED)
def create_generated_task(
    payload: TaskGenerateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> TaskResponse:
    repo = get_repository_or_404(db, payload.repository_id)
    _authorize_repo_access(repo, current_user)
    enforce_user_quota(db, current_user)
    task = generate_task(db, repo, created_by_id=current_user.id, payload=payload)
    return TaskResponse.model_validate(task)


@router.get("/tasks/{task_id}", response_model=TaskResponse)
def get_task(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TaskResponse:
    task = get_task_or_404(db, task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)
    return TaskResponse.model_validate(task)


@router.patch("/tasks/{task_id}", response_model=TaskResponse)
def patch_task(
    task_id: uuid.UUID,
    payload: TaskUpdateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> TaskResponse:
    task = get_task_or_404(db, task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)
    updated = update_task(db, task, payload)
    return TaskResponse.model_validate(updated)


@router.post("/tasks/{task_id}/review", response_model=TaskResponse)
def submit_task_review(
    task_id: uuid.UUID,
    payload: TaskReviewRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> TaskResponse:
    task = get_task_or_404(db, task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)
    reviewed = review_task(db, task, payload)
    return TaskResponse.model_validate(reviewed)


@router.post("/tasks/{task_id}/duplicate-check", response_model=TaskResponse)
def refresh_duplicate_check(
    task_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> TaskResponse:
    task = get_task_or_404(db, task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)
    if current_user.role not in {UserRole.ADMIN.value, UserRole.ENGINEER.value}:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
    task.duplicate_check = run_duplicate_and_variation_check(
        db=db,
        repository_id=task.repository_id,
        title=task.title,
        problem_statement=task.problem_statement,
        requirements=task.requirements,
        exclude_task_id=task.id,
    )
    db.commit()
    db.refresh(task)
    return TaskResponse.model_validate(task)
