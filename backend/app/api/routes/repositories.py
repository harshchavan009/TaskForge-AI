import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.core.security import UserRole
from app.db.models.repository import Repository
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.repository import RepositoryIngestRequest, RepositoryResponse
from app.services.repo_service import (
    RepoIngestionService,
    get_repository_or_404,
    list_repositories,
)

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


@router.get("/{repository_id}", response_model=RepositoryResponse)
def get_repository(
    repository_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RepositoryResponse:
    repo = get_repository_or_404(db, repository_id)
    _authorize_repo_access(repo, current_user)
    return RepositoryResponse.model_validate(repo)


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
