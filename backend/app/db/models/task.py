import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, JSONType, TimestampMixin, UUIDPrimaryKeyMixin, utcnow


class TaskStatus(StrEnum):
    DRAFT = "draft"
    APPROVED = "approved"
    REJECTED = "rejected"
    IMPLEMENTING = "implementing"
    VALIDATING = "validating"
    VALIDATED = "validated"
    FAILED = "failed"
    EXPORTED = "exported"


class ValidationState(StrEnum):
    PENDING = "PENDING"
    RUNNING = "RUNNING"
    PASSED = "PASSED"
    FAILED = "FAILED"
    BLOCKED = "BLOCKED"
    INCOMPLETE = "INCOMPLETE"
    ENVIRONMENT_CRASH = "ENVIRONMENT_CRASH"


class Task(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "tasks"

    repository_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    opportunity_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("task_opportunities.id", ondelete="SET NULL"), nullable=True
    )
    created_by_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    problem_statement: Mapped[str] = mapped_column(Text, nullable=False)
    requirements: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    acceptance_criteria: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    starting_commit_sha: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default=TaskStatus.DRAFT.value, nullable=False, index=True)
    duplicate_check: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    review_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    task_set_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("task_sets.id", ondelete="SET NULL"), nullable=True, index=True
    )
    task_type: Mapped[str] = mapped_column(String(32), default="feature", nullable=False)
    variation_key: Mapped[str | None] = mapped_column(String(128), nullable=True)
    harbor_package_dir: Mapped[str | None] = mapped_column(String(512), nullable=True)
    quality_gate_status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False)
    quality_gate_report: Mapped[dict | None] = mapped_column(JSONType, nullable=True)


class WorkflowRun(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "workflow_runs"

    repository_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    task_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True, index=True
    )
    triggered_by_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="queued", nullable=False, index=True)
    current_stage: Mapped[str | None] = mapped_column(String(64), nullable=True)
    stages: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    logs: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    token_usage: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ReferenceImplementation(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "reference_implementations"

    task_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    workflow_run_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("workflow_runs.id", ondelete="SET NULL"), nullable=True
    )
    patch_diff: Mapped[str] = mapped_column(Text, default="", nullable=False)
    changed_files: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    test_patch_diff: Mapped[str] = mapped_column(Text, default="", nullable=False)
    test_files: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    implementation_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    review_warnings: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ValidationRun(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "validation_runs"

    task_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    implementation_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("reference_implementations.id", ondelete="SET NULL"), nullable=True
    )
    overall_state: Mapped[str] = mapped_column(
        String(32), default=ValidationState.PENDING.value, nullable=False, index=True
    )
    baseline_results: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    feature_results: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    regression_results: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    mutation_results: Mapped[dict | None] = mapped_column(JSONType, nullable=True)
    duration_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
    exit_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    raw_log_key: Mapped[str | None] = mapped_column(String(255), nullable=True)
    error_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    harbor_nop_reward: Mapped[float | None] = mapped_column(Float, nullable=True)
    harbor_oracle_reward: Mapped[float | None] = mapped_column(Float, nullable=True)
    harbor_oracle_retry_reward: Mapped[float | None] = mapped_column(Float, nullable=True)
    is_flaky: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    environment_crash: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    harbor_job_dir: Mapped[str | None] = mapped_column(String(512), nullable=True)
    nop_job_result: Mapped[dict | None] = mapped_column(JSONType, nullable=True)
    oracle_job_result: Mapped[dict | None] = mapped_column(JSONType, nullable=True)
    upstream_check: Mapped[dict | None] = mapped_column(JSONType, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class TaskExport(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "task_exports"

    task_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    validation_run_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("validation_runs.id", ondelete="CASCADE"), nullable=False
    )
    exported_by_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    adapter_name: Mapped[str] = mapped_column(String(128), nullable=False)
    adapter_version: Mapped[str] = mapped_column(String(64), nullable=False)
    package_valid: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    missing_fields: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    archive_key: Mapped[str | None] = mapped_column(String(255), nullable=True)
    checksum_sha256: Mapped[str | None] = mapped_column(String(64), nullable=True)
    manifest: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class BenchmarkRun(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "benchmark_runs"

    task_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    run_by_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    agent_name: Mapped[str] = mapped_column(String(128), nullable=False)
    model_name: Mapped[str] = mapped_column(String(128), nullable=False)
    passed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    duration_seconds: Mapped[float | None] = mapped_column(Float, nullable=True)
    exit_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    failure_category: Mapped[str | None] = mapped_column(String(128), nullable=True)
    execution_log_key: Mapped[str | None] = mapped_column(String(255), nullable=True)
    metrics: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class LLMUsageLog(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "llm_usage_logs"

    workflow_run_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("workflow_runs.id", ondelete="SET NULL"), nullable=True, index=True
    )
    task_set_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("task_sets.id", ondelete="SET NULL"), nullable=True, index=True
    )
    task_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("tasks.id", ondelete="SET NULL"), nullable=True, index=True
    )
    stage: Mapped[str | None] = mapped_column(String(64), nullable=True)
    provider: Mapped[str] = mapped_column(String(64), nullable=False)
    model: Mapped[str] = mapped_column(String(128), nullable=False)
    prompt_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    completion_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    latency_ms: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    success: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    error_code: Mapped[str | None] = mapped_column(String(128), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
