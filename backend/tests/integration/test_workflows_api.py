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
from app.services.llm.adapter import ProviderIndependentLLMAdapter
from app.services.repo_service import RepoIngestionService
from app.services.validation.sandbox import SandboxExecutionResult
from app.services.workflows.orchestrator import PIPELINE_STAGES, WorkflowOrchestrator


class _FullPipelineMockLLM:
    def send(self, request: LLMRequest, model: str, timeout: float) -> tuple[str, TokenUsage]:
        prompt = request.messages[-1].content
        if "Propose up to" in prompt:
            payload = {
                "opportunities": [
                    {
                        "title": "Add subtract helper to math_mod.py",
                        "rationale": "math_mod.py only supports add(); adding subtract() creates a verifiable feature task.",
                        "target_files": ["math_mod.py"],
                        "score": 8.8,
                        "category": "core_module",
                    }
                ]
            }
        elif "Generate an unambiguous feature-development specification" in prompt:
            payload = {
                "title": "Implement subtract(a, b) in math_mod.py",
                "problem_statement": "Extend math_mod.py with subtract(a: int, b: int) -> int while keeping add() unchanged.",
                "requirements": [
                    {"id": "REQ-1", "description": "Add subtract(a, b) returning a - b.", "target_file": "math_mod.py"},
                    {"id": "REQ-2", "description": "Add unit tests for subtract().", "target_file": None},
                ],
                "acceptance_criteria": [
                    {"id": "AC-1", "criterion": "subtract(9, 4) returns 5.", "verification_type": "unit_test"},
                    {"id": "AC-2", "criterion": "Existing add tests pass.", "verification_type": "integration_test"},
                ],
            }
        elif "Author deterministic feature tests" in prompt:
            payload = {
                "test_edits": [
                    {
                        "file_path": "tests/test_sub.py",
                        "content": "from math_mod import subtract\ndef test_sub():\n    assert subtract(9, 4) == 5\n",
                    }
                ],
                "test_strategy_summary": "Added unit test verifying subtract(9, 4) == 5.",
            }
        else:
            payload = {
                "edits": [
                    {
                        "file_path": "math_mod.py",
                        "content": "def add(a: int, b: int) -> int:\n    return a + b\n\ndef subtract(a: int, b: int) -> int:\n    return a - b\n",
                    }
                ],
                "implementation_summary": "Added subtract(a, b) to math_mod.py.",
            }
        return json.dumps(payload), TokenUsage(prompt_tokens=50, completion_tokens=25, total_tokens=75)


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


def _setup_repo(repo_dir: Path) -> None:
    repo = Repo.init(repo_dir)
    with repo.config_writer() as cw:
        cw.set_value("user", "name", "Test")
        cw.set_value("user", "email", "t@t.local")
    (repo_dir / "pyproject.toml").write_text(
        '[project]\nname="m"\n[tool.pytest.ini_options]\ntestpaths=["tests"]\n', encoding="utf-8"
    )
    (repo_dir / "math_mod.py").write_text("def add(a: int, b: int) -> int:\n    return a + b\n", encoding="utf-8")
    (repo_dir / "tests").mkdir()
    (repo_dir / "tests" / "test_add.py").write_text(
        "from math_mod import add\ndef test_add():\n    assert add(2, 2) == 4\n", encoding="utf-8"
    )
    repo.index.add(["pyproject.toml", "math_mod.py", "tests/test_add.py"])
    repo.index.commit("Init")


def test_langgraph_eight_stage_pipeline_and_sse(client, db_session, tmp_path: Path, monkeypatch) -> None:
    signup = client.post(
        "/api/v1/auth/register",
        json={
            "email": "wf@example.com",
            "full_name": "Workflow Runner",
            "password": "StrongWorkflowPassword123!",
        },
    )
    token = signup.json()["access_token"]
    user_id = uuid.UUID(signup.json()["user"]["id"])
    headers = {"Authorization": f"Bearer {token}"}

    upstream = tmp_path / "wf_repo"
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

    adapter = ProviderIndependentLLMAdapter(
        settings=get_settings(),
        transports={LLMProvider.OPENAI: _FullPipelineMockLLM()},
    )
    orch = WorkflowOrchestrator(llm_adapter=adapter, sandbox=_SimContainerRunner())
    monkeypatch.setattr("app.api.routes.workflows.WorkflowOrchestrator", lambda: orch)

    res = client.post(
        "/api/v1/workflows/run?run_sync=true",
        headers=headers,
        json={
            "repository_id": str(repo_record.id),
            "mode": "llm",
            "provider": "openai",
            "run_mutation_testing": True,
            "auto_export": True,
        },
    )
    assert res.status_code == 201
    wf = res.json()
    assert wf["status"] == "completed"
    assert [s["name"] for s in wf["stages"]] == PIPELINE_STAGES
    assert all(s["status"] == "completed" for s in wf["stages"])
    assert wf["token_usage"]["total_tokens"] > 0
    assert wf["task_id"] is not None

    # Stream SSE events for completed workflow
    sse = client.get(f"/api/v1/workflows/{wf['id']}/events", headers=headers)
    assert sse.status_code == 200
    assert "text/event-stream" in sse.headers["content-type"]
    assert "event: log" in sse.text
    assert "event: status" in sse.text
    assert "event: done" in sse.text

    # List exports confirms auto_export produced a valid package
    exports = client.get("/api/v1/exports", headers=headers).json()
    assert len(exports) == 1
    assert exports[0]["package_valid"] is True
