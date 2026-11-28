from datetime import datetime
import uuid

from pydantic import BaseModel, ConfigDict, Field


class ValidationTriggerRequest(BaseModel):
    implementation_id: uuid.UUID | None = None
    test_command_override: str | None = Field(default=None, max_length=255)


class ValidationRunResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    task_id: uuid.UUID
    implementation_id: uuid.UUID | None
    overall_state: str
    baseline_results: dict
    feature_results: dict
    regression_results: dict
    mutation_results: dict | None
    duration_seconds: float | None
    exit_code: int | None
    has_raw_log: bool = False
    error_summary: str | None
    created_at: datetime
    completed_at: datetime | None


class ValidationLogResponse(BaseModel):
    validation_id: uuid.UUID
    content: str
