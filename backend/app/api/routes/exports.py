import uuid

from fastapi import APIRouter, Depends, Query, status
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_roles
from app.api.routes.repositories import _authorize_repo_access
from app.core.security import UserRole
from app.db.models.user import User
from app.db.session import get_db
from app.schemas.export import (
    ExportCreateRequest,
    ExportFilePreview,
    ExportPreviewResponse,
    TaskExportResponse,
)
from app.services.export.packager import (
    TaskExportService,
    get_export_or_404,
    list_exports,
)
from app.services.repo_service import get_repository_or_404
from app.services.tasks.task_service import get_task_or_404

router = APIRouter(tags=["exports"])


@router.get("/tasks/{task_id}/export-preview", response_model=ExportPreviewResponse)
def preview_task_export(
    task_id: uuid.UUID,
    validation_run_id: uuid.UUID | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExportPreviewResponse:
    task = get_task_or_404(db, task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)

    adapted, val_run = TaskExportService().build_preview(
        db=db,
        task=task,
        repository=repo,
        validation_run_id=validation_run_id,
    )
    files_preview = [
        ExportFilePreview(
            path=path,
            size_bytes=len(content.encode("utf-8")),
            content_preview=content[:12000],
        )
        for path, content in adapted.files.items()
    ]
    return ExportPreviewResponse(
        task_id=task.id,
        validation_run_id=val_run.id if val_run else None,
        adapter_name=adapted.adapter_name,
        adapter_version=adapted.adapter_version,
        schema_status=adapted.schema_status,
        package_valid=adapted.package_valid,
        missing_fields=adapted.missing_fields,
        manifest=adapted.manifest,
        files=files_preview,
    )


@router.post(
    "/tasks/{task_id}/export",
    response_model=TaskExportResponse,
    status_code=status.HTTP_201_CREATED,
)
def export_task_package(
    task_id: uuid.UUID,
    payload: ExportCreateRequest,
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> TaskExportResponse:
    task = get_task_or_404(db, task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)

    record = TaskExportService().create_export(
        db=db,
        task=task,
        repository=repo,
        exported_by_id=current_user.id,
        validation_run_id=payload.validation_run_id,
    )
    return TaskExportResponse.model_validate(record)


@router.get("/exports", response_model=list[TaskExportResponse])
def get_export_history(
    task_id: uuid.UUID | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[TaskExportResponse]:
    owner_filter = None if current_user.role == UserRole.ADMIN.value else current_user.id
    records = list_exports(db, owner_id=owner_filter, task_id=task_id)
    return [TaskExportResponse.model_validate(r) for r in records]


@router.get("/exports/{export_id}/download")
def download_export_zip(
    export_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileResponse:
    record = get_export_or_404(db, export_id)
    task = get_task_or_404(db, record.task_id)
    repo = get_repository_or_404(db, task.repository_id)
    _authorize_repo_access(repo, current_user)

    archive_path = TaskExportService().get_archive_path(record)
    headers = {}
    if record.checksum_sha256:
        headers["X-Checksum-SHA256"] = record.checksum_sha256
    return FileResponse(
        path=str(archive_path),
        media_type="application/zip",
        filename=f"taskforge-export-{str(record.id)[:8]}.zip",
        headers=headers,
    )
