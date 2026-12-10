import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, JSONType, TimestampMixin, UUIDPrimaryKeyMixin


class RepositoryStatus(StrEnum):
    PENDING = "pending"
    CLONING = "cloning"
    READY = "ready"
    FAILED = "failed"


class EligibilityStatus(StrEnum):
    ELIGIBLE = "eligible"
    INELIGIBLE = "ineligible"


class Repository(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "repositories"

    owner_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    github_url: Mapped[str] = mapped_column(String(512), nullable=False)
    owner_name: Mapped[str] = mapped_column(String(128), nullable=False)
    repo_name: Mapped[str] = mapped_column(String(128), nullable=False)
    requested_ref: Mapped[str | None] = mapped_column(String(255), nullable=True)
    resolved_commit_sha: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    default_branch: Mapped[str | None] = mapped_column(String(255), nullable=True)
    snapshot_key: Mapped[str | None] = mapped_column(String(255), nullable=True)
    status: Mapped[str] = mapped_column(String(32), default=RepositoryStatus.PENDING.value, nullable=False, index=True)
    eligibility_status: Mapped[str] = mapped_column(
        String(32), default=EligibilityStatus.ELIGIBLE.value, nullable=False, index=True
    )
    starter_key: Mapped[str | None] = mapped_column(String(64), nullable=True)
    baseline_commit_sha: Mapped[str | None] = mapped_column(String(64), nullable=True)
    baseline_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    baseline_verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    size_bytes: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    file_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    languages: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    detected_metadata: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
