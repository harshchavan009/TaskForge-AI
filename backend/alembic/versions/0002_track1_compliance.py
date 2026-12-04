"""Track 1 starter allowlist, baseline verification, task sets, Harbor validation, and manual fixes.

Revision ID: 0002_track1_compliance
Revises: 0001_initial_schema
Create Date: 2026-12-04 09:58:00.000000
"""

from datetime import datetime, timezone
from typing import Sequence, Union
import uuid

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0002_track1_compliance"
down_revision: Union[str, Sequence[str], None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _json_type() -> sa.JSON:
    return sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def upgrade() -> None:
    op.create_table(
        "starter_repo_configs",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column("key", sa.String(length=64), nullable=False),
        sa.Column("owner_name", sa.String(length=128), nullable=False),
        sa.Column("repo_name", sa.String(length=128), nullable=False),
        sa.Column("github_url", sa.String(length=512), nullable=False),
        sa.Column("language", sa.String(length=64), nullable=False),
        sa.Column("test_runner", sa.String(length=64), nullable=False),
        sa.Column("setup_command", sa.Text(), nullable=False),
        sa.Column("test_command", sa.Text(), nullable=False),
        sa.Column("docker_base_image", sa.String(length=255), nullable=False),
        sa.Column("default_license", sa.String(length=64), nullable=False),
        sa.Column("package_name", sa.String(length=128), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_starter_repo_configs_key", "starter_repo_configs", ["key"], unique=True)
    op.create_index("ix_starter_repo_configs_github_url", "starter_repo_configs", ["github_url"], unique=True)

    now = datetime.now(timezone.utc)
    starter_table = sa.table(
        "starter_repo_configs",
        sa.column("id", sa.Uuid(as_uuid=True)),
        sa.column("key", sa.String),
        sa.column("owner_name", sa.String),
        sa.column("repo_name", sa.String),
        sa.column("github_url", sa.String),
        sa.column("language", sa.String),
        sa.column("test_runner", sa.String),
        sa.column("setup_command", sa.Text),
        sa.column("test_command", sa.Text),
        sa.column("docker_base_image", sa.String),
        sa.column("default_license", sa.String),
        sa.column("package_name", sa.String),
        sa.column("is_active", sa.Boolean),
        sa.column("created_at", sa.DateTime(timezone=True)),
    )
    op.bulk_insert(
        starter_table,
        [
            {
                "id": uuid.UUID("00000000-0000-0000-0000-000000000101"),
                "key": "click",
                "owner_name": "pallets",
                "repo_name": "click",
                "github_url": "https://github.com/pallets/click",
                "language": "Python",
                "test_runner": "pytest",
                "setup_command": "pip install -e .",
                "test_command": "pytest",
                "docker_base_image": "python:3.12-slim",
                "default_license": "BSD-3-Clause",
                "package_name": "click",
                "is_active": True,
                "created_at": now,
            },
            {
                "id": uuid.UUID("00000000-0000-0000-0000-000000000102"),
                "key": "zod",
                "owner_name": "colinhacks",
                "repo_name": "zod",
                "github_url": "https://github.com/colinhacks/zod",
                "language": "TypeScript",
                "test_runner": "vitest",
                "setup_command": "pnpm install && pnpm build",
                "test_command": "vitest",
                "docker_base_image": "node:20-slim",
                "default_license": "MIT",
                "package_name": "zod",
                "is_active": True,
                "created_at": now,
            },
            {
                "id": uuid.UUID("00000000-0000-0000-0000-000000000103"),
                "key": "jsoncpp",
                "owner_name": "open-source-parsers",
                "repo_name": "jsoncpp",
                "github_url": "https://github.com/open-source-parsers/jsoncpp",
                "language": "C++",
                "test_runner": "ctest",
                "setup_command": "cmake -B build && cmake --build build",
                "test_command": "ctest --test-dir build --output-on-failure",
                "docker_base_image": "gcc:13-bookworm",
                "default_license": "MIT",
                "package_name": "jsoncpp",
                "is_active": True,
                "created_at": now,
            },
        ],
    )

    op.create_table(
        "baseline_verification_runs",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column(
            "repository_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("repositories.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("commit_sha", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("docker_image", sa.String(length=255), nullable=False),
        sa.Column("setup_command", sa.Text(), nullable=False),
        sa.Column("test_command", sa.Text(), nullable=False),
        sa.Column("passed_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("failed_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("skipped_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("duration_seconds", sa.Float(), nullable=False, server_default="0"),
        sa.Column("build_log", sa.Text(), nullable=False, server_default=""),
        sa.Column("test_log", sa.Text(), nullable=False, server_default=""),
        sa.Column("blocked_reason", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_baseline_verification_runs_repository_id", "baseline_verification_runs", ["repository_id"])
    op.create_index("ix_baseline_verification_runs_commit_sha", "baseline_verification_runs", ["commit_sha"])
    op.create_index("ix_baseline_verification_runs_status", "baseline_verification_runs", ["status"])

    op.create_table(
        "task_sets",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column(
            "repository_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("repositories.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "created_by_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("base_commit_sha", sa.String(length=64), nullable=False),
        sa.Column("target_count", sa.Integer(), nullable=False, server_default="5"),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("variation_matrix", _json_type(), nullable=False),
        sa.Column("run_config", _json_type(), nullable=False),
        sa.Column("run_config_hash", sa.String(length=64), nullable=False, server_default=""),
        sa.Column("upstream_check_summary", _json_type(), nullable=False),
        sa.Column("automation_rate", sa.Float(), nullable=True),
        sa.Column("out_dir", sa.String(length=512), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_task_sets_repository_id", "task_sets", ["repository_id"])
    op.create_index("ix_task_sets_base_commit_sha", "task_sets", ["base_commit_sha"])
    op.create_index("ix_task_sets_status", "task_sets", ["status"])

    op.create_table(
        "manual_fixes",
        sa.Column("id", sa.Uuid(as_uuid=True), primary_key=True),
        sa.Column(
            "task_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("tasks.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "task_set_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("task_sets.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "recorded_by_id",
            sa.Uuid(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("stage", sa.String(length=64), nullable=False),
        sa.Column("fix_type", sa.String(length=64), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_manual_fixes_task_id", "manual_fixes", ["task_id"])
    op.create_index("ix_manual_fixes_task_set_id", "manual_fixes", ["task_set_id"])

    with op.batch_alter_table("repositories") as batch_op:
        batch_op.add_column(
            sa.Column("eligibility_status", sa.String(length=32), nullable=False, server_default="eligible")
        )
        batch_op.add_column(sa.Column("starter_key", sa.String(length=64), nullable=True))
        batch_op.add_column(sa.Column("baseline_commit_sha", sa.String(length=64), nullable=True))
        batch_op.add_column(sa.Column("baseline_verified", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch_op.add_column(sa.Column("baseline_verified_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_repositories_eligibility_status", "repositories", ["eligibility_status"])

    # Mark pre-existing repositories outside the 3 official starter repos as ineligible without deleting them.
    op.execute(
        sa.text(
            """
            UPDATE repositories
            SET eligibility_status = CASE
                WHEN (LOWER(owner_name) = 'pallets' AND LOWER(repo_name) = 'click') THEN 'eligible'
                WHEN (LOWER(owner_name) = 'colinhacks' AND LOWER(repo_name) = 'zod') THEN 'eligible'
                WHEN (LOWER(owner_name) = 'open-source-parsers' AND LOWER(repo_name) = 'jsoncpp') THEN 'eligible'
                ELSE 'ineligible'
            END,
            starter_key = CASE
                WHEN (LOWER(owner_name) = 'pallets' AND LOWER(repo_name) = 'click') THEN 'click'
                WHEN (LOWER(owner_name) = 'colinhacks' AND LOWER(repo_name) = 'zod') THEN 'zod'
                WHEN (LOWER(owner_name) = 'open-source-parsers' AND LOWER(repo_name) = 'jsoncpp') THEN 'jsoncpp'
                ELSE NULL
            END
            """
        )
    )

    with op.batch_alter_table("tasks") as batch_op:
        batch_op.add_column(sa.Column("task_set_id", sa.Uuid(as_uuid=True), nullable=True))
        batch_op.create_foreign_key(
            "fk_tasks_task_set_id",
            "task_sets",
            ["task_set_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.add_column(sa.Column("task_type", sa.String(length=32), nullable=False, server_default="feature"))
        batch_op.add_column(sa.Column("variation_key", sa.String(length=128), nullable=True))
        batch_op.add_column(sa.Column("harbor_package_dir", sa.String(length=512), nullable=True))
        batch_op.add_column(
            sa.Column("quality_gate_status", sa.String(length=32), nullable=False, server_default="pending")
        )
        batch_op.add_column(sa.Column("quality_gate_report", _json_type(), nullable=True))
    op.create_index("ix_tasks_task_set_id", "tasks", ["task_set_id"])

    with op.batch_alter_table("validation_runs") as batch_op:
        batch_op.add_column(sa.Column("harbor_nop_reward", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("harbor_oracle_reward", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("harbor_oracle_retry_reward", sa.Float(), nullable=True))
        batch_op.add_column(sa.Column("is_flaky", sa.Boolean(), nullable=True))
        batch_op.add_column(sa.Column("environment_crash", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch_op.add_column(sa.Column("harbor_job_dir", sa.String(length=512), nullable=True))
        batch_op.add_column(sa.Column("nop_job_result", _json_type(), nullable=True))
        batch_op.add_column(sa.Column("oracle_job_result", _json_type(), nullable=True))
        batch_op.add_column(sa.Column("upstream_check", _json_type(), nullable=True))

    with op.batch_alter_table("llm_usage_logs") as batch_op:
        batch_op.add_column(sa.Column("task_set_id", sa.Uuid(as_uuid=True), nullable=True))
        batch_op.add_column(sa.Column("task_id", sa.Uuid(as_uuid=True), nullable=True))
        batch_op.create_foreign_key(
            "fk_llm_usage_logs_task_set_id",
            "task_sets",
            ["task_set_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.create_foreign_key(
            "fk_llm_usage_logs_task_id",
            "tasks",
            ["task_id"],
            ["id"],
            ondelete="SET NULL",
        )
        batch_op.add_column(sa.Column("stage", sa.String(length=64), nullable=True))
    op.create_index("ix_llm_usage_logs_task_set_id", "llm_usage_logs", ["task_set_id"])
    op.create_index("ix_llm_usage_logs_task_id", "llm_usage_logs", ["task_id"])


def downgrade() -> None:
    op.drop_index("ix_llm_usage_logs_task_id", table_name="llm_usage_logs")
    op.drop_index("ix_llm_usage_logs_task_set_id", table_name="llm_usage_logs")
    with op.batch_alter_table("llm_usage_logs") as batch_op:
        batch_op.drop_constraint("fk_llm_usage_logs_task_id", type_="foreignkey")
        batch_op.drop_constraint("fk_llm_usage_logs_task_set_id", type_="foreignkey")
        batch_op.drop_column("stage")
        batch_op.drop_column("task_id")
        batch_op.drop_column("task_set_id")

    with op.batch_alter_table("validation_runs") as batch_op:
        batch_op.drop_column("upstream_check")
        batch_op.drop_column("oracle_job_result")
        batch_op.drop_column("nop_job_result")
        batch_op.drop_column("harbor_job_dir")
        batch_op.drop_column("environment_crash")
        batch_op.drop_column("is_flaky")
        batch_op.drop_column("harbor_oracle_retry_reward")
        batch_op.drop_column("harbor_oracle_reward")
        batch_op.drop_column("harbor_nop_reward")

    op.drop_index("ix_tasks_task_set_id", table_name="tasks")
    with op.batch_alter_table("tasks") as batch_op:
        batch_op.drop_constraint("fk_tasks_task_set_id", type_="foreignkey")
        batch_op.drop_column("quality_gate_report")
        batch_op.drop_column("quality_gate_status")
        batch_op.drop_column("harbor_package_dir")
        batch_op.drop_column("variation_key")
        batch_op.drop_column("task_type")
        batch_op.drop_column("task_set_id")

    op.drop_index("ix_repositories_eligibility_status", table_name="repositories")
    with op.batch_alter_table("repositories") as batch_op:
        batch_op.drop_column("baseline_verified_at")
        batch_op.drop_column("baseline_verified")
        batch_op.drop_column("baseline_commit_sha")
        batch_op.drop_column("starter_key")
        batch_op.drop_column("eligibility_status")

    op.drop_index("ix_manual_fixes_task_set_id", table_name="manual_fixes")
    op.drop_index("ix_manual_fixes_task_id", table_name="manual_fixes")
    op.drop_table("manual_fixes")

    op.drop_index("ix_task_sets_status", table_name="task_sets")
    op.drop_index("ix_task_sets_base_commit_sha", table_name="task_sets")
    op.drop_index("ix_task_sets_repository_id", table_name="task_sets")
    op.drop_table("task_sets")

    op.drop_index("ix_baseline_verification_runs_status", table_name="baseline_verification_runs")
    op.drop_index("ix_baseline_verification_runs_commit_sha", table_name="baseline_verification_runs")
    op.drop_index("ix_baseline_verification_runs_repository_id", table_name="baseline_verification_runs")
    op.drop_table("baseline_verification_runs")

    op.drop_index("ix_starter_repo_configs_github_url", table_name="starter_repo_configs")
    op.drop_index("ix_starter_repo_configs_key", table_name="starter_repo_configs")
    op.drop_table("starter_repo_configs")
