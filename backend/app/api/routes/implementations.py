import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.api.routes.repositories import _authorize_repo_access
from app.core.security import UserRole
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.implementation import ImplementTaskRequest, ReferenceImplementationResponse
from app.services.implementation.implementer import (
    ReferenceImplementationAgent,
    get_implementation_or_404,
    list_implementations_for_task,
)
from app.services.repo_service import get_repository_or_404
from app.services.tasks.task_service import get_task_or_404

router = APIRouter(tags=["implementations"])


@router.get("/tasks/{task_id}/implementations", response_model=list[ReferenceImplementationResponse])
def list_task_implementations(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ReferenceImplementationResponse]:
    task = get_task_or_404(db, task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)
    items = list_implementations_for_task(db, task_id)
    return [ReferenceImplementationResponse.model_validate(item) for item in items]


@router.post(
    "/tasks/{task_id}/implement",
    response_model=ReferenceImplementationResponse,
    status_code=status.HTTP_201_CREATED,
)
def run_reference_implementation(
    task_id: uuid.UUID,
    payload: ImplementTaskRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> ReferenceImplementationResponse:
    task = get_task_or_404(db, task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)
    impl = ReferenceImplementationAgent().implement_task(db, task=task, repository=repo, payload=payload)
    return ReferenceImplementationResponse.model_validate(impl)


@router.get("/implementations/{implementation_id}", response_model=ReferenceImplementationResponse)
def get_implementation(
    implementation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReferenceImplementationResponse:
    impl = get_implementation_or_404(db, implementation_id)
    task = get_task_or_404(db, impl.task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)
    return ReferenceImplementationResponse.model_validate(impl)
