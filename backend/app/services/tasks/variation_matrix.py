import hashlib
import json
import subprocess
import uuid
from dataclasses import dataclass
from pathlib import Path

from git import GitCommandError, Repo
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import TaskForgeError
from app.db.models.analysis import RepoAnalysis
from app.db.models.repository import Repository, RepositoryStatus
from app.db.models.task import ReferenceImplementation, Task, TaskStatus
from app.db.models.track1 import TaskSet
from app.services.analysis.analyzer import get_latest_analysis
from app.services.baseline_service import normalize_full_sha
from app.services.repo_service import safe_resolve_under
from app.services.starter_repos import require_eligible_repository
from app.services.validation.quality_gates import (
    check_behavioral_uniqueness,
    check_feature_scope,
)
from app.services.validation.sandbox import DockerSandboxRunner

VARIATION_AXES: tuple[dict, ...] = (
    {
        "axis": "option_delimiter_rule",
        "task_type": "feature",
        "theme": "Configurable parsing & delimiter policy",
        "interaction_scope": "parser -> configuration validation -> structured diagnostic error",
    },
    {
        "axis": "strict_unknown_key_behavior",
        "task_type": "behavior_change",
        "theme": "Strict rejection or mode override on unrecognized keys/flags",
        "interaction_scope": "registry/schema lookup -> strictness guard -> error reporter",
    },
    {
        "axis": "context_lifecycle_hook",
        "task_type": "feature",
        "theme": "Scoped execution hook / ordered teardown callback contract",
        "interaction_scope": "context initialization -> execution stack -> cleanup hook dispatch",
    },
    {
        "axis": "diagnostic_formatting_contract",
        "task_type": "behavior_change",
        "theme": "Structured machine-readable error path & aggregate issue formatting",
        "interaction_scope": "formatter -> nested path resolver -> output stream",
    },
    {
        "axis": "multi_stage_pipeline_composition",
        "task_type": "feature",
        "theme": "Composable transform/coercion pipeline across core & utility modules",
        "interaction_scope": "input adapter -> transform chain -> edge-case serializer",
    },
)


@dataclass
class UpstreamCheckResult:
    status: str  # "novel" | "already_exists_upstream" | "possible_overlap" | "skipped_offline"
    upstream_head_sha: str | None
    matched_commits: list[str]
    matched_symbols: list[str]
    feature_tests_passed_upstream: bool | None
    notes: str

    def to_dict(self) -> dict:
        return {
            "status": self.status,
            "upstream_head_sha": self.upstream_head_sha,
            "matched_commits": self.matched_commits,
            "matched_symbols": self.matched_symbols,
            "feature_tests_passed_upstream": self.feature_tests_passed_upstream,
            "notes": self.notes,
        }


def _select_distinct_source_files(analysis: RepoAnalysis, starter_key: str) -> list[str]:
    nodes = (analysis.module_graph or {}).get("nodes") or []
    candidates: list[str] = []
    for n in nodes:
        p = n.get("path") if isinstance(n, dict) else None
        if not p or not isinstance(p, str):
            continue
        low = p.lower()
        if any(seg in low for seg in ("test", "spec", "doc", "example", "__init__")):
            continue
        if low.endswith((".py", ".ts", ".tsx", ".js", ".cpp", ".cc", ".h", ".hpp")):
            candidates.append(p)
    if not candidates:
        for entry in analysis.file_tree or []:
            p = entry.get("path") if isinstance(entry, dict) else entry
            if isinstance(p, str) and p.endswith((".py", ".ts", ".js", ".cpp", ".h")):
                candidates.append(p)
    if not candidates:
        fallback = {"click": "src/click/core.py", "zod": "src/types.ts", "jsoncpp": "src/lib_json/json_reader.cpp"}
        return [fallback.get(starter_key, "main.py")]
    return sorted(dict.fromkeys(candidates))


def compute_run_config_hash(config: dict) -> str:
    canonical = json.dumps(config, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


class UpstreamExistenceChecker:
    """Best-effort verification that candidate tasks do not already exist in upstream HEAD."""

    def __init__(self, settings: Settings | None = None, docker_runner: DockerSandboxRunner | None = None) -> None:
        self._settings = settings or get_settings()
        self._docker_runner = docker_runner or DockerSandboxRunner(self._settings)

    def check_task_against_upstream(
        self,
        *,
        repository: Repository,
        candidate_keywords: list[str],
        upstream_repo_override: Path | None = None,
    ) -> UpstreamCheckResult:
        base_sha = (repository.resolved_commit_sha or "").lower()
        repo_path: Path | None = upstream_repo_override
        if repo_path is None and repository.snapshot_key:
            snap = safe_resolve_under(self._settings.snapshots_dir, repository.snapshot_key)
            if snap.exists():
                repo_path = snap

        if repo_path is None or not repo_path.exists():
            return UpstreamCheckResult(
                status="skipped_offline",
                upstream_head_sha=None,
                matched_commits=[],
                matched_symbols=[],
                feature_tests_passed_upstream=None,
                notes="No local git mirror/snapshot available to inspect upstream default branch.",
            )

        try:
            git_repo = Repo(repo_path)
            # Determine target ref (upstream remote HEAD if available override or origin)
            target_ref = "HEAD"
            if upstream_repo_override is None and any(r.name == "origin" for r in git_repo.remotes):
                proc = subprocess.run(
                    ["git", "fetch", "--depth=50", "origin"],
                    cwd=str(repo_path),
                    capture_output=True,
                    text=True,
                    timeout=10,
                    check=False,
                    env={"GIT_TERMINAL_PROMPT": "0", "GIT_ASKPASS": "echo"},
                )
                if proc.returncode != 0:
                    return UpstreamCheckResult(
                        status="skipped_offline",
                        upstream_head_sha=None,
                        matched_commits=[],
                        matched_symbols=[],
                        feature_tests_passed_upstream=None,
                        notes="Could not fetch upstream default branch (offline or network disabled); check deferred.",
                    )
                target_ref = "origin/HEAD"

            upstream_head = git_repo.commit(target_ref).hexsha
            clean_keywords = [k.strip() for k in candidate_keywords if len(k.strip()) >= 5]
            matched_commits: list[str] = []
            matched_symbols: list[str] = []

            if base_sha and upstream_head and base_sha != upstream_head:
                try:
                    for c in git_repo.iter_commits(f"{base_sha}..{upstream_head}", max_count=100):
                        msg_low = c.message.lower()
                        if any(k.lower() in msg_low for k in clean_keywords):
                            matched_commits.append(f"{c.hexsha[:10]}: {c.summary}")
                except GitCommandError:
                    pass

            for kw in clean_keywords:
                grep_proc = subprocess.run(
                    ["git", "grep", "-n", "-F", kw, upstream_head],
                    cwd=str(repo_path),
                    capture_output=True,
                    text=True,
                    check=False,
                )
                if grep_proc.returncode == 0 and grep_proc.stdout.strip():
                    matched_symbols.append(kw)

            if matched_symbols or matched_commits:
                return UpstreamCheckResult(
                    status="already_exists_upstream" if matched_symbols else "possible_overlap",
                    upstream_head_sha=upstream_head,
                    matched_commits=matched_commits[:10],
                    matched_symbols=matched_symbols[:10],
                    feature_tests_passed_upstream=None,
                    notes="Candidate keywords or identifiers matched upstream default branch history/source.",
                )

            return UpstreamCheckResult(
                status="novel",
                upstream_head_sha=upstream_head,
                matched_commits=[],
                matched_symbols=[],
                feature_tests_passed_upstream=None,
                notes="No matching symbol or post-base commit found on upstream default branch.",
            )
        except Exception as exc:
            return UpstreamCheckResult(
                status="skipped_offline",
                upstream_head_sha=None,
                matched_commits=[],
                matched_symbols=[],
                feature_tests_passed_upstream=None,
                notes=f"Upstream check incomplete: {type(exc).__name__}",
            )


class VariationMatrixPlanner:
    """Plans and validates a set of 5 substantively distinct coding tasks from one starter repo."""

    def generate_task_set(
        self,
        db: Session,
        *,
        repository: Repository,
        created_by_id: uuid.UUID,
        count: int = 5,
        run_config: dict | None = None,
        require_baseline_verified: bool = False,
        upstream_repo_override: Path | None = None,
    ) -> tuple[TaskSet, list[Task]]:
        if count < 1 or count > 10:
            raise TaskForgeError("Task count must be between 1 and 10.", status_code=422)
        if repository.status != RepositoryStatus.READY.value or not repository.resolved_commit_sha:
            raise TaskForgeError("Repository must be ready with a resolved 40-char commit SHA.", status_code=409)

        spec = require_eligible_repository(repository)
        base_sha = normalize_full_sha(repository.baseline_commit_sha or repository.resolved_commit_sha)
        if require_baseline_verified and not repository.baseline_verified:
            raise TaskForgeError(
                "Repository baseline Docker verification must pass before generating a task set.",
                status_code=409,
                code="BASELINE_NOT_VERIFIED",
            )

        analysis = get_latest_analysis(db, repository.id)
        source_files = _select_distinct_source_files(analysis, spec.key)

        effective_config = dict(run_config or {})
        effective_config.update(
            {
                "starter_key": spec.key,
                "base_commit": base_sha,
                "count": count,
                "test_runner": spec.test_runner,
            }
        )
        config_hash = compute_run_config_hash(effective_config)

        task_set = TaskSet(
            repository_id=repository.id,
            created_by_id=created_by_id,
            base_commit_sha=base_sha,
            target_count=count,
            status="planned",
            variation_matrix=[],
            run_config=effective_config,
            run_config_hash=config_hash,
            upstream_check_summary={},
        )
        db.add(task_set)
        db.commit()
        db.refresh(task_set)

        created_tasks: list[Task] = []
        matrix_rows: list[dict] = []
        upstream_checker = UpstreamExistenceChecker()
        upstream_results: list[dict] = []

        for idx in range(count):
            axis_cfg = VARIATION_AXES[idx % len(VARIATION_AXES)]
            primary_file = source_files[idx % len(source_files)]
            secondary_file = source_files[(idx + 1) % len(source_files)]
            symbol_hint = f"{spec.key}_{axis_cfg['axis']}_{idx + 1}"

            title = f"{axis_cfg['theme']} for {Path(primary_file).name}"
            problem = (
                f"Implement '{axis_cfg['axis']}' in {repository.owner_name}/{repository.repo_name} ({primary_file}): "
                f"introduce explicit support for '{symbol_hint}' governing {axis_cfg['interaction_scope']} "
                f"without breaking existing {spec.test_runner} suite contracts."
            )
            requirements = [
                {
                    "id": f"REQ-{idx + 1}.1",
                    "description": f"Introduce '{symbol_hint}' behavior rule across {primary_file} ({axis_cfg['interaction_scope']}).",
                    "target_file": primary_file,
                },
                {
                    "id": f"REQ-{idx + 1}.2",
                    "description": f"Coordinate state/validation interaction with {secondary_file} cleanly.",
                    "target_file": secondary_file,
                },
            ]
            acceptance = [
                {
                    "id": f"AC-{idx + 1}.1",
                    "criterion": f"New {spec.test_runner} tests verify '{symbol_hint}' fails on unmodified commit {base_sha[:10]} and passes with implementation.",
                    "verification_type": spec.test_runner,
                },
                {
                    "id": f"AC-{idx + 1}.2",
                    "criterion": "Full upstream regression suite passes with zero regressions.",
                    "verification_type": spec.test_runner,
                },
            ]

            scope_ok, scope_violations = check_feature_scope(title, problem, axis_cfg["task_type"])
            if not scope_ok:
                raise TaskForgeError("; ".join(scope_violations), status_code=422, code="BUG_FIX_OUT_OF_SCOPE")

            candidate = Task(
                repository_id=repository.id,
                created_by_id=created_by_id,
                task_set_id=task_set.id,
                title=title[:255],
                problem_statement=problem,
                requirements=requirements,
                acceptance_criteria=acceptance,
                starting_commit_sha=base_sha,
                status=TaskStatus.DRAFT.value,
                task_type=axis_cfg["task_type"],
                variation_key=f"{axis_cfg['axis']}:{idx + 1}",
                duplicate_check={},
                quality_gate_status="pending",
            )

            unique_ok, conflicts = check_behavioral_uniqueness(candidate, created_tasks)
            if not unique_ok:
                raise TaskForgeError(
                    f"Variation collision at slot {idx + 1}: {conflicts[0]['reason']}",
                    status_code=422,
                    code="DUPLICATE_BEHAVIOR",
                )

            upstream_res = upstream_checker.check_task_against_upstream(
                repository=repository,
                candidate_keywords=[symbol_hint],
                upstream_repo_override=upstream_repo_override,
            )
            upstream_results.append({"variation_key": candidate.variation_key, **upstream_res.to_dict()})

            db.add(candidate)
            db.commit()
            db.refresh(candidate)
            created_tasks.append(candidate)

            matrix_rows.append(
                {
                    "slot": idx + 1,
                    "task_id": str(candidate.id),
                    "variation_key": candidate.variation_key,
                    "axis": axis_cfg["axis"],
                    "task_type": axis_cfg["task_type"],
                    "target_files": sorted({primary_file, secondary_file}),
                    "interaction_scope": axis_cfg["interaction_scope"],
                    "symbol_hint": symbol_hint,
                    "upstream_status": upstream_res.status,
                }
            )

        task_set.variation_matrix = matrix_rows
        task_set.status = "generated"
        task_set.upstream_check_summary = {
            "checked_count": len(upstream_results),
            "already_upstream_count": sum(1 for r in upstream_results if r["status"] == "already_exists_upstream"),
            "results": upstream_results,
        }
        db.commit()
        db.refresh(task_set)
        return task_set, created_tasks
