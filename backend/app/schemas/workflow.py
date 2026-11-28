from datetime import datetime
from typing import Literal
import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.implementation import FileEditSpec


class WorkflowStartRequest(BaseModel):
    repository_id: uuid.UUID
    task_id: uuid.UUID | None = None
    opportunity_id: uuid.UUID | None = None
    mode: Literal["auto", "llm", "static"] = "auto"
    provider: Literal["openai", "anthropic", "gemini"] | None = None
    model: str | None = Field(default=None, max_length=128)
    max_stage_retries: int = Field(default=1, ge=0, le=3)
    run_mutation_testing: bool = False
    auto_export: bool = True
    manual_edits: list[FileEditSpec] | None = None
    manual_test_edits: list[FileEditSpec] | None = None


class WorkflowStageState(BaseModel):
    name: str
    status: Literal["pending", "running", "completed", "failed", "skipped"]
    started_at: str | None = None
    completed_at: str | None = None
    retries: int = 0
    error: str | None = None


class WorkflowRunResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    repository_id: uuid.UUID
    task_id: uuid.UUID | None
    triggered_by_id: uuid.UUID
    status: str
    current_stage: str | None
    stages: list[dict]
    logs: list[dict]
    token_usage: dict
    error_message: str | None
    started_at: datetime | None
    completed_at: datetime | None
    created_at: datetime
