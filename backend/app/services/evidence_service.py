from datetime import UTC, datetime
import json
from pathlib import Path
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import NotFoundError
from app.db.models.analysis import RepoAnalysis
from app.db.models.repository import Repository
from app.db.models.task import (
    LLMUsageLog,
    ReferenceImplementation,
    Task,
    ValidationRun,
)
from app.db.models.track1 import BaselineVerificationRun, ManualFix, TaskSet
from app.services.export.harbor_builder import HarborPackageBuilder, _slugify_task_title
from app.services.starter_repos import get_starter_spec_by_owner_repo


def get_task_set_or_404(db: Session, task_set_id: uuid.UUID) -> TaskSet:
    ts = db.get(TaskSet, task_set_id)
    if ts is None:
        raise NotFoundError("Task set not found")
    return ts


def record_manual_fix(
    db: Session,
    *,
    stage: str,
    description: str,
    fix_type: str = "manual_patch",
    task_id: uuid.UUID | None = None,
    task_set_id: uuid.UUID | None = None,
    recorded_by_id: uuid.UUID | None = None,
) -> ManualFix:
    fix = ManualFix(
        task_id=task_id,
        task_set_id=task_set_id,
        recorded_by_id=recorded_by_id,
        stage=stage,
        fix_type=fix_type,
        description=description,
    )
    db.add(fix)
    db.commit()
    db.refresh(fix)
    if task_set_id is not None:
        compute_automation_rate(db, task_set_id)
    return fix


def compute_automation_rate(db: Session, task_set_id: uuid.UUID) -> float:
    ts = get_task_set_or_404(db, task_set_id)
    tasks = list(db.scalars(select(Task).where(Task.task_set_id == task_set_id)))
    total = len(tasks)
    if total == 0:
        rate = 0.0
    else:
        fixes = list(db.scalars(select(ManualFix).where(ManualFix.task_set_id == task_set_id)))
        touched_task_ids = {f.task_id for f in fixes if f.task_id is not None}
        # Set-level manual fix without task_id penalizes 1 slot conservatively
        set_level_penalties = sum(1 for f in fixes if f.task_id is None)
        manual_count = min(total, len(touched_task_ids) + set_level_penalties)
        rate = round(max(0.0, (total - manual_count) / total), 4)
    ts.automation_rate = rate
    db.commit()
    db.refresh(ts)
    return rate


def build_declarations_report(db: Session, task_set_id: uuid.UUID) -> dict:
    ts = get_task_set_or_404(db, task_set_id)
    tasks = list(db.scalars(select(Task).where(Task.task_set_id == task_set_id)))
    task_ids = [t.id for t in tasks]

    usage_rows = list(db.scalars(select(LLMUsageLog).where(LLMUsageLog.task_set_id == task_set_id)))
    if task_ids:
        existing_ids = {u.id for u in usage_rows}
        extra = db.scalars(select(LLMUsageLog).where(LLMUsageLog.task_id.in_(task_ids)))
        for row in extra:
            if row.id not in existing_ids:
                usage_rows.append(row)

    fixes = list(
        db.scalars(
            select(ManualFix)
            .where(ManualFix.task_set_id == task_set_id)
            .order_by(ManualFix.created_at.asc())
        )
    )
    rate = compute_automation_rate(db, task_set_id)

    models_summary: dict[str, dict] = {}
    calls_detail: list[dict] = []
    for row in usage_rows:
        purpose = row.stage or "general"
        k = f"{row.provider}:{row.model}:{purpose}"
        entry = models_summary.setdefault(
            k,
            {
                "provider": row.provider,
                "model": row.model,
                "purpose": purpose,
                "calls": 0,
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "total_tokens": 0,
            },
        )
        entry["calls"] += 1
        entry["prompt_tokens"] += row.prompt_tokens
        entry["completion_tokens"] += row.completion_tokens
        entry["total_tokens"] += row.total_tokens
        calls_detail.append(
            {
                "id": str(row.id),
                "task_id": str(row.task_id) if row.task_id else None,
                "provider": row.provider,
                "model": row.model,
                "purpose": purpose,
                "prompt_tokens": row.prompt_tokens,
                "completion_tokens": row.completion_tokens,
                "total_tokens": row.total_tokens,
                "latency_ms": row.latency_ms,
                "success": row.success,
                "error_code": row.error_code,
                "created_at": row.created_at.isoformat(),
            }
        )

    return {
        "task_set_id": str(ts.id),
        "run_config_hash": ts.run_config_hash,
        "automation_rate": rate,
        "task_count": len(tasks),
        "manual_fix_count": len(fixes),
        "model_usage": list(models_summary.values()),
        "model_usage_calls": calls_detail,
        "manual_fixes": [
            {
                "id": str(f.id),
                "task_id": str(f.task_id) if f.task_id else None,
                "stage": f.stage,
                "fix_type": f.fix_type,
                "description": f.description,
                "created_at": f.created_at.isoformat(),
            }
            for f in fixes
        ],
    }


def export_task_set_evidence_bundle(
    db: Session,
    *,
    task_set_id: uuid.UUID,
    out_dir: Path,
) -> dict:
    """Materialize out/<task>/ Harbor folders, per-task evidence/, manifest.json, and TECHNICAL_EXPLANATION.md."""
    ts = get_task_set_or_404(db, task_set_id)
    repo = db.get(Repository, ts.repository_id)
    if repo is None:
        raise NotFoundError("Repository not found")
    spec = get_starter_spec_by_owner_repo(repo.owner_name, repo.repo_name)
    analysis = db.scalar(
        select(RepoAnalysis)
        .where(RepoAnalysis.repository_id == repo.id)
        .order_by(RepoAnalysis.created_at.desc())
    )
    baseline_run = db.scalar(
        select(BaselineVerificationRun)
        .where(BaselineVerificationRun.repository_id == repo.id, BaselineVerificationRun.commit_sha == ts.base_commit_sha)
        .order_by(BaselineVerificationRun.created_at.desc())
    )
    tasks = list(db.scalars(select(Task).where(Task.task_set_id == ts.id).order_by(Task.created_at.asc())))

    out_dir.mkdir(parents=True, exist_ok=True)
    builder = HarborPackageBuilder()
    task_entries: list[dict] = []

    for task in tasks:
        slug = _slugify_task_title(task.title, str(task.id))
        task_root = out_dir / slug
        ev_dir = task_root / "evidence"
        ev_dir.mkdir(parents=True, exist_ok=True)

        impl = db.scalar(
            select(ReferenceImplementation)
            .where(ReferenceImplementation.task_id == task.id)
            .order_by(ReferenceImplementation.created_at.desc())
        )
        val_run = db.scalar(
            select(ValidationRun)
            .where(ValidationRun.task_id == task.id)
            .order_by(ValidationRun.created_at.desc())
        )
        artifact = builder.build_package(
            repository=repo,
            task=task,
            implementation=impl,
            validation_run=val_run,
            analysis=analysis,
        )
        lint_findings = builder.write_package_directory(task_root, artifact)
        task.harbor_package_dir = str(task_root)

        if baseline_run is not None:
            (ev_dir / "baseline.json").write_text(
                json.dumps(
                    {
                        "status": baseline_run.status,
                        "commit_sha": baseline_run.commit_sha,
                        "passed_count": baseline_run.passed_count,
                        "failed_count": baseline_run.failed_count,
                        "skipped_count": baseline_run.skipped_count,
                        "duration_seconds": baseline_run.duration_seconds,
                        "blocked_reason": baseline_run.blocked_reason,
                    },
                    indent=2,
                )
                + "\n",
                encoding="utf-8",
            )
            (ev_dir / "baseline.log").write_text(
                (baseline_run.build_log + "\n" + baseline_run.test_log).strip(), encoding="utf-8"
            )

        (ev_dir / "harbor_validation.json").write_text(
            json.dumps(
                {
                    "status": val_run.overall_state if val_run else "NOT_RUN",
                    "nop_reward": val_run.harbor_nop_reward if val_run else None,
                    "oracle_reward": val_run.harbor_oracle_reward if val_run else None,
                    "oracle_retry_reward": val_run.harbor_oracle_retry_reward if val_run else None,
                    "is_flaky": val_run.is_flaky if val_run else None,
                    "environment_crash": val_run.environment_crash if val_run else False,
                    "error_summary": val_run.error_summary if val_run else None,
                    "nop_job_result": val_run.nop_job_result if val_run else None,
                    "oracle_job_result": val_run.oracle_job_result if val_run else None,
                },
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )
        if val_run and val_run.nop_job_result:
            (ev_dir / "harbor_nop.log").write_text(
                str(val_run.nop_job_result.get("log_excerpt") or ""), encoding="utf-8"
            )
        if val_run and val_run.oracle_job_result:
            o1 = val_run.oracle_job_result.get("attempt_1") or {}
            o2 = val_run.oracle_job_result.get("attempt_2") or {}
            (ev_dir / "harbor_oracle.log").write_text(
                "=== ORACLE ATTEMPT 1 ===\n"
                + str(o1.get("log_excerpt") or "")
                + "\n\n=== ORACLE ATTEMPT 2 ===\n"
                + str(o2.get("log_excerpt") or ""),
                encoding="utf-8",
            )
        (ev_dir / "upstream_check.json").write_text(
            json.dumps(
                {
                    "task_set_summary": ts.upstream_check_summary,
                    "task_matrix_entry": next(
                        (m for m in (ts.variation_matrix or []) if m.get("task_id") == str(task.id)),
                        None,
                    ),
                },
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )
        (ev_dir / "mutation.json").write_text(
            json.dumps(
                val_run.mutation_results if (val_run and val_run.mutation_results) else {"ran": False},
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )
        (ev_dir / "quality_gates.json").write_text(
            json.dumps(task.quality_gate_report or {"status": task.quality_gate_status}, indent=2) + "\n",
            encoding="utf-8",
        )

        fixes = list(db.scalars(select(ManualFix).where(ManualFix.task_id == task.id)))
        (ev_dir / "manual_fixes.json").write_text(
            json.dumps(
                [{"stage": f.stage, "fix_type": f.fix_type, "description": f.description} for f in fixes],
                indent=2,
            )
            + "\n",
            encoding="utf-8",
        )

        task_entries.append(
            {
                "task_id": str(task.id),
                "slug": slug,
                "title": task.title,
                "task_type": task.task_type,
                "variation_key": task.variation_key,
                "base_commit": task.starting_commit_sha,
                "lint_findings_count": len(lint_findings),
                "missing_items": artifact.missing_items,
                "validation_state": val_run.overall_state if val_run else "NOT_RUN",
                "harbor_nop_reward": val_run.harbor_nop_reward if val_run else None,
                "harbor_oracle_reward": val_run.harbor_oracle_reward if val_run else None,
            }
        )

    declarations = build_declarations_report(db, ts.id)
    manifest = {
        "generated_at": datetime.now(UTC).isoformat(),
        "task_set_id": str(ts.id),
        "repository": {
            "owner_repo": f"{repo.owner_name}/{repo.repo_name}",
            "github_url": repo.github_url,
            "starter_key": repo.starter_key,
            "language": spec.language if spec else None,
            "test_runner": spec.test_runner if spec else None,
            "base_commit": ts.base_commit_sha,
            "baseline_verified": repo.baseline_verified,
        },
        "run_config": ts.run_config,
        "run_config_hash": ts.run_config_hash,
        "variation_matrix": ts.variation_matrix,
        "upstream_check_summary": ts.upstream_check_summary,
        "declarations": declarations,
        "tasks": task_entries,
    }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    tech_md = _render_technical_explanation(manifest)
    (out_dir / "TECHNICAL_EXPLANATION.md").write_text(tech_md, encoding="utf-8")

    ts.out_dir = str(out_dir)
    db.commit()
    db.refresh(ts)
    return manifest


def _render_technical_explanation(manifest: dict) -> str:
    repo = manifest["repository"]
    decls = manifest["declarations"]
    lines = [
        "# TaskForge AI — Track 1 Technical Explanation",
        "",
        "## 1. Repository & Reproducibility Configuration",
        f"- **Starter Repository**: `{repo['owner_repo']}` ({repo['language']} / `{repo['test_runner']}`)",
        f"- **Base Commit SHA**: `{repo['base_commit']}`",
        f"- **Run Config Hash (`SHA-256`)**: `{manifest['run_config_hash']}`",
        f"- **Baseline Verified in Docker**: `{repo['baseline_verified']}`",
        "",
        "## 2. Architecture & Reuse Choices",
        "- Reuses TaskForge's immutable Git snapshot store, tree-sitter AST/symbol analyzer, SQLAlchemy/Alembic persistence layer, and Harbor `0.25.0` SDK (`TaskConfig`, `harbor lint`, `harbor run -a nop/oracle`).",
        "- Enforces strict Docker isolation: untrusted repository code, baseline setup/test commands, Harbor trials (`network_mode = \"no-network\"`), and mutation runs never execute directly on host.",
        "",
        "## 3. Variation Strategy (5 Substantively Distinct Tasks)",
        "- Uses a five-axis VariationMatrixPlanner (`option_delimiter_rule`, `strict_unknown_key_behavior`, `context_lifecycle_hook`, `diagnostic_formatting_contract`, `multi_stage_pipeline_composition`) spanning both `feature` and `behavior_change` task types.",
        "- Anti-rewording & bug-fix rejection gates reject surface renaming and out-of-scope bug-fix framing.",
        "",
        "## 4. Model Usage & Automation Rate Declarations",
        f"- **Automation Rate**: `{decls['automation_rate']}` ({decls['manual_fix_count']} manual fixes across {decls['task_count']} tasks)",
        f"- **Model Calls Logged**: `{len(decls['model_usage'])}` distinct model entry/entries",
        "",
        "## 5. Generated Harbor Task Packages & Validation Evidence",
    ]
    for item in manifest["tasks"]:
        lines.append(
            f"- **{item['slug']}** (`{item['task_type']}`, axis=`{item['variation_key']}`): "
            f"validation=`{item['validation_state']}`, nop=`{item['harbor_nop_reward']}`, oracle=`{item['harbor_oracle_reward']}`, lint_findings=`{item['lint_findings_count']}`"
        )
    return "\n".join(lines) + "\n"
