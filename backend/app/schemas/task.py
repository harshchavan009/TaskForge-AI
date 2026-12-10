import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class OpportunityDiscoverRequest(BaseModel):
    mode: Literal["auto", "llm", "static"] = "auto"
    provider: Literal["openai", "anthropic", "gemini"] | None = None
    model: str | None = Field(default=None, max_length=128)
    max_opportunities: int = Field(default=5, ge=1, le=12)


class TaskOpportunityResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    repository_id: uuid.UUID
    analysis_id: uuid.UUID
    title: str
    rationale: str
    target_files: list[str]
    score: float
    category: str
    constraints_json: dict
    status: str
    created_at: datetime


class TaskConstraints(BaseModel):
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    max_files: int = Field(default=4, ge=1, le=15)
    require_regression_tests: bool = True
    preserve_public_api: bool = True
    custom_instructions: str = Field(default="", max_length=1000)


class TaskGenerateRequest(BaseModel):
    repository_id: uuid.UUID
    opportunity_id: uuid.UUID | None = None
    custom_title: str | None = Field(default=None, max_length=255)
    constraints: TaskConstraints = Field(default_factory=TaskConstraints)
    mode: Literal["auto", "llm", "static"] = "auto"
    provider: Literal["openai", "anthropic", "gemini"] | None = None
    model: str | None = Field(default=None, max_length=128)


class RequirementItem(BaseModel):
    id: str = Field(min_length=1, max_length=32)
    description: str = Field(min_length=5, max_length=1000)
    target_file: str | None = Field(default=None, max_length=255)


class AcceptanceCriterionItem(BaseModel):
    id: str = Field(min_length=1, max_length=32)
    criterion: str = Field(min_length=5, max_length=1000)
    verification_type: Literal["unit_test", "integration_test", "api_contract", "cli_behavior"] = "unit_test"


class TaskUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=5, max_length=255)
    problem_statement: str | None = Field(default=None, min_length=10, max_length=8000)
    requirements: list[RequirementItem] | None = None
    acceptance_criteria: list[AcceptanceCriterionItem] | None = None


class TaskReviewRequest(BaseModel):
    decision: Literal["approve", "reject"]
    review_notes: str = Field(default="", max_length=2000)


class TaskResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    repository_id: uuid.UUID
    opportunity_id: uuid.UUID | None
    created_by_id: uuid.UUID
    title: str
    problem_statement: str
    requirements: list[dict]
    acceptance_criteria: list[dict]
    starting_commit_sha: str
    status: str
    duplicate_check: dict
    review_notes: str | None
    task_set_id: uuid.UUID | None = None
    task_type: str = "feature"
    variation_key: str | None = None
    harbor_package_dir: str | None = None
    quality_gate_status: str = "pending"
    quality_gate_report: dict | None = None
    created_at: datetime
    updated_at: datetime
