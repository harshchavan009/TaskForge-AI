import time
import uuid
from collections import defaultdict
from pathlib import Path

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import NotFoundError, TaskForgeError
from app.core.logging import get_logger
from app.db.models.analysis import RepoAnalysis
from app.db.models.repository import Repository, RepositoryStatus
from app.db.models.task import (
    BenchmarkRun,
    ReferenceImplementation,
    Task,
    TaskStatus,
)
from app.schemas.benchmark import BenchmarkLeaderboardEntry, BenchmarkRunRequest
from app.schemas.implementation import FileEditSpec
from app.schemas.llm import LLMMessage, LLMProvider, LLMRequest
from app.services.implementation.patch_utils import apply_edits_and_generate_diff, validate_working_file_path
from app.services.llm.adapter import LLMProviderError, ProviderIndependentLLMAdapter
from app.services.llm.prompt_guard import sanitize_untrusted_text
from app.services.repo_service import RepoIngestionService, safe_resolve_under
from app.services.tasks.opportunity_service import has_provider_key
from app.services.validation.engine import _apply_unified_diff_to_workspace, _parse_test_counts
from app.services.validation.sandbox import (
    DockerSandboxRunner,
    SandboxRunnerProtocol,
    select_sandbox_image,
    validate_sandbox_command,
)

logger = get_logger("taskforge.benchmark")


class _CandidatePatchOutput(BaseModel):
    edits: list[FileEditSpec] = Field(min_length=1, max_length=10)


class BenchmarkService:
    """Evaluates coding agents against validated benchmark tasks inside an isolated sandbox."""

    def __init__(
        self,
        settings: Settings | None = None,
        llm_adapter: ProviderIndependentLLMAdapter | None = None,
        sandbox: SandboxRunnerProtocol | None = None,
        repo_service: RepoIngestionService | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._llm = llm_adapter or ProviderIndependentLLMAdapter(settings=self._settings)
        self._sandbox = sandbox or DockerSandboxRunner(settings=self._settings)
        self._repo_service = repo_service or RepoIngestionService(settings=self._settings)
        self._logs_dir.mkdir(parents=True, exist_ok=True)

    @property
    def _logs_dir(self) -> Path:
        return self._settings.resolved_storage_root / "logs"

    def run_benchmark(
        self,
        db: Session,
        run_by_id: uuid.UUID,
        payload: BenchmarkRunRequest,
    ) -> BenchmarkRun:
        task = db.get(Task, payload.task_id)
        if task is None:
            raise NotFoundError("Task not found")
        if task.status not in {TaskStatus.VALIDATED.value, TaskStatus.EXPORTED.value}:
            raise TaskForgeError(
                "Benchmarks can only run against validated or exported tasks",
                status_code=409,
                code="task_not_validated",
            )

        repo = db.get(Repository, task.repository_id)
        if repo is None or repo.status != RepositoryStatus.READY.value or not repo.snapshot_key:
            raise TaskForgeError("Repository snapshot is not ready", status_code=409)

        ref_impl = db.scalar(
            select(ReferenceImplementation)
            .where(ReferenceImplementation.task_id == task.id)
            .order_by(ReferenceImplementation.created_at.desc())
        )
        if ref_impl is None or not ref_impl.test_patch_diff.strip():
            raise TaskForgeError("Task lacks held-out feature tests for benchmarking", status_code=409)

        analysis = db.scalar(
            select(RepoAnalysis).where(RepoAnalysis.repository_id == repo.id).order_by(RepoAnalysis.created_at.desc())
        )
        raw_cmd = (
            payload.test_command_override
            or (analysis.detected_commands.get("test") if analysis and analysis.detected_commands else None)
            or "pytest"
        )
        command = validate_sandbox_command(raw_cmd)
        image = select_sandbox_image(command)

        provider = LLMProvider(payload.provider or self._settings.llm_default_provider)
        is_manual = bool(payload.manual_candidate_edits)
        if (
            not is_manual
            and not has_provider_key(self._settings, provider)
            and not getattr(self._llm, "_custom_transport_override", False)
        ):
            raise TaskForgeError(
                f"No API key configured for provider '{provider.value}'. Provide backend API key or candidate edits.",
                status_code=400,
                code="missing_llm_api_key",
            )

        run_id = uuid.uuid4()
        start = time.perf_counter()
        ws = self._repo_service.create_working_copy(repo)
        transcript: list[str] = [
            f"BenchmarkRun ID: {run_id}",
            f"Task ID: {task.id} ({task.title})",
            f"Agent: {payload.agent_name} | Model: {payload.model_name}",
        ]
        metrics: dict = {"command": " ".join(command)}
        passed = False
        exit_code: int | None = None
        failure_category: str | None = None

        try:
            if is_manual:
                edits = [(e.file_path, e.content) for e in payload.manual_candidate_edits or []]
            else:
                edits, token_info = self._solve_task_via_llm(
                    db=db,
                    task=task,
                    analysis=analysis,
                    working_root=ws,
                    provider=provider,
                    model_name=payload.model_name,
                )
                metrics["token_usage"] = token_info

            candidate_diff, changed_files = apply_edits_and_generate_diff(ws, edits)
            metrics["changed_files"] = changed_files
            transcript.append(f"Candidate changed files: {changed_files}")

            ok_test_patch, err_test = _apply_unified_diff_to_workspace(ws, ref_impl.test_patch_diff)
            if not ok_test_patch:
                failure_category = "patch_apply_error"
                transcript.append(f"Held-out feature test patch failed to apply: {err_test}")
            else:
                res = self._sandbox.run_in_sandbox(ws, command, image=image)
                exit_code = res.exit_code
                metrics["counts"] = _parse_test_counts(f"{res.stdout}\n{res.stderr}")
                metrics["sandbox_duration_seconds"] = res.duration_seconds
                transcript.extend([f"Exit code: {res.exit_code}", res.stdout, res.stderr])

                if not res.executed:
                    failure_category = "sandbox_blocked"
                    transcript.append(res.blocked_reason or "Sandbox unavailable")
                elif res.timed_out:
                    failure_category = "timeout"
                elif res.exit_code == 0 and bool(candidate_diff.strip()):
                    passed = True
                    failure_category = None
                elif res.exit_code == 0 and not candidate_diff.strip():
                    failure_category = "empty_patch"
                else:
                    failure_category = "test_suite_failure"
        except LLMProviderError as exc:
            failure_category = "agent_llm_error"
            transcript.append(f"LLM Error: {exc.message}")
        finally:
            self._repo_service.cleanup_working_copy(ws)

        total_duration = round(time.perf_counter() - start, 3)
        log_key = f"bench_{run_id}.log"
        log_path = safe_resolve_under(self._logs_dir, log_key)
        log_path.write_text("\n".join(transcript), encoding="utf-8")

        record = BenchmarkRun(
            id=run_id,
            task_id=task.id,
            run_by_id=run_by_id,
            agent_name=payload.agent_name.strip(),
            model_name=payload.model_name.strip(),
            passed=passed,
            duration_seconds=total_duration,
            exit_code=exit_code,
            failure_category=failure_category,
            execution_log_key=log_key,
            metrics=metrics,
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        logger.info("benchmark_run_completed", benchmark_id=str(record.id), passed=passed, category=failure_category)
        return record

    def _solve_task_via_llm(
        self,
        db: Session,
        task: Task,
        analysis: RepoAnalysis | None,
        working_root: Path,
        provider: LLMProvider,
        model_name: str,
    ) -> tuple[list[tuple[str, str]], dict]:
        target_files = [
            req["target_file"] for req in (task.requirements or []) if isinstance(req, dict) and req.get("target_file")
        ]
        if not target_files and analysis:
            target_files = [
                n["path"] for n in (analysis.module_graph or {}).get("nodes", [])[:3] if "test" not in n["path"].lower()
            ]
        contexts: list[str] = []
        for rel in dict.fromkeys(target_files[:5]):
            try:
                fpath = validate_working_file_path(working_root, rel)
                if fpath.is_file():
                    contexts.append(
                        f"--- {rel} ---\n{sanitize_untrusted_text(fpath.read_text(encoding='utf-8', errors='replace'), max_chars=8000)}"
                    )
            except TaskForgeError:
                continue

        prompt = (
            f"Task: {task.title}\n"
            f"Problem Statement: {task.problem_statement}\n"
            f"Requirements: {task.requirements}\n"
            f"Acceptance Criteria: {task.acceptance_criteria}\n\n"
            "Repository Context (untrusted source files):\n"
            + ("\n".join(contexts) or "None")
            + "\n\nImplement the requested feature cleanly without modifying existing tests."
        )
        req = LLMRequest(
            provider=provider,
            model=model_name,
            messages=[
                LLMMessage(
                    role="system", content="You are an external coding agent solving a benchmark engineering task."
                ),
                LLMMessage(role="user", content=prompt),
            ],
            temperature=0.1,
            max_tokens=4096,
        )
        output, resp = self._llm.complete_structured(req, _CandidatePatchOutput, db=db)
        return [(e.file_path, e.content) for e in output.edits], resp.usage.model_dump()

    def read_log(self, record: BenchmarkRun) -> str:
        if not record.execution_log_key:
            raise NotFoundError("Execution log not available")
        log_path = safe_resolve_under(self._logs_dir, record.execution_log_key)
        if not log_path.is_file():
            raise NotFoundError("Execution log file not found")
        return log_path.read_text(encoding="utf-8", errors="replace")


def list_benchmark_runs(
    db: Session,
    owner_id: uuid.UUID | None = None,
    task_id: uuid.UUID | None = None,
) -> list[BenchmarkRun]:
    stmt = (
        select(BenchmarkRun)
        .join(Task, BenchmarkRun.task_id == Task.id)
        .join(Repository, Task.repository_id == Repository.id)
    )
    if owner_id is not None:
        stmt = stmt.where(Repository.owner_id == owner_id)
    if task_id is not None:
        stmt = stmt.where(BenchmarkRun.task_id == task_id)
    stmt = stmt.order_by(BenchmarkRun.created_at.desc())
    return list(db.scalars(stmt))


def build_leaderboard(runs: list[BenchmarkRun]) -> list[BenchmarkLeaderboardEntry]:
    grouped: dict[tuple[str, str], list[BenchmarkRun]] = defaultdict(list)
    for r in runs:
        grouped[(r.agent_name, r.model_name)].append(r)

    entries: list[BenchmarkLeaderboardEntry] = []
    for (agent, model), items in grouped.items():
        total = len(items)
        passed = sum(1 for i in items if i.passed)
        durations = [i.duration_seconds for i in items if i.duration_seconds is not None]
        avg_dur = round(sum(durations) / len(durations), 2) if durations else None
        failures: dict[str, int] = {}
        for i in items:
            if not i.passed and i.failure_category:
                failures[i.failure_category] = failures.get(i.failure_category, 0) + 1
        entries.append(
            BenchmarkLeaderboardEntry(
                agent_name=agent,
                model_name=model,
                total_runs=total,
                passed_runs=passed,
                pass_rate_percent=round((passed / total) * 100.0, 1),
                avg_duration_seconds=avg_dur,
                failure_categories=failures,
            )
        )
    entries.sort(key=lambda e: (e.pass_rate_percent, e.passed_runs), reverse=True)
    return entries
