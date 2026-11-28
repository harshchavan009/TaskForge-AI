import json
from pathlib import Path
import uuid

from git import Repo

from app.core.config import get_settings
from app.db.models.user import User
from app.schemas.implementation import ImplementTaskRequest
from app.schemas.llm import LLMProvider, LLMRequest, TokenUsage
from app.schemas.repository import RepositoryIngestRequest
from app.schemas.task import TaskGenerateRequest, TaskReviewRequest
from app.services.analysis.analyzer import RepoAnalysisService
from app.services.implementation.implementer import ReferenceImplementationAgent
from app.services.llm.adapter import ProviderIndependentLLMAdapter
from app.services.repo_service import RepoIngestionService, safe_resolve_under
from app.services.tasks.task_service import generate_task, review_task


class _DualAgentMockTransport:
    def send(self, request: LLMRequest, model: str, timeout: float) -> tuple[str, TokenUsage]:
        prompt = request.messages[-1].content
        if "Author deterministic feature tests" in prompt:
            payload = {
                "test_edits": [
                    {
                        "file_path": "tests/test_subtract.py",
                        "content": (
                            "from math_ops import subtract\n\n"
                            "def test_subtract():\n"
                            "    assert subtract(10, 4) == 6\n"
                        ),
                    }
                ],
                "test_strategy_summary": "Added deterministic unit test verifying subtract(10, 4) == 6.",
            }
        else:
            payload = {
                "edits": [
                    {
                        "file_path": "math_ops.py",
                        "content": (
                            "def add(a: int, b: int) -> int:\n    return a + b\n\n"
                            "def subtract(a: int, b: int) -> int:\n    return a - b\n"
                        ),
                    }
                ],
                "implementation_summary": "Implemented typed subtract(a, b) function in math_ops.py.",
            }
        return json.dumps(payload), TokenUsage(prompt_tokens=80, completion_tokens=40, total_tokens=120)


def _init_math_repo(repo_dir: Path) -> str:
    repo = Repo.init(repo_dir)
    with repo.config_writer() as cw:
        cw.set_value("user", "name", "TaskForge Test")
        cw.set_value("user", "email", "test@taskforge.local")
    (repo_dir / "pyproject.toml").write_text('[project]\nname = "mathlib"\n[tool.pytest.ini_options]\ntestpaths=["tests"]\n', encoding="utf-8")
    (repo_dir / "math_ops.py").write_text("def add(a: int, b: int) -> int:\n    return a + b\n", encoding="utf-8")
    (repo_dir / "tests").mkdir()
    (repo_dir / "tests" / "test_add.py").write_text("from math_ops import add\ndef test_add():\n    assert add(2, 3) == 5\n", encoding="utf-8")
    repo.index.add(["pyproject.toml", "math_ops.py", "tests/test_add.py"])
    return repo.index.commit("Initial math repo").hexsha


def test_agentic_reference_implementation_and_immutable_snapshot(db_session, tmp_path: Path) -> None:
    user = User(
        id=uuid.uuid4(),
        email="impl@example.com",
        full_name="Impl Engineer",
        hashed_password="hash",
        role="engineer",
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()

    upstream = tmp_path / "math_upstream"
    upstream.mkdir()
    _init_math_repo(upstream)

    repo_service = RepoIngestionService()
    repo_record = repo_service.ingest_repository(
        db_session,
        owner_id=user.id,
        payload=RepositoryIngestRequest(github_url="https://github.com/example/mathlib"),
        clone_source_override=str(upstream),
    )
    RepoAnalysisService().analyze_repository(db_session, repo_record)

    task = generate_task(
        db_session,
        repository=repo_record,
        created_by_id=user.id,
        payload=TaskGenerateRequest(
            repository_id=repo_record.id,
            custom_title="Add subtract helper to math_ops.py",
            mode="static",
        ),
    )
    review_task(db_session, task, TaskReviewRequest(decision="approve", review_notes="Approved"))

    adapter = ProviderIndependentLLMAdapter(
        settings=get_settings(),
        transports={LLMProvider.OPENAI: _DualAgentMockTransport()},
    )
    agent = ReferenceImplementationAgent(llm_adapter=adapter, repo_service=repo_service)
    impl = agent.implement_task(
        db_session,
        task=task,
        repository=repo_record,
        payload=ImplementTaskRequest(provider="openai", generate_tests=True),
    )

    assert impl.changed_files == ["math_ops.py"]
    assert impl.test_files == ["tests/test_subtract.py"]
    assert "+def subtract" in impl.patch_diff
    assert "+def test_subtract" in impl.test_patch_diff
    assert impl.review_warnings == []

    # Verify immutable snapshot was never modified
    snapshot_path = safe_resolve_under(get_settings().snapshots_dir, repo_record.snapshot_key)
    assert "subtract" not in (snapshot_path / "math_ops.py").read_text(encoding="utf-8")
    assert not (snapshot_path / "tests" / "test_subtract.py").exists()


def test_implementations_api_manual_and_negative_cases(client, db_session, tmp_path: Path) -> None:
    signup = client.post(
        "/api/v1/auth/register",
        json={
            "email": "implapi@example.com",
            "full_name": "Impl API User",
            "password": "StrongImplPassword123!",
        },
    )
    token = signup.json()["access_token"]
    user_id = uuid.UUID(signup.json()["user"]["id"])
    headers = {"Authorization": f"Bearer {token}"}

    upstream = tmp_path / "api_math"
    upstream.mkdir()
    _init_math_repo(upstream)

    owner = db_session.get(User, user_id)
    assert owner is not None
    repo_record = RepoIngestionService().ingest_repository(
        db_session,
        owner_id=owner.id,
        payload=RepositoryIngestRequest(github_url="https://github.com/example/api-math"),
        clone_source_override=str(upstream),
    )
    client.post(f"/api/v1/repositories/{repo_record.id}/analyze", headers=headers)

    gen = client.post(
        "/api/v1/tasks/generate",
        headers=headers,
        json={"repository_id": str(repo_record.id), "mode": "static"},
    )
    task_id = gen.json()["id"]

    # Calling agent without API key fails honestly with 400
    no_key_res = client.post(
        f"/api/v1/tasks/{task_id}/implement",
        headers=headers,
        json={"provider": "openai", "generate_tests": True},
    )
    assert no_key_res.status_code == 400

    # Manual edit produces real unified diff
    manual_res = client.post(
        f"/api/v1/tasks/{task_id}/implement",
        headers=headers,
        json={
            "manual_edits": [
                {
                    "file_path": "math_ops.py",
                    "content": "def add(a: int, b: int) -> int:\n    return a + b\n\ndef mul(a: int, b: int) -> int:\n    return a * b\n",
                }
            ],
            "manual_test_edits": [
                {
                    "file_path": "tests/test_mul.py",
                    "content": "from math_ops import mul\ndef test_mul():\n    assert mul(3, 4) == 12\n",
                }
            ],
            "manual_summary": "Added mul() and unit test.",
        },
    )
    assert manual_res.status_code == 201
    impl_data = manual_res.json()
    assert impl_data["changed_files"] == ["math_ops.py"]
    assert impl_data["test_files"] == ["tests/test_mul.py"]
    assert "+def mul" in impl_data["patch_diff"]

    # List and retrieve
    list_res = client.get(f"/api/v1/tasks/{task_id}/implementations", headers=headers)
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1

    get_res = client.get(f"/api/v1/implementations/{impl_data['id']}", headers=headers)
    assert get_res.status_code == 200
    assert get_res.json()["id"] == impl_data["id"]

    # Reject path traversal in manual_edits
    traversal_res = client.post(
        f"/api/v1/tasks/{task_id}/implement",
        headers=headers,
        json={
            "manual_edits": [{"file_path": "../../etc/passwd", "content": "hacked"}],
        },
    )
    assert traversal_res.status_code == 400
