import json
import shutil
import subprocess
import sys
import time
import uuid
from collections.abc import Callable
from dataclasses import asdict, dataclass
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import TaskForgeError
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
from app.services.export.harbor_builder import HarborPackageBuilder
from app.services.repo_service import safe_resolve_under
from app.services.starter_repos import get_starter_spec_by_owner_repo
from app.services.validation.sandbox import DockerSandboxRunner

logger = get_logger("taskforge.harbor_validation")


@dataclass
class HarborCommandOutput:
    exit_code: int
    stdout: str
    stderr: str
    duration_seconds: float
    out_dir: Path


@dataclass
class HarborTrialOutcome:
    agent: str
    command: list[str]
    reward: float | None
    environment_crash: bool
    exit_code: int | None
    duration_seconds: float
    exception_type: str | None = None
    exception_message: str | None = None
    result_path: str | None = None
    log_excerpt: str = ""

    def to_dict(self) -> dict:
        return asdict(self)


def find_harbor_binary() -> str:
    venv_bin = Path(sys.executable).parent / "harbor"
    if venv_bin.is_file():
        return str(venv_bin)
    found = shutil.which("harbor")
    if found:
        return found
    raise TaskForgeError(
        "Harbor CLI binary was not found in environment.",
        status_code=503,
        code="HARBOR_NOT_INSTALLED",
    )


def build_harbor_run_command(harbor_bin: str, task_dir: Path, agent: str, out_dir: Path) -> list[str]:
    return [
        harbor_bin,
        "run",
        "-p",
        str(task_dir),
        "-a",
        agent,
        "-k",
        "1",
        "-o",
        str(out_dir),
        "--no-delete",
        "-y",
    ]


def _extract_reward_from_dict(rewards: dict | None) -> tuple[bool, float | None]:
    """Return (has_reward_key, parsed_float_or_none) without coercing missing to 0.0."""
    if not isinstance(rewards, dict) or not rewards:
        return False, None
    if "reward" in rewards:
        val = rewards["reward"]
        if val is None:
            return True, None
        return True, float(val)
    first_val = next(iter(rewards.values()))
    if first_val is None:
        return True, None
    return True, float(first_val)


def parse_harbor_job_output(
    out_dir: Path, agent: str, command: list[str], cmd_out: HarborCommandOutput
) -> HarborTrialOutcome:
    """Parse Harbor 0.25.0 JobResult / TrialResult / reward files accurately.

    A missing or null reward MUST be treated as environment_crash=True (reward=None), never coerced to 0.0.
    """
    result_files = sorted(out_dir.rglob("result.json"), key=lambda p: len(p.parts))
    reward: float | None = None
    exc_type: str | None = None
    exc_msg: str | None = None
    chosen_path: str | None = None

    for rf in result_files:
        try:
            data = json.loads(rf.read_text(encoding="utf-8"))
        except Exception:
            continue
        # JobResult has trial_results[]
        trial_results = data.get("trial_results")
        if isinstance(trial_results, list) and trial_results:
            trial = trial_results[0]
            chosen_path = str(rf)
            vr = trial.get("verifier_result") or {}
            found, parsed_val = _extract_reward_from_dict(vr.get("rewards"))
            if found:
                reward = parsed_val
            ei = trial.get("exception_info")
            if isinstance(ei, dict):
                exc_type = ei.get("exception_type")
                exc_msg = ei.get("exception_message")
            break
        # TrialResult directly
        if "verifier_result" in data or "exception_info" in data:
            chosen_path = str(rf)
            vr = data.get("verifier_result") or {}
            found, parsed_val = _extract_reward_from_dict(vr.get("rewards"))
            if found:
                reward = parsed_val
            ei = data.get("exception_info")
            if isinstance(ei, dict):
                exc_type = ei.get("exception_type")
                exc_msg = ei.get("exception_message")
            break

    # Fallback directly to verifier/reward.json or verifier/reward.txt inside trial dir
    if reward is None and exc_type is None:
        for rjson in out_dir.rglob("reward.json"):
            try:
                payload = json.loads(rjson.read_text(encoding="utf-8"))
                found, parsed_val = _extract_reward_from_dict(
                    payload if isinstance(payload, dict) else {"reward": payload}
                )
                if found:
                    reward = parsed_val
                    chosen_path = chosen_path or str(rjson)
                    break
            except Exception:
                continue
        if reward is None:
            for rtxt in out_dir.rglob("reward.txt"):
                txt = rtxt.read_text(encoding="utf-8").strip()
                if txt:
                    try:
                        reward = float(txt)
                        chosen_path = chosen_path or str(rtxt)
                        break
                    except ValueError:
                        pass

    crash = reward is None
    verifier_tail = ""
    for vfile_name in ("test-stdout.txt", "test-stderr.txt", "oracle.txt"):
        matches = sorted(out_dir.rglob(vfile_name))
        if matches:
            try:
                content = matches[0].read_text(encoding="utf-8", errors="replace").strip()
                if content:
                    verifier_tail += f"\n--- {vfile_name} ---\n{content[-2500:]}"
            except OSError:
                pass
    excerpt = ((cmd_out.stdout + "\n" + cmd_out.stderr).strip()[-2500:] + verifier_tail).strip()[-4500:]
    return HarborTrialOutcome(
        agent=agent,
        command=command,
        reward=reward,
        environment_crash=crash,
        exit_code=cmd_out.exit_code,
        duration_seconds=cmd_out.duration_seconds,
        exception_type=exc_type,
        exception_message=exc_msg,
        result_path=chosen_path,
        log_excerpt=excerpt,
    )


class HarborValidationRunner:
    """Executes real Harbor 0.25.0 baseline (`nop`) and reference (`oracle`) validation runs in Docker."""

    def __init__(
        self,
        settings: Settings | None = None,
        docker_runner: DockerSandboxRunner | None = None,
        executor: Callable[[list[str], Path], HarborCommandOutput] | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._docker_runner = docker_runner or DockerSandboxRunner(self._settings)
        self._executor = executor
        self._logs_dir.mkdir(parents=True, exist_ok=True)

    @property
    def _logs_dir(self) -> Path:
        return self._settings.resolved_storage_root / "logs"

    def _run_cli(self, command: list[str], out_dir: Path) -> HarborCommandOutput:
        if self._executor is not None:
            return self._executor(command, out_dir)
        start = time.perf_counter()
        proc = subprocess.run(
            command,
            capture_output=True,
            text=True,
            timeout=max(600, self._settings.sandbox_timeout_seconds * 4),
            check=False,
        )
        return HarborCommandOutput(
            exit_code=proc.returncode,
            stdout=proc.stdout,
            stderr=proc.stderr,
            duration_seconds=round(time.perf_counter() - start, 3),
            out_dir=out_dir,
        )

    def validate_task_with_harbor(
        self,
        db: Session,
        task: Task,
        repository: Repository,
        implementation: ReferenceImplementation,
        *,
        out_root: Path | None = None,
    ) -> ValidationRun:
        if repository.status != RepositoryStatus.READY.value or not repository.snapshot_key:
            raise TaskForgeError("Repository snapshot is not ready", status_code=409)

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

        analysis = db.scalar(
            select(RepoAnalysis)
            .where(RepoAnalysis.repository_id == repository.id)
            .order_by(RepoAnalysis.created_at.desc())
        )
        builder = HarborPackageBuilder()
        artifact = builder.build_package(
            repository=repository,
            task=task,
            implementation=implementation,
            validation_run=None,
            analysis=analysis,
        )

        workspace_base = out_root or safe_resolve_under(
            self._settings.workspaces_dir, f"harbor_val_{task.id}_{uuid.uuid4().hex[:8]}"
        )
        task_dir = workspace_base / "task"
        jobs_dir = workspace_base / "jobs"
        jobs_dir.mkdir(parents=True, exist_ok=True)
        lint_findings = builder.write_package_directory(task_dir, artifact)
        task.harbor_package_dir = str(task_dir)

        if self._executor is None:
            docker_ok, docker_reason = self._docker_runner.is_docker_available()
            if not docker_ok:
                run_record.overall_state = ValidationState.BLOCKED.value
                run_record.harbor_job_dir = str(jobs_dir)
                run_record.error_summary = docker_reason or "Docker unavailable for Harbor validation."
                task.status = TaskStatus.APPROVED.value
                return self._finalize(
                    db, run_record, ["Docker unavailable: " + (run_record.error_summary or "")], 0.0, None
                )

        if artifact.missing_items or lint_findings:
            run_record.overall_state = ValidationState.INCOMPLETE.value
            run_record.harbor_job_dir = str(jobs_dir)
            run_record.error_summary = (
                f"Harbor package incomplete/lint issues: missing={artifact.missing_items}, lint={lint_findings}"
            )
            task.status = TaskStatus.FAILED.value
            return self._finalize(db, run_record, [run_record.error_summary], 0.0, 1)

        harbor_bin = find_harbor_binary() if self._executor is None else "harbor"
        transcript: list[str] = [f"Harbor task dir: {task_dir}", f"Jobs dir: {jobs_dir}"]
        total_duration = 0.0

        starter_spec = get_starter_spec_by_owner_repo(repository.owner_name, repository.repo_name)
        test_command = starter_spec.test_command if starter_spec else "pytest"

        # 1. Baseline nop run (repo untouched -> expected reward 0.0)
        nop_dir = jobs_dir / "nop"
        nop_dir.mkdir(parents=True, exist_ok=True)
        nop_cmd = build_harbor_run_command(harbor_bin, task_dir, "nop", nop_dir)
        nop_out = self._run_cli(nop_cmd, nop_dir)
        nop_outcome = parse_harbor_job_output(nop_dir, "nop", nop_cmd, nop_out)
        total_duration += nop_outcome.duration_seconds
        run_record.harbor_nop_reward = nop_outcome.reward
        run_record.nop_job_result = nop_outcome.to_dict()
        run_record.baseline_results = {
            "agent": "nop",
            "executed": not nop_outcome.environment_crash,
            "exit_code": 0 if (not nop_outcome.environment_crash and nop_outcome.reward == 0.0) else 1,
            "reward": nop_outcome.reward,
            "environment_crash": nop_outcome.environment_crash,
            "status": "CRASH"
            if nop_outcome.environment_crash
            else ("PASSED" if nop_outcome.reward == 0.0 else "FAILED"),
        }
        transcript.append(
            f"=== HARBOR NOP ===\nreward={nop_outcome.reward} crash={nop_outcome.environment_crash}\n{nop_outcome.log_excerpt}"
        )

        # 2. Oracle run #1 (reference patch applied -> expected reward 1.0)
        o1_dir = jobs_dir / "oracle_1"
        o1_dir.mkdir(parents=True, exist_ok=True)
        o1_cmd = build_harbor_run_command(harbor_bin, task_dir, "oracle", o1_dir)
        o1_out = self._run_cli(o1_cmd, o1_dir)
        o1_outcome = parse_harbor_job_output(o1_dir, "oracle", o1_cmd, o1_out)
        total_duration += o1_outcome.duration_seconds
        run_record.harbor_oracle_reward = o1_outcome.reward
        transcript.append(
            f"=== HARBOR ORACLE 1 ===\nreward={o1_outcome.reward} crash={o1_outcome.environment_crash}\n{o1_outcome.log_excerpt}"
        )

        # 3. Oracle run #2 (flakiness detection)
        o2_dir = jobs_dir / "oracle_2"
        o2_dir.mkdir(parents=True, exist_ok=True)
        o2_cmd = build_harbor_run_command(harbor_bin, task_dir, "oracle", o2_dir)
        o2_out = self._run_cli(o2_cmd, o2_dir)
        o2_outcome = parse_harbor_job_output(o2_dir, "oracle", o2_cmd, o2_out)
        total_duration += o2_outcome.duration_seconds
        run_record.harbor_oracle_retry_reward = o2_outcome.reward
        run_record.oracle_job_result = {
            "attempt_1": o1_outcome.to_dict(),
            "attempt_2": o2_outcome.to_dict(),
        }
        transcript.append(
            f"=== HARBOR ORACLE 2 ===\nreward={o2_outcome.reward} crash={o2_outcome.environment_crash}\n{o2_outcome.log_excerpt}"
        )

        is_flaky = o1_outcome.reward != o2_outcome.reward
        run_record.is_flaky = is_flaky
        run_record.harbor_job_dir = str(jobs_dir)

        crashed = nop_outcome.environment_crash or o1_outcome.environment_crash or o2_outcome.environment_crash
        run_record.environment_crash = crashed

        run_record.feature_results = {
            "command": test_command,
            "executed": not (nop_outcome.environment_crash or o1_outcome.environment_crash),
            "exit_code": 0 if o1_outcome.reward == 1.0 and not o1_outcome.environment_crash else 1,
            "nop_reward": nop_outcome.reward,
            "oracle_reward_1": o1_outcome.reward,
            "oracle_reward_2": o2_outcome.reward,
            "is_flaky": is_flaky,
            "pre_implementation": {
                "executed": not nop_outcome.environment_crash,
                "exit_code": 1 if (not nop_outcome.environment_crash and nop_outcome.reward == 0.0) else 0,
            },
            "post_implementation": {
                "executed": not o1_outcome.environment_crash,
                "exit_code": 0 if (not o1_outcome.environment_crash and o1_outcome.reward == 1.0) else 1,
                "observed_test_ids": list(implementation.test_files or []),
            },
        }
        run_record.regression_results = {
            "executed": not o1_outcome.environment_crash,
            "exit_code": 0 if (not o1_outcome.environment_crash and o1_outcome.reward == 1.0) else 1,
            "nop_reward": nop_outcome.reward,
            "oracle_reward": o1_outcome.reward,
        }

        if crashed:
            run_record.overall_state = ValidationState.ENVIRONMENT_CRASH.value
            run_record.error_summary = "Harbor produced a null reward (environmental crash during nop or oracle trial)."
            task.status = TaskStatus.FAILED.value
            return self._finalize(db, run_record, transcript, total_duration, 1)

        assert nop_outcome.reward is not None and o1_outcome.reward is not None and o2_outcome.reward is not None

        if nop_outcome.reward > 0.0:
            run_record.overall_state = ValidationState.FAILED.value
            run_record.error_summary = (
                f"Baseline nop reward was {nop_outcome.reward} (> 0.0); feature already passes without implementation."
            )
            task.status = TaskStatus.FAILED.value
            return self._finalize(db, run_record, transcript, total_duration, 1)

        if o1_outcome.reward != 1.0 or o2_outcome.reward != 1.0 or is_flaky:
            run_record.overall_state = ValidationState.FAILED.value
            run_record.error_summary = f"Oracle reward invalid or flaky (attempt_1={o1_outcome.reward}, attempt_2={o2_outcome.reward}, flaky={is_flaky})."
            task.status = TaskStatus.FAILED.value
            return self._finalize(db, run_record, transcript, total_duration, 1)

        run_record.overall_state = ValidationState.PASSED.value
        run_record.error_summary = None
        task.status = TaskStatus.VALIDATED.value
        return self._finalize(db, run_record, transcript, total_duration, 0)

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
