import uuid

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.api.routes.repositories import _authorize_repo_access
from app.core.exceptions import TaskForgeError
from app.core.security import UserRole
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.validation import (
    ValidationLogResponse,
    ValidationRunResponse,
    ValidationTriggerRequest,
)
from app.services.implementation.implementer import (
    get_implementation_or_404,
    list_implementations_for_task,
)
from app.services.repo_service import get_repository_or_404
from app.services.tasks.task_service import get_task_or_404
from app.services.validation.engine import (
    ValidationEngine,
    get_validation_or_404,
    list_validations_for_task,
)
from app.services.validation.harbor_runner import HarborValidationRunner
from app.services.validation.mutation import MutationTestingService

router = APIRouter(tags=["validations"])


def _to_response(run) -> ValidationRunResponse:
    model = ValidationRunResponse.model_validate(run)
    model.has_raw_log = bool(run.raw_log_key)
    return model


@router.get("/tasks/{task_id}/validations", response_model=list[ValidationRunResponse])
def list_task_validations(
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ValidationRunResponse]:
    task = get_task_or_404(db, task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)
    return [_to_response(v) for v in list_validations_for_task(db, task_id)]


@router.post(
    "/tasks/{task_id}/validate",
    response_model=ValidationRunResponse,
    status_code=status.HTTP_201_CREATED,
)
def trigger_task_validation(
    task_id: uuid.UUID,
    payload: ValidationTriggerRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> ValidationRunResponse:
    task = get_task_or_404(db, task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)

    if payload.implementation_id:
        impl = get_implementation_or_404(db, payload.implementation_id)
        if impl.task_id != task.id:
            raise TaskForgeError("Implementation does not belong to this task", status_code=400)
    else:
        impls = list_implementations_for_task(db, task.id)
        if not impls:
            raise TaskForgeError(
                "Generate or apply a reference implementation before running validation",
                status_code=409,
            )
        impl = impls[0]

    run = ValidationEngine().run_validation(
        db=db,
        task=task,
        repository=repo,
        implementation=impl,
        test_command_override=payload.test_command_override,
    )
    return _to_response(run)


@router.post(
    "/tasks/{task_id}/validate-harbor",
    response_model=ValidationRunResponse,
    status_code=status.HTTP_201_CREATED,
)
def trigger_harbor_validation(
    task_id: uuid.UUID,
    payload: ValidationTriggerRequest | None = None,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> ValidationRunResponse:
    task = get_task_or_404(db, task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)

    impls = list_implementations_for_task(db, task.id)
    if payload and payload.implementation_id:
        impl = get_implementation_or_404(db, payload.implementation_id)
        if impl.task_id != task.id:
            raise TaskForgeError("Implementation does not belong to this task", status_code=400)
    else:
        if not impls:
            raise TaskForgeError(
                "Generate or apply a reference implementation before running Harbor validation",
                status_code=409,
            )
        impl = impls[0]

    run = HarborValidationRunner().validate_task_with_harbor(
        db=db,
        task=task,
        repository=repo,
        implementation=impl,
    )
    return _to_response(run)


@router.get("/validations/{validation_id}", response_model=ValidationRunResponse)
def get_validation(
    validation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ValidationRunResponse:
    run = get_validation_or_404(db, validation_id)
    task = get_task_or_404(db, run.task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)
    return _to_response(run)


@router.get("/validations/{validation_id}/log", response_model=ValidationLogResponse)
def get_validation_log(
    validation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ValidationLogResponse:
    run = get_validation_or_404(db, validation_id)
    task = get_task_or_404(db, run.task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)
    content = ValidationEngine().read_raw_log(run)
    return ValidationLogResponse(validation_id=run.id, content=content)


@router.post("/validations/{validation_id}/mutate", response_model=ValidationRunResponse)
def run_mutation_testing_for_validation(
    validation_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> ValidationRunResponse:
    run = get_validation_or_404(db, validation_id)
    task = get_task_or_404(db, run.task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)
    if not run.implementation_id:
        raise TaskForgeError("Validation run has no linked implementation", status_code=409)
    impl = get_implementation_or_404(db, run.implementation_id)
    updated = MutationTestingService().run_mutation_testing(db, run, repo, impl)
    return _to_response(updated)
