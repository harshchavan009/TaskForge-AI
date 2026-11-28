from datetime import datetime
from typing import Literal
import uuid

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.implementation import FileEditSpec


class BenchmarkRunRequest(BaseModel):
    task_id: uuid.UUID
    agent_name: str = Field(min_length=2, max_length=128)
    provider: Literal["openai", "anthropic", "gemini"] | None = None
    model_name: str = Field(min_length=2, max_length=128)
    manual_candidate_edits: list[FileEditSpec] | None = None
    test_command_override: str | None = Field(default=None, max_length=255)


class BenchmarkRunResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    task_id: uuid.UUID
    run_by_id: uuid.UUID
    agent_name: str
    model_name: str
    passed: bool
    duration_seconds: float | None
    exit_code: int | None
    failure_category: str | None
    has_execution_log: bool = False
    metrics: dict
    created_at: datetime


class BenchmarkLeaderboardEntry(BaseModel):
    agent_name: str
    model_name: str
    total_runs: int
    passed_runs: int
    pass_rate_percent: float
    avg_duration_seconds: float | None
    failure_categories: dict[str, int]
