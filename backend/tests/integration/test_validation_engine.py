import subprocess
import sys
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
from app.services.validation.engine import ValidationEngine
from app.services.validation.sandbox import SandboxExecutionResult


class _SimulatedContainerRunner:
    """Test double simulating isolated container test execution inside temporary workspace."""

    def run_in_sandbox(
        self,
        workspace_path: Path,
        command: list[str],
        image: str,
        timeout_seconds: int | None = None,
    ) -> SandboxExecutionResult:
        # Execute pytest via current Python interpreter inside the temporary workspace only
        target_args = command[1:] if command[0] == "pytest" else command[3:]
        proc = subprocess.run(
            [sys.executable, "-m", "pytest", "-q", *target_args],
            cwd=str(workspace_path),
            capture_output=True,
            text=True,
            timeout=15,
            check=False,
        )
        return SandboxExecutionResult(
            executed=True,
            blocked_reason=None,
            exit_code=proc.returncode,
            duration_seconds=0.12,
            stdout=proc.stdout,
            stderr=proc.stderr,
        )


def _setup_calc_repo(repo_dir: Path) -> None:
    repo = Repo.init(repo_dir)
    with repo.config_writer() as cw:
        cw.set_value("user", "name", "TaskForge Test")
        cw.set_value("user", "email", "test@taskforge.local")
    (repo_dir / "pyproject.toml").write_text(
        '[project]\nname = "calc"\n[tool.pytest.ini_options]\ntestpaths=["tests"]\n', encoding="utf-8"
    )
    (repo_dir / "calc.py").write_text("def add(a: int, b: int) -> int:\n    return a + b\n", encoding="utf-8")
    (repo_dir / "tests").mkdir()
    (repo_dir / "tests" / "test_calc.py").write_text(
        "from calc import add\ndef test_add():\n    assert add(1, 2) == 3\n", encoding="utf-8"
    )
    repo.index.add(["pyproject.toml", "calc.py", "tests/test_calc.py"])
    repo.index.commit("Initial calc")


def test_validation_engine_passed_incomplete_and_not_fail_to_pass(db_session, tmp_path: Path) -> None:
    user = User(
        id=uuid.uuid4(),
        email="val@example.com",
        full_name="Validator",
        hashed_password="hash",
        role="engineer",
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()

    upstream = tmp_path / "calc_repo"
    upstream.mkdir()
    _setup_calc_repo(upstream)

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
        payload=TaskGenerateRequest(repository_id=repo_record.id, custom_title="Add multiply", mode="static"),
    )
    review_task(db_session, task, TaskReviewRequest(decision="approve"))

    agent = ReferenceImplementationAgent(repo_service=repo_service)
    engine = ValidationEngine(sandbox=_SimulatedContainerRunner(), repo_service=repo_service)

    # 1. Valid fail-to-pass implementation + tests -> PASSED
    impl_ok = agent.implement_task(
        db_session,
        task=task,
        repository=repo_record,
        payload=ImplementTaskRequest(
            manual_edits=[
                FileEditSpec(
                    file_path="calc.py",
                    content="def add(a: int, b: int) -> int:\n    return a + b\n\ndef multiply(a: int, b: int) -> int:\n    return a * b\n",
                )
            ],
            manual_test_edits=[
                FileEditSpec(
                    file_path="tests/test_multiply.py",
                    content="from calc import multiply\ndef test_multiply():\n    assert multiply(3, 5) == 15\n",
                )
            ],
        ),
    )
    val_ok = engine.run_validation(db_session, task=task, repository=repo_record, implementation=impl_ok)
    assert val_ok.overall_state == ValidationState.PASSED.value
    assert val_ok.baseline_results["status"] == "PASSED"
    assert val_ok.feature_results["status"] == "PASSED"
    assert val_ok.feature_results["fail_to_pass_verified"] is True
    assert val_ok.regression_results["status"] == "PASSED"
    assert val_ok.mutation_results is None
    assert task.status == TaskStatus.VALIDATED.value
    raw_log = engine.read_raw_log(val_ok)
    assert "STAGE 1: BASELINE" in raw_log
    assert "STAGE 4: FULL REGRESSION SUITE" in raw_log

    # 2. Implementation without feature tests -> INCOMPLETE
    impl_no_tests = agent.implement_task(
        db_session,
        task=task,
        repository=repo_record,
        payload=ImplementTaskRequest(
            manual_edits=[
                FileEditSpec(
                    file_path="calc.py",
                    content="def add(a: int, b: int) -> int:\n    return a + b\n",
                )
            ],
            generate_tests=False,
        ),
    )
    val_inc = engine.run_validation(db_session, task=task, repository=repo_record, implementation=impl_no_tests)
    assert val_inc.overall_state == ValidationState.INCOMPLETE.value

    # 3. Feature test that passes before implementation -> FAILED
    impl_trivial = agent.implement_task(
        db_session,
        task=task,
        repository=repo_record,
        payload=ImplementTaskRequest(
            manual_edits=[
                FileEditSpec(
                    file_path="calc.py",
                    content="def add(a: int, b: int) -> int:\n    return a + b\n\ndef noop():\n    return None\n",
                )
            ],
            manual_test_edits=[
                FileEditSpec(
                    file_path="tests/test_trivial.py",
                    content="from calc import add\ndef test_existing_add():\n    assert add(2, 2) == 4\n",
                )
            ],
        ),
    )
    val_trivial = engine.run_validation(db_session, task=task, repository=repo_record, implementation=impl_trivial)
    assert val_trivial.overall_state == ValidationState.FAILED.value
    assert "BEFORE applying" in (val_trivial.error_summary or "")


def test_validation_api_blocks_when_docker_absent(client, db_session, tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr("app.services.validation.sandbox.shutil.which", lambda _name: None)

    signup = client.post(
        "/api/v1/auth/register",
        json={
            "email": "valapi@example.com",
            "full_name": "Val API",
            "password": "StrongValPassword123!",
        },
    )
    token = signup.json()["access_token"]
    user_id = uuid.UUID(signup.json()["user"]["id"])
    headers = {"Authorization": f"Bearer {token}"}

    upstream = tmp_path / "api_calc"
    upstream.mkdir()
    _setup_calc_repo(upstream)

    owner = db_session.get(User, user_id)
    assert owner is not None
    repo_record = RepoIngestionService().ingest_repository(
        db_session,
        owner_id=owner.id,
        payload=RepositoryIngestRequest(github_url="https://github.com/pallets/click"),
        clone_source_override=str(upstream),
    )
    client.post(f"/api/v1/repositories/{repo_record.id}/analyze", headers=headers)
    gen = client.post(
        "/api/v1/tasks/generate",
        headers=headers,
        json={"repository_id": str(repo_record.id), "mode": "static"},
    )
    task_id = gen.json()["id"]
    client.post(
        f"/api/v1/tasks/{task_id}/implement",
        headers=headers,
        json={
            "manual_edits": [{"file_path": "calc.py", "content": "def add(a, b):\n    return a + b\n"}],
            "manual_test_edits": [{"file_path": "tests/test_new.py", "content": "def test_x():\n    assert True\n"}],
        },
    )

    val_res = client.post(f"/api/v1/tasks/{task_id}/validate", headers=headers, json={})
    assert val_res.status_code == 201
    val_data = val_res.json()
    assert val_data["overall_state"] == "BLOCKED"
    assert val_data["mutation_results"] is None
    assert val_data["has_raw_log"] is True

    log_res = client.get(f"/api/v1/validations/{val_data['id']}/log", headers=headers)
    assert log_res.status_code == 200
    assert "Docker" in log_res.json()["content"]
