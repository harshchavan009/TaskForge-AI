import uuid
from datetime import datetime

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
    harbor_nop_reward: float | None = None
    harbor_oracle_reward: float | None = None
    harbor_oracle_retry_reward: float | None = None
    is_flaky: bool | None = None
    environment_crash: bool = False
    harbor_job_dir: str | None = None
    nop_job_result: dict | None = None
    oracle_job_result: dict | None = None
    upstream_check: dict | None = None
    created_at: datetime
    completed_at: datetime | None


class ValidationLogResponse(BaseModel):
    validation_id: uuid.UUID
    content: str
