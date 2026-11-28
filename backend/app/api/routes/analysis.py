import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.api.routes.repositories import _authorize_repo_access
from app.core.security import UserRole
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.analysis import RepoAnalysisResponse, RepoFileContentResponse
from app.services.analysis.analyzer import RepoAnalysisService, get_latest_analysis
from app.services.repo_service import get_repository_or_404

router = APIRouter(prefix="/repositories/{repository_id}", tags=["analysis"])


@router.post("/analyze", response_model=RepoAnalysisResponse, status_code=status.HTTP_201_CREATED)
def run_repository_analysis(
    repository_id: uuid.UUID,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> RepoAnalysisResponse:
    repo = get_repository_or_404(db, repository_id)
    _authorize_repo_access(repo, current_user)
    analysis = RepoAnalysisService().analyze_repository(db, repo)
    return RepoAnalysisResponse.model_validate(analysis)


@router.get("/analysis", response_model=RepoAnalysisResponse)
def fetch_repository_analysis(
    repository_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RepoAnalysisResponse:
    repo = get_repository_or_404(db, repository_id)
    _authorize_repo_access(repo, current_user)
    analysis = get_latest_analysis(db, repository_id)
    return RepoAnalysisResponse.model_validate(analysis)


@router.get("/file", response_model=RepoFileContentResponse)
def read_repository_file(
    repository_id: uuid.UUID,
    path: str = Query(min_length=1, max_length=512),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RepoFileContentResponse:
    repo = get_repository_or_404(db, repository_id)
    _authorize_repo_access(repo, current_user)
    file_data = RepoAnalysisService().read_snapshot_file(repo, path)
    return RepoFileContentResponse(**file_data)
