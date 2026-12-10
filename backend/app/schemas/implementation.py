import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class FileEditSpec(BaseModel):
    file_path: str = Field(min_length=1, max_length=255)
    content: str = Field(max_length=250000)


class ImplementTaskRequest(BaseModel):
    provider: Literal["openai", "anthropic", "gemini"] | None = None
    model: str | None = Field(default=None, max_length=128)
    generate_tests: bool = True
    manual_edits: list[FileEditSpec] | None = None
    manual_test_edits: list[FileEditSpec] | None = None
    manual_summary: str | None = Field(default=None, max_length=4000)
    repair_feedback: str | None = Field(default=None, max_length=8000)


class ReviewWarning(BaseModel):
    severity: Literal["info", "warning", "error"]
    code: str
    file_path: str | None = None
    message: str


class ReferenceImplementationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    task_id: uuid.UUID
    workflow_run_id: uuid.UUID | None
    patch_diff: str
    changed_files: list[str]
    test_patch_diff: str
    test_files: list[str]
    implementation_summary: str
    review_warnings: list[dict]
    created_at: datetime
