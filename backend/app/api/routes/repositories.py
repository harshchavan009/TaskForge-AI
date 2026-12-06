import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.config import get_settings
from app.core.security import UserRole
from app.db.models.repository import Repository
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.repository import (
    BaselineVerificationRunResponse,
    BaselineVerifyRequest,
    RepositoryIngestRequest,
    RepositoryRefsResponse,
    RepositoryResponse,
    StarterRepoConfigResponse,
)
from app.services.baseline_service import (
    BaselineVerificationService,
    list_baseline_runs,
    list_repository_refs,
)
from app.services.repo_service import (
    RepoIngestionService,
    get_repository_or_404,
    list_repositories,
)
from app.services.showcase_service import load_verified_evidence_for_user
from app.services.starter_repos import ensure_starter_repo_configs_seeded, require_eligible_repository

router = APIRouter(prefix="/repositories", tags=["repositories"])


def _authorize_repo_access(repo: Repository, current_user: User) -> None:
    if current_user.role == UserRole.ADMIN.value:
        return
    if repo.owner_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied for this repository")


@router.get("", response_model=list[RepositoryResponse])
def get_repositories(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[RepositoryResponse]:
    owner_filter = None if current_user.role == UserRole.ADMIN.value else current_user.id
    repos = list_repositories(db, owner_id=owner_filter)
    if not repos and get_settings().auto_hydrate_verified_evidence:
        try:
            load_verified_evidence_for_user(db, owner_id=current_user.id, allow_network_clone=False)
            repos = list_repositories(db, owner_id=owner_filter)
        except Exception:
            pass
    return [RepositoryResponse.model_validate(r) for r in repos]


@router.post("", response_model=RepositoryResponse, status_code=status.HTTP_201_CREATED)
def ingest_repository(
    payload: RepositoryIngestRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> RepositoryResponse:
    service = RepoIngestionService()
    repo = service.ingest_repository(db, owner_id=current_user.id, payload=payload)
    return RepositoryResponse.model_validate(repo)


@router.get("/starter-repos", response_model=list[StarterRepoConfigResponse])
def get_starter_repos(
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[StarterRepoConfigResponse]:
    rows = ensure_starter_repo_configs_seeded(db)
    return [StarterRepoConfigResponse.model_validate(row) for row in rows]


@router.get("/{repository_id}", response_model=RepositoryResponse)
def get_repository(
    repository_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RepositoryResponse:
    repo = get_repository_or_404(db, repository_id)
    _authorize_repo_access(repo, current_user)
    return RepositoryResponse.model_validate(repo)


@router.get("/{repository_id}/refs", response_model=RepositoryRefsResponse)
def get_repository_refs(
    repository_id: uuid.UUID,
    limit: int = 20,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RepositoryRefsResponse:
    repo = get_repository_or_404(db, repository_id)
    _authorize_repo_access(repo, current_user)
    require_eligible_repository(repo)
    return RepositoryRefsResponse(**list_repository_refs(repo, limit=min(max(limit, 1), 100)))


@router.post("/{repository_id}/baseline-verify", response_model=BaselineVerificationRunResponse)
def verify_repository_baseline(
    repository_id: uuid.UUID,
    payload: BaselineVerifyRequest | None = None,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> BaselineVerificationRunResponse:
    repo = get_repository_or_404(db, repository_id)
    _authorize_repo_access(repo, current_user)
    run = BaselineVerificationService().verify_baseline(
        db, repo, commit_sha=payload.commit_sha if payload else None
    )
    return BaselineVerificationRunResponse.model_validate(run)


@router.get("/{repository_id}/baseline-runs", response_model=list[BaselineVerificationRunResponse])
def get_repository_baseline_runs(
    repository_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[BaselineVerificationRunResponse]:
    repo = get_repository_or_404(db, repository_id)
    _authorize_repo_access(repo, current_user)
    return [BaselineVerificationRunResponse.model_validate(r) for r in list_baseline_runs(db, repository_id)]


@router.delete("/{repository_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_repository(
    repository_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> None:
    repo = get_repository_or_404(db, repository_id)
    _authorize_repo_access(repo, current_user)
    db.delete(repo)
    db.commit()
