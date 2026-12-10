import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, JSONType, UUIDPrimaryKeyMixin, utcnow


class RepoAnalysis(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "repo_analyses"

    repository_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    commit_sha: Mapped[str] = mapped_column(String(64), nullable=False)
    languages: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    frameworks: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    dependencies: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    test_frameworks: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    detected_commands: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    module_graph: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    api_endpoints: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    test_inventory: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    file_tree: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    architecture_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class TaskOpportunity(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "task_opportunities"

    repository_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), nullable=False, index=True
    )
    analysis_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("repo_analyses.id", ondelete="CASCADE"), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    rationale: Mapped[str] = mapped_column(Text, nullable=False)
    target_files: Mapped[list] = mapped_column(JSONType, default=list, nullable=False)
    score: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    category: Mapped[str] = mapped_column(String(64), default="feature", nullable=False)
    constraints_json: Mapped[dict] = mapped_column(JSONType, default=dict, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="discovered", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)
