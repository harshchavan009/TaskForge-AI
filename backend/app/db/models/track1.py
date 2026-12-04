from datetime import datetime
import uuid

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, JSONType, TimestampMixin, UUIDPrimaryKeyMixin, utcnow


class StarterRepoConfig(UUIDPrimaryKeyMixin, Base):
    """Allowlisted official starter repository configuration for Track 1."""

    __tablename__ = "starter_repo_configs"

    key: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    owner_name: Mapped[str] = mapped_column(String(128), nullable=False)
    repo_name: Mapped[str] = mapped_column(String(128), nullable=False)
    github_url: Mapped[str] = mapped_column(String(512), unique=True, nullable=False)
    language: Mapped[str] = mapped_column(String(64), nullable=False)
    test_runner: Mapped[str] = mapped_column(String(64), nullable=False)
    setup_command: Mapped[str] = mapped_column(Text, nullable=False)
    test_command: Mapped[str] = mapped_column(Text, nullable=False)
    docker_base_image: Mapped[str] = mapped_column(String(255), nullable=False)
    default_license: Mapped[str] = mapped_column(String(64), nullable=False)
    package_name: Mapped[str] = mapped_column(String(128), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class BaselineVerificationRun(UUIDPrimaryKeyMixin, Base):
    """Stores Docker build + baseline test verification evidence at a pinned commit."""

    __tablename__ = "baseline_verification_runs"

    repository_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    commit_sha: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(32), default="pending", nullable=False, index=True)
    docker_image: Mapped[str] = mapped_column(String(255), nullable=False)
    setup_command: Mapped[str] = mapped_column(Text, nullable=False)
    test_command: Mapped[str] = mapped_column(Text, nullable=False)
    passed_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    failed_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    skipped_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    duration_seconds: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    build_log: Mapped[str] = mapped_column(Text, default="", nullable=False)
    test_log: Mapped[str] = mapped_column(Text, default="", nullable=False)
    blocked_reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class TaskSet(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Represents a coordinated 5-task batch produced from one starter repository commit."""

    __tablename__ = "task_sets"

    repository_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_by_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    base_commit_sha: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    target_count: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="planned", nullable=False, index=True)
    variation_matrix: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    run_config: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    run_config_hash: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    upstream_check_summary: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    automation_rate: Mapped[float | None] = mapped_column(Float, nullable=True)
    out_dir: Mapped[str | None] = mapped_column(String(512), nullable=True)


class ManualFix(UUIDPrimaryKeyMixin, Base):
    """Tracks any manual intervention made during generation or validation."""

    __tablename__ = "manual_fixes"

    task_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("tasks.id", ondelete="CASCADE"), nullable=True, index=True
    )
    task_set_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("task_sets.id", ondelete="CASCADE"), nullable=True, index=True
    )
    recorded_by_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    stage: Mapped[str] = mapped_column(String(64), nullable=False)
    fix_type: Mapped[str] = mapped_column(String(64), default="manual_patch", nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
