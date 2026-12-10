import json
import subprocess
import sys
import uuid
from pathlib import Path

from git import Repo

from app.core.config import get_settings
from app.db.models.user import User
from app.schemas.llm import LLMProvider, LLMRequest, TokenUsage
from app.schemas.repository import RepositoryIngestRequest
from app.services.benchmark.runner import BenchmarkService
from app.services.llm.adapter import ProviderIndependentLLMAdapter
from app.services.repo_service import RepoIngestionService
from app.services.validation.sandbox import SandboxExecutionResult


def _setup_repo(repo_dir: Path) -> None:
    repo = Repo.init(repo_dir)
    with repo.config_writer() as cw:
        cw.set_value("user", "name", "Test")
        cw.set_value("user", "email", "t@t.local")
    (repo_dir / "pyproject.toml").write_text(
        '[project]\nname="b"\n[tool.pytest.ini_options]\ntestpaths=["tests"]\n', encoding="utf-8"
    )
    (repo_dir / "math_core.py").write_text("def add(a: int, b: int) -> int:\n    return a + b\n", encoding="utf-8")
    (repo_dir / "tests").mkdir()
    (repo_dir / "tests" / "test_add.py").write_text(
        "from math_core import add\ndef test_add():\n    assert add(1, 2) == 3\n", encoding="utf-8"
    )
    repo.index.add(["pyproject.toml", "math_core.py", "tests/test_add.py"])
    repo.index.commit("Init")


class _SimContainerRunner:
    def run_in_sandbox(self, workspace_path: Path, command: list[str], image: str, timeout_seconds: int | None = None):
        target_args = command[1:] if command[0] == "pytest" else command[3:]
        proc = subprocess.run(
            [sys.executable, "-m", "pytest", "-q", *target_args],
            cwd=str(workspace_path),
            capture_output=True,
            text=True,
            check=False,
        )
        return SandboxExecutionResult(
            executed=True,
            blocked_reason=None,
            exit_code=proc.returncode,
            duration_seconds=0.05,
            stdout=proc.stdout,
            stderr=proc.stderr,
        )


def test_benchmark_runner_and_leaderboard_api(client, db_session, tmp_path: Path, monkeypatch) -> None:
    signup = client.post(
        "/api/v1/auth/register",
        json={
            "email": "bench@example.com",
            "full_name": "Bench User",
            "password": "StrongBenchPassword123!",
        },
    )
    token = signup.json()["access_token"]
    user_id = uuid.UUID(signup.json()["user"]["id"])
    headers = {"Authorization": f"Bearer {token}"}

    upstream = tmp_path / "bench_repo"
    upstream.mkdir()
    _setup_repo(upstream)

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

    # Unvalidated task cannot be benchmarked -> 409
    pre_bench = client.post(
        "/api/v1/benchmarks/run",
        headers=headers,
        json={
            "task_id": task_id,
            "agent_name": "alpha",
            "model_name": "gpt-4o-mini",
            "manual_candidate_edits": [{"file_path": "math_core.py", "content": "pass"}],
        },
    )
    assert pre_bench.status_code == 409

    # Implement and validate task
    client.post(
        f"/api/v1/tasks/{task_id}/implement",
        headers=headers,
        json={
            "manual_edits": [
                {
                    "file_path": "math_core.py",
                    "content": "def add(a: int, b: int) -> int:\n    return a + b\n\ndef square(x: int) -> int:\n    return x * x\n",
                }
            ],
            "manual_test_edits": [
                {
                    "file_path": "tests/test_square.py",
                    "content": "from math_core import square\ndef test_square():\n    assert square(5) == 25\n",
                }
            ],
        },
    )

    monkeypatch.setattr(
        "app.api.routes.validations.ValidationEngine",
        lambda: __import__("app.services.validation.engine", fromlist=["ValidationEngine"]).ValidationEngine(
            sandbox=_SimContainerRunner()
        ),
    )
    val_res = client.post(f"/api/v1/tasks/{task_id}/validate", headers=headers, json={})
    assert val_res.json()["overall_state"] == "PASSED"

    # Configure BenchmarkService with mock LLM transport + simulated container
    class _PassFailCandidateLLM:
        def __init__(self, should_pass: bool) -> None:
            self._should_pass = should_pass

        def send(self, request: LLMRequest, model: str, timeout: float) -> tuple[str, TokenUsage]:
            code = (
                "def add(a: int, b: int) -> int:\n    return a + b\n\ndef square(x: int) -> int:\n    return x * x\n"
                if self._should_pass
                else "def add(a: int, b: int) -> int:\n    return a + b\n\ndef square(x: int) -> int:\n    return x + 1\n"
            )
            return json.dumps({"edits": [{"file_path": "math_core.py", "content": code}]}), TokenUsage(
                prompt_tokens=30, completion_tokens=20, total_tokens=50
            )

    pass_service = BenchmarkService(
        llm_adapter=ProviderIndependentLLMAdapter(
            settings=get_settings(),
            transports={LLMProvider.OPENAI: _PassFailCandidateLLM(True)},
        ),
        sandbox=_SimContainerRunner(),
    )
    monkeypatch.setattr("app.api.routes.benchmarks.BenchmarkService", lambda: pass_service)
    run1 = client.post(
        "/api/v1/benchmarks/run",
        headers=headers,
        json={"task_id": task_id, "agent_name": "swe-alpha", "provider": "openai", "model_name": "gpt-4o-mini"},
    )
    assert run1.status_code == 201
    assert run1.json()["passed"] is True
    assert run1.json()["failure_category"] is None

    fail_service = BenchmarkService(
        llm_adapter=ProviderIndependentLLMAdapter(
            settings=get_settings(),
            transports={LLMProvider.OPENAI: _PassFailCandidateLLM(False)},
        ),
        sandbox=_SimContainerRunner(),
    )
    monkeypatch.setattr("app.api.routes.benchmarks.BenchmarkService", lambda: fail_service)
    run2 = client.post(
        "/api/v1/benchmarks/run",
        headers=headers,
        json={"task_id": task_id, "agent_name": "swe-alpha", "provider": "openai", "model_name": "gpt-4o-mini"},
    )
    assert run2.status_code == 201
    assert run2.json()["passed"] is False
    assert run2.json()["failure_category"] == "test_suite_failure"

    board = client.get("/api/v1/benchmarks/leaderboard", headers=headers).json()
    assert len(board) == 1
    assert board[0]["agent_name"] == "swe-alpha"
    assert board[0]["total_runs"] == 2
    assert board[0]["passed_runs"] == 1
    assert board[0]["pass_rate_percent"] == 50.0
    assert board[0]["failure_categories"]["test_suite_failure"] == 1

    log_res = client.get(f"/api/v1/benchmarks/{run1.json()['id']}/log", headers=headers)
    assert log_res.status_code == 200
    assert "swe-alpha" in log_res.json()["content"]
