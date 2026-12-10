import json
import uuid
from pathlib import Path

from git import Repo

from app.db.models.task import TaskStatus, ValidationState
from app.db.models.user import User
from app.schemas.implementation import FileEditSpec, ImplementTaskRequest
from app.schemas.repository import RepositoryIngestRequest
from app.schemas.task import TaskGenerateRequest, TaskReviewRequest
from app.services.analysis.analyzer import RepoAnalysisService
from app.services.implementation.implementer import ReferenceImplementationAgent
from app.services.repo_service import RepoIngestionService
from app.services.tasks.task_service import generate_task, review_task
from app.services.validation.harbor_runner import (
    HarborCommandOutput,
    HarborValidationRunner,
)


def _setup_harbor_test_fixtures(db_session, tmp_path: Path):
    user = User(
        id=uuid.uuid4(),
        email=f"hv_{uuid.uuid4().hex[:6]}@example.com",
        full_name="Harbor Validator",
        hashed_password="hash",
        role="engineer",
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()

    upstream = tmp_path / "click_repo"
    upstream.mkdir()
    repo = Repo.init(upstream)
    with repo.config_writer() as cw:
        cw.set_value("user", "name", "Test")
        cw.set_value("user", "email", "t@t.local")
    (upstream / "pyproject.toml").write_text('[project]\nname="click"\n', encoding="utf-8")
    (upstream / "calc.py").write_text("def add(a: int, b: int) -> int:\n    return a + b\n", encoding="utf-8")
    (upstream / "tests").mkdir()
    (upstream / "tests" / "test_calc.py").write_text(
        "from calc import add\ndef test_add():\n    assert add(1, 2) == 3\n", encoding="utf-8"
    )
    repo.index.add(["pyproject.toml", "calc.py", "tests/test_calc.py"])
    repo.index.commit("Init")

    repo_service = RepoIngestionService()
    repo_record = repo_service.ingest_repository(
        db_session,
        owner_id=user.id,
        payload=RepositoryIngestRequest(github_url="https://github.com/pallets/click"),
        clone_source_override=str(upstream),
    )
    RepoAnalysisService().analyze_repository(db_session, repo_record)
    task = generate_task(
        db_session,
        repository=repo_record,
        created_by_id=user.id,
        payload=TaskGenerateRequest(repository_id=repo_record.id, custom_title="Add strict option mode", mode="static"),
    )
    review_task(db_session, task, TaskReviewRequest(decision="approve"))
    impl = ReferenceImplementationAgent(repo_service=repo_service).implement_task(
        db_session,
        task=task,
        repository=repo_record,
        payload=ImplementTaskRequest(
            manual_edits=[
                FileEditSpec(
                    file_path="calc.py",
                    content="def add(a: int, b: int) -> int:\n    return a + b\n\ndef mul(a: int, b: int) -> int:\n    return a * b\n",
                )
            ],
            manual_test_edits=[
                FileEditSpec(
                    file_path="tests/test_mul.py",
                    content="from calc import mul\ndef test_mul():\n    assert mul(2, 3) == 6\n",
                )
            ],
        ),
    )
    return repo_record, task, impl


def _write_harbor_job_result(out_dir: Path, reward: float | None, exception_type: str | None = None) -> None:
    payload = {
        "trial_results": [
            {
                "trial_name": "trial-1",
                "verifier_result": None if reward is None else {"rewards": {"reward": reward}},
                "exception_info": (
                    {"exception_type": exception_type, "exception_message": "Simulated crash"}
                    if exception_type
                    else None
                ),
            }
        ]
    }
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "result.json").write_text(json.dumps(payload), encoding="utf-8")


def test_harbor_validation_passes_detects_nop_gt_zero_crash_and_flaky(db_session, tmp_path: Path) -> None:
    repo_record, task, impl = _setup_harbor_test_fixtures(db_session, tmp_path)

    # 1. Exact Harbor flow: nop=0.0, oracle_1=1.0, oracle_2=1.0 -> PASSED
    recorded_cmds: list[list[str]] = []

    def exec_pass(cmd: list[str], out_dir: Path) -> HarborCommandOutput:
        recorded_cmds.append(cmd)
        agent = cmd[cmd.index("-a") + 1]
        reward = 0.0 if agent == "nop" else 1.0
        _write_harbor_job_result(out_dir, reward=reward)
        return HarborCommandOutput(exit_code=0, stdout=f"ok {agent}", stderr="", duration_seconds=0.5, out_dir=out_dir)

    runner = HarborValidationRunner(executor=exec_pass)
    val_pass = runner.validate_task_with_harbor(db_session, task, repo_record, impl)
    assert val_pass.overall_state == ValidationState.PASSED.value
    assert val_pass.harbor_nop_reward == 0.0
    assert val_pass.harbor_oracle_reward == 1.0
    assert val_pass.harbor_oracle_retry_reward == 1.0
    assert val_pass.is_flaky is False
    assert val_pass.environment_crash is False
    assert task.status == TaskStatus.VALIDATED.value
    assert "--no-delete" in recorded_cmds[0] and "-y" in recorded_cmds[0] and "-k" in recorded_cmds[0]

    # 2. Negative Test: baseline nop > 0.0 -> REJECTED / FAILED
    def exec_nop_passing(cmd: list[str], out_dir: Path) -> HarborCommandOutput:
        _write_harbor_job_result(out_dir, reward=1.0)
        return HarborCommandOutput(
            exit_code=0, stdout="already passes", stderr="", duration_seconds=0.3, out_dir=out_dir
        )

    val_nop_bad = HarborValidationRunner(executor=exec_nop_passing).validate_task_with_harbor(
        db_session, task, repo_record, impl
    )
    assert val_nop_bad.overall_state == ValidationState.FAILED.value
    assert val_nop_bad.harbor_nop_reward == 1.0
    assert "nop reward" in (val_nop_bad.error_summary or "").lower()

    # 3. Null reward -> ENVIRONMENT_CRASH (never coerced to 0.0)
    def exec_crash(cmd: list[str], out_dir: Path) -> HarborCommandOutput:
        agent = cmd[cmd.index("-a") + 1]
        if agent == "nop":
            _write_harbor_job_result(out_dir, reward=None, exception_type="RewardFileNotFoundError")
        else:
            _write_harbor_job_result(out_dir, reward=1.0)
        return HarborCommandOutput(exit_code=1, stdout="", stderr="crash", duration_seconds=0.2, out_dir=out_dir)

    val_crash = HarborValidationRunner(executor=exec_crash).validate_task_with_harbor(
        db_session, task, repo_record, impl
    )
    assert val_crash.overall_state == ValidationState.ENVIRONMENT_CRASH.value
    assert val_crash.environment_crash is True
    assert val_crash.harbor_nop_reward is None

    # 4. Flaky oracle (1.0 then 0.0) -> FAILED & is_flaky=True
    oracle_calls = 0

    def exec_flaky(cmd: list[str], out_dir: Path) -> HarborCommandOutput:
        nonlocal oracle_calls
        agent = cmd[cmd.index("-a") + 1]
        if agent == "nop":
            _write_harbor_job_result(out_dir, reward=0.0)
        else:
            oracle_calls += 1
            _write_harbor_job_result(out_dir, reward=1.0 if oracle_calls == 1 else 0.0)
        return HarborCommandOutput(exit_code=0, stdout="flaky", stderr="", duration_seconds=0.2, out_dir=out_dir)

    val_flaky = HarborValidationRunner(executor=exec_flaky).validate_task_with_harbor(
        db_session, task, repo_record, impl
    )
    assert val_flaky.overall_state == ValidationState.FAILED.value
    assert val_flaky.is_flaky is True
