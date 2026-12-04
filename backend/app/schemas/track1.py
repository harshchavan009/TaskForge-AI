from datetime import datetime
import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.task import TaskResponse


class TaskSetCreateRequest(BaseModel):
    repository_id: uuid.UUID
    count: int = Field(default=5, ge=1, le=10)
    require_baseline_verified: bool = False
    run_config: dict = Field(default_factory=dict)


class TaskSetResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    repository_id: uuid.UUID
    created_by_id: uuid.UUID
    base_commit_sha: str
    target_count: int
    status: str
    variation_matrix: list[dict]
    run_config: dict
    run_config_hash: str
    upstream_check_summary: dict
    automation_rate: float | None = None
    out_dir: str | None = None
    created_at: datetime
    updated_at: datetime


class TaskSetWithTasksResponse(BaseModel):
    task_set: TaskSetResponse
    tasks: list[TaskResponse]


class ManualFixCreateRequest(BaseModel):
    task_id: uuid.UUID | None = None
    stage: str = Field(min_length=2, max_length=64)
    fix_type: str = Field(default="manual_patch", min_length=2, max_length=64)
    description: str = Field(min_length=5, max_length=4000)


class ManualFixResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    task_id: uuid.UUID | None
    task_set_id: uuid.UUID | None
    stage: str
    fix_type: str
    description: str
    created_at: datetime


class TaskSetDeclarationsResponse(BaseModel):
    task_set_id: str
    run_config_hash: str
    automation_rate: float
    task_count: int
    manual_fix_count: int
    model_usage: list[dict]
    manual_fixes: list[dict]
