from datetime import UTC, datetime
from pathlib import Path
import re
import subprocess
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import NotFoundError, TaskForgeError
from app.core.logging import get_logger
from app.db.models.analysis import RepoAnalysis
from app.db.models.repository import Repository, RepositoryStatus
from app.db.models.task import (
    ReferenceImplementation,
    Task,
    TaskStatus,
    ValidationRun,
    ValidationState,
)
from app.services.repo_service import RepoIngestionService, safe_resolve_under
from app.services.validation.sandbox import (
    DockerSandboxRunner,
    SandboxExecutionResult,
    SandboxRunnerProtocol,
    select_sandbox_image,
    validate_sandbox_command,
)

logger = get_logger("taskforge.validation")

PYTEST_SUMMARY_RE = re.compile(r"(?:(\d+)\s+passed)?(?:,\s*)?(?:(\d+)\s+failed)?(?:,\s*)?(?:(\d+)\s+skipped)?")


def _parse_test_counts(output: str) -> dict[str, int]:
    passed = 0
    failed = 0
    skipped = 0
    for match in re.finditer(r"(\d+)\s+(passed|failed|skipped|error)", output):
        num = int(match.group(1))
        label = match.group(2)
        if label == "passed":
            passed = num
        elif label in {"failed", "error"}:
            failed += num
        elif label == "skipped":
            skipped = num
    return {"passed": passed, "failed": failed, "skipped": skipped}


def _apply_unified_diff_to_workspace(workspace_path: Path, diff_text: str) -> tuple[bool, str]:
    """Apply a unified diff inside an isolated working copy via git apply."""
    if not diff_text.strip():
        return True, ""
    proc = subprocess.run(
        ["git", "apply", "--whitespace=nowarn", "-"],
        input=diff_text,
        cwd=str(workspace_path),
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        return False, (proc.stderr or proc.stdout or "git apply failed").strip()
    return True, ""


def _result_to_dict(res: SandboxExecutionResult, command: list[str]) -> dict:
    counts = _parse_test_counts(f"{res.stdout}\n{res.stderr}")
    status = "BLOCKED" if not res.executed else ("TIMEOUT" if res.timed_out else ("PASSED" if res.exit_code == 0 else "FAILED"))
    return {
        "status": status,
        "executed": res.executed,
        "command": " ".join(command),
        "exit_code": res.exit_code,
        "duration_seconds": res.duration_seconds,
        "timed_out": res.timed_out,
        "blocked_reason": res.blocked_reason,
        "counts": counts,
        "output_excerpt": (res.stdout + "\n" + res.stderr).strip()[-4000:],
    }


class ValidationEngine:
    """Runs baseline, feature, and regression test validation inside an isolated sandbox."""

    def __init__(
        self,
        settings: Settings | None = None,
        sandbox: SandboxRunnerProtocol | None = None,
        repo_service: RepoIngestionService | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._sandbox = sandbox or DockerSandboxRunner(settings=self._settings)
        self._repo_service = repo_service or RepoIngestionService(settings=self._settings)
        self._logs_dir.mkdir(parents=True, exist_ok=True)

    @property
    def _logs_dir(self) -> Path:
        return self._settings.resolved_storage_root / "logs"

    def run_validation(
        self,
        db: Session,
        task: Task,
        repository: Repository,
        implementation: ReferenceImplementation,
        test_command_override: str | None = None,
    ) -> ValidationRun:
        if repository.status != RepositoryStatus.READY.value or not repository.snapshot_key:
            raise TaskForgeError("Repository snapshot is not ready", status_code=409)

        analysis = db.scalar(
            select(RepoAnalysis)
            .where(RepoAnalysis.repository_id == repository.id)
            .order_by(RepoAnalysis.created_at.desc())
        )
        raw_cmd = (
            test_command_override
            or (analysis.detected_commands.get("test") if analysis and analysis.detected_commands else None)
            or "pytest"
        )
        command = validate_sandbox_command(raw_cmd)
        image = select_sandbox_image(command)

        run_record = ValidationRun(
            task_id=task.id,
            implementation_id=implementation.id,
            overall_state=ValidationState.RUNNING.value,
            baseline_results={},
            feature_results={},
            regression_results={},
            mutation_results=None,
        )
        db.add(run_record)
        task.status = TaskStatus.VALIDATING.value
        db.commit()
        db.refresh(run_record)

        transcript: list[str] = [
            f"ValidationRun ID: {run_record.id}",
            f"Task ID: {task.id}",
            f"Repository: {repository.owner_name}/{repository.repo_name} @ {task.starting_commit_sha}",
            f"Command: {' '.join(command)} (image={image})",
        ]

        total_duration = 0.0
        final_exit_code: int | None = None

        try:
            # 1. Baseline execution on unmodified snapshot copy
            baseline_ws = self._repo_service.create_working_copy(repository)
            try:
                base_res = self._sandbox.run_in_sandbox(baseline_ws, command, image=image)
            finally:
                self._repo_service.cleanup_working_copy(baseline_ws)

            total_duration += base_res.duration_seconds
            run_record.baseline_results = _result_to_dict(base_res, command)
            transcript.extend(
                [
                    "\n=== STAGE 1: BASELINE ===",
                    f"Executed: {base_res.executed} | Exit Code: {base_res.exit_code} | Duration: {base_res.duration_seconds}s",
                    base_res.stdout,
                    base_res.stderr,
                ]
            )

            if not base_res.executed:
                run_record.overall_state = ValidationState.BLOCKED.value
                run_record.error_summary = base_res.blocked_reason or "Sandbox execution was blocked."
                task.status = TaskStatus.APPROVED.value
                return self._finalize(db, run_record, transcript, total_duration, None)

            if base_res.exit_code != 0:
                run_record.overall_state = ValidationState.BLOCKED.value
                run_record.error_summary = (
                    f"Baseline test suite failed at commit {task.starting_commit_sha[:12]} "
                    f"(exit code {base_res.exit_code})."
                )
                final_exit_code = base_res.exit_code
                task.status = TaskStatus.FAILED.value
                return self._finalize(db, run_record, transcript, total_duration, final_exit_code)

            # Check if feature tests exist
            has_feature_tests = bool(implementation.test_files) and bool(implementation.test_patch_diff.strip())
            if not has_feature_tests:
                run_record.overall_state = ValidationState.INCOMPLETE.value
                run_record.feature_results = {"status": "INCOMPLETE", "reason": "No feature tests provided."}
                run_record.error_summary = "Reference implementation has no feature test patch to validate."
                task.status = TaskStatus.FAILED.value
                return self._finalize(db, run_record, transcript, total_duration, base_res.exit_code)

            # 2. Pre-implementation fail-to-pass verification (apply ONLY feature tests)
            pre_impl_ws = self._repo_service.create_working_copy(repository)
            pre_impl_dict: dict | None = None
            try:
                ok_test_patch, err_test = _apply_unified_diff_to_workspace(
                    pre_impl_ws, implementation.test_patch_diff
                )
                if not ok_test_patch:
                    run_record.overall_state = ValidationState.BLOCKED.value
                    run_record.error_summary = f"Feature test patch failed to apply cleanly: {err_test}"
                    task.status = TaskStatus.FAILED.value
                    return self._finalize(db, run_record, transcript, total_duration, None)

                feature_cmd = _build_targeted_feature_command(command, implementation.test_files)
                pre_res = self._sandbox.run_in_sandbox(pre_impl_ws, feature_cmd, image=image)
                total_duration += pre_res.duration_seconds
                pre_impl_dict = _result_to_dict(pre_res, feature_cmd)
                transcript.extend(
                    [
                        "\n=== STAGE 2: PRE-IMPLEMENTATION FEATURE TEST CHECK ===",
                        f"Exit Code: {pre_res.exit_code} | Duration: {pre_res.duration_seconds}s",
                        pre_res.stdout,
                        pre_res.stderr,
                    ]
                )
            finally:
                self._repo_service.cleanup_working_copy(pre_impl_ws)

            # 3. Post-implementation Feature + Regression runs
            impl_ws = self._repo_service.create_working_copy(repository)
            try:
                ok_impl, err_impl = _apply_unified_diff_to_workspace(impl_ws, implementation.patch_diff)
                if not ok_impl:
                    run_record.overall_state = ValidationState.BLOCKED.value
                    run_record.error_summary = f"Implementation patch failed to apply cleanly: {err_impl}"
                    task.status = TaskStatus.FAILED.value
                    return self._finalize(db, run_record, transcript, total_duration, None)

                ok_tests, err_tests = _apply_unified_diff_to_workspace(impl_ws, implementation.test_patch_diff)
                if not ok_tests:
                    run_record.overall_state = ValidationState.BLOCKED.value
                    run_record.error_summary = f"Feature test patch failed to apply over implementation: {err_tests}"
                    task.status = TaskStatus.FAILED.value
                    return self._finalize(db, run_record, transcript, total_duration, None)

                feature_cmd = _build_targeted_feature_command(command, implementation.test_files)
                feat_res = self._sandbox.run_in_sandbox(impl_ws, feature_cmd, image=image)
                total_duration += feat_res.duration_seconds
                feat_dict = _result_to_dict(feat_res, feature_cmd)
                feat_dict["pre_impl_exit_code"] = pre_impl_dict.get("exit_code") if pre_impl_dict else None
                feat_dict["fail_to_pass_verified"] = (
                    pre_impl_dict is not None
                    and pre_impl_dict.get("exit_code") not in (None, 0)
                    and feat_res.exit_code == 0
                )
                run_record.feature_results = feat_dict
                transcript.extend(
                    [
                        "\n=== STAGE 3: FEATURE TESTS (WITH IMPLEMENTATION) ===",
                        f"Exit Code: {feat_res.exit_code} | Duration: {feat_res.duration_seconds}s",
                        feat_res.stdout,
                        feat_res.stderr,
                    ]
                )

                reg_res = self._sandbox.run_in_sandbox(impl_ws, command, image=image)
                total_duration += reg_res.duration_seconds
                run_record.regression_results = _result_to_dict(reg_res, command)
                transcript.extend(
                    [
                        "\n=== STAGE 4: FULL REGRESSION SUITE ===",
                        f"Exit Code: {reg_res.exit_code} | Duration: {reg_res.duration_seconds}s",
                        reg_res.stdout,
                        reg_res.stderr,
                    ]
                )
            finally:
                self._repo_service.cleanup_working_copy(impl_ws)

            final_exit_code = reg_res.exit_code if feat_res.exit_code == 0 else feat_res.exit_code
            if feat_res.exit_code == 0 and reg_res.exit_code == 0:
                if pre_impl_dict and pre_impl_dict.get("exit_code") == 0:
                    run_record.overall_state = ValidationState.FAILED.value
                    run_record.error_summary = (
                        "Feature tests passed even BEFORE applying the implementation patch (not fail-to-pass)."
                    )
                    task.status = TaskStatus.FAILED.value
                else:
                    run_record.overall_state = ValidationState.PASSED.value
                    run_record.error_summary = None
                    task.status = TaskStatus.VALIDATED.value
            else:
                run_record.overall_state = ValidationState.FAILED.value
                run_record.error_summary = (
                    f"Feature exit={feat_res.exit_code}, Regression exit={reg_res.exit_code}."
                )
                task.status = TaskStatus.FAILED.value

            return self._finalize(db, run_record, transcript, total_duration, final_exit_code)
        except Exception as exc:
            logger.exception("validation_run_crashed", validation_id=str(run_record.id))
            run_record.overall_state = ValidationState.FAILED.value
            run_record.error_summary = "Unexpected validation engine failure."
            task.status = TaskStatus.FAILED.value
            transcript.append(f"\n=== ENGINE ERROR ===\n{type(exc).__name__}")
            return self._finalize(db, run_record, transcript, total_duration, 1)

    def _finalize(
        self,
        db: Session,
        run_record: ValidationRun,
        transcript: list[str],
        total_duration: float,
        exit_code: int | None,
    ) -> ValidationRun:
        log_key = f"{run_record.id}.log"
        log_path = safe_resolve_under(self._logs_dir, log_key)
        log_path.write_text("\n".join(transcript), encoding="utf-8")

        run_record.raw_log_key = log_key
        run_record.duration_seconds = round(total_duration, 3)
        run_record.exit_code = exit_code
        run_record.completed_at = datetime.now(UTC)
        db.commit()
        db.refresh(run_record)
        return run_record

    def read_raw_log(self, validation_run: ValidationRun) -> str:
        if not validation_run.raw_log_key:
            raise NotFoundError("Raw execution log not available for this validation run")
        log_path = safe_resolve_under(self._logs_dir, validation_run.raw_log_key)
        if not log_path.is_file():
            raise NotFoundError("Execution log file not found")
        return log_path.read_text(encoding="utf-8", errors="replace")


def _build_targeted_feature_command(base_command: list[str], test_files: list[str]) -> list[str]:
    if not test_files:
        return base_command
    binary = Path(base_command[0]).name
    if binary == "pytest" or (binary in {"python", "python3"} and len(base_command) >= 3 and base_command[2] == "pytest"):
        return [*base_command, *test_files]
    return base_command


def list_validations_for_task(db: Session, task_id: uuid.UUID) -> list[ValidationRun]:
    return list(
        db.scalars(
            select(ValidationRun)
            .where(ValidationRun.task_id == task_id)
            .order_by(ValidationRun.created_at.desc())
        )
    )


def get_validation_or_404(db: Session, validation_id: uuid.UUID) -> ValidationRun:
    val = db.get(ValidationRun, validation_id)
    if val is None:
        raise NotFoundError("Validation run not found")
    return val
