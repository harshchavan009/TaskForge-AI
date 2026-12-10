import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class ExportFilePreview(BaseModel):
    path: str
    size_bytes: int
    content_preview: str


class ExportPreviewResponse(BaseModel):
    task_id: uuid.UUID
    validation_run_id: uuid.UUID | None
    adapter_name: str
    adapter_version: str
    schema_status: str
    package_valid: bool
    missing_fields: list[str]
    manifest: dict
    files: list[ExportFilePreview]


class ExportCreateRequest(BaseModel):
    validation_run_id: uuid.UUID | None = None


class TaskExportResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    task_id: uuid.UUID
    validation_run_id: uuid.UUID
    exported_by_id: uuid.UUID
    adapter_name: str
    adapter_version: str
    package_valid: bool
    missing_fields: list[str]
    checksum_sha256: str | None
    manifest: dict
    created_at: datetime
