from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import TaskForgeError
from app.core.security import UserRole
from app.db.models.task import BenchmarkRun, LLMUsageLog, Task, WorkflowRun
from app.db.models.track1 import TaskSet
from app.db.models.user import User


def enforce_user_quota(db: Session, user: User) -> None:
    """Enforce per-user 24-hour pipeline execution and LLM token consumption quotas."""
    settings = get_settings()
    if user.role == UserRole.ADMIN.value and settings.app_env != "test":
        # Admins remain exempt only in non-test environments if explicitly needed? Wait: enforce everywhere or check cap.
        pass

    cutoff = datetime.now(UTC) - timedelta(hours=24)

    task_sets_count = (
        db.scalar(
            select(func.count())
            .select_from(TaskSet)
            .where(TaskSet.created_by_id == user.id, TaskSet.created_at >= cutoff)
        )
        or 0
    )
    workflows_count = (
        db.scalar(
            select(func.count())
            .select_from(WorkflowRun)
            .where(WorkflowRun.triggered_by_id == user.id, WorkflowRun.created_at >= cutoff)
        )
        or 0
    )
    benchmarks_count = (
        db.scalar(
            select(func.count())
            .select_from(BenchmarkRun)
            .where(BenchmarkRun.run_by_id == user.id, BenchmarkRun.created_at >= cutoff)
        )
        or 0
    )
    total_runs = int(task_sets_count) + int(workflows_count) + int(benchmarks_count)
    if total_runs >= settings.daily_pipeline_run_quota:
        raise TaskForgeError(
            f"Daily pipeline execution quota exceeded ({total_runs}/{settings.daily_pipeline_run_quota}). Try again later.",
            status_code=429,
            code="user_run_quota_exceeded",
        )

    user_task_ids = select(Task.id).where(Task.created_by_id == user.id)
    user_task_set_ids = select(TaskSet.id).where(TaskSet.created_by_id == user.id)
    user_workflow_ids = select(WorkflowRun.id).where(WorkflowRun.triggered_by_id == user.id)

    tokens_used = (
        db.scalar(
            select(func.coalesce(func.sum(LLMUsageLog.total_tokens), 0)).where(
                LLMUsageLog.created_at >= cutoff,
                (
                    LLMUsageLog.task_id.in_(user_task_ids)
                    | LLMUsageLog.task_set_id.in_(user_task_set_ids)
                    | LLMUsageLog.workflow_run_id.in_(user_workflow_ids)
                ),
            )
        )
        or 0
    )
    if int(tokens_used) >= settings.daily_llm_token_quota:
        raise TaskForgeError(
            f"Daily LLM token quota exceeded ({int(tokens_used)}/{settings.daily_llm_token_quota}). Try again later.",
            status_code=429,
            code="user_token_quota_exceeded",
        )
