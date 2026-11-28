from pathlib import Path
import uuid

from git import Repo

from app.db.models.user import User
from app.schemas.repository import RepositoryIngestRequest
from app.services.repo_service import RepoIngestionService


def _create_repo(repo_dir: Path) -> str:
    repo = Repo.init(repo_dir)
    with repo.config_writer() as cw:
        cw.set_value("user", "name", "TaskForge Test")
        cw.set_value("user", "email", "test@taskforge.local")
    (repo_dir / "requirements.txt").write_text("fastapi==0.115.0\npytest==8.3.0\n", encoding="utf-8")
    (repo_dir / "items.py").write_text(
        "from fastapi import APIRouter\n"
        "router = APIRouter(prefix='/items')\n"
        "@router.get('')\n"
        "def list_items():\n"
        "    return []\n",
        encoding="utf-8",
    )
    (repo_dir / "engine.py").write_text(
        "def compute(x: int) -> int:\n    return x * 2\n"
        "def normalize(val: str) -> str:\n    return val.strip().lower()\n",
        encoding="utf-8",
    )
    repo.index.add(["requirements.txt", "items.py", "engine.py"])
    return repo.index.commit("Initial commit").hexsha


def test_task_studio_discovery_generation_edit_and_review(client, db_session, tmp_path: Path) -> None:
    signup = client.post(
        "/api/v1/auth/register",
        json={
            "email": "studio@example.com",
            "full_name": "Studio User",
            "password": "StrongStudioPassword123!",
        },
    )
    token = signup.json()["access_token"]
    user_id = uuid.UUID(signup.json()["user"]["id"])
    headers = {"Authorization": f"Bearer {token}"}

    upstream = tmp_path / "studio_repo"
    upstream.mkdir()
    sha = _create_repo(upstream)

    owner = db_session.get(User, user_id)
    assert owner is not None
    repo_record = RepoIngestionService().ingest_repository(
        db_session,
        owner_id=owner.id,
        payload=RepositoryIngestRequest(github_url="https://github.com/example/studio-app"),
        clone_source_override=str(upstream),
    )

    # Analyze first
    analyze_res = client.post(f"/api/v1/repositories/{repo_record.id}/analyze", headers=headers)
    assert analyze_res.status_code == 201

    # Explicit LLM mode without configured key fails cleanly
    llm_missing = client.post(
        f"/api/v1/repositories/{repo_record.id}/opportunities/discover",
        headers=headers,
        json={"mode": "llm", "provider": "openai"},
    )
    assert llm_missing.status_code == 400

    # Auto mode discovers grounded opportunities from static analysis
    discover_res = client.post(
        f"/api/v1/repositories/{repo_record.id}/opportunities/discover",
        headers=headers,
        json={"mode": "auto", "max_opportunities": 3},
    )
    assert discover_res.status_code == 201
    opportunities = discover_res.json()
    assert len(opportunities) >= 2
    picked_opp = opportunities[0]

    # Generate task specification
    gen_res = client.post(
        "/api/v1/tasks/generate",
        headers=headers,
        json={
            "repository_id": str(repo_record.id),
            "opportunity_id": picked_opp["id"],
            "mode": "auto",
            "constraints": {
                "difficulty": "medium",
                "max_files": 3,
                "require_regression_tests": True,
                "preserve_public_api": True,
                "custom_instructions": "Return 400 on negative limit.",
            },
        },
    )
    assert gen_res.status_code == 201
    task = gen_res.json()
    assert task["starting_commit_sha"] == sha
    assert task["status"] == "draft"
    assert len(task["requirements"]) >= 2
    assert len(task["acceptance_criteria"]) >= 2
    assert task["duplicate_check"]["is_potential_duplicate"] is False

    # Edit task and verify duplicate check refreshes
    patch_res = client.patch(
        f"/api/v1/tasks/{task['id']}",
        headers=headers,
        json={"title": "Add validated limit/offset pagination to items.py"},
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["title"] == "Add validated limit/offset pagination to items.py"

    # Generate a second task with identical custom title -> triggers duplicate flag
    gen_dup = client.post(
        "/api/v1/tasks/generate",
        headers=headers,
        json={
            "repository_id": str(repo_record.id),
            "opportunity_id": picked_opp["id"],
            "custom_title": "Add validated limit/offset pagination to items.py",
            "mode": "auto",
        },
    )
    assert gen_dup.status_code == 201
    assert gen_dup.json()["duplicate_check"]["is_potential_duplicate"] is True

    # Approve first task
    approve_res = client.post(
        f"/api/v1/tasks/{task['id']}/review",
        headers=headers,
        json={"decision": "approve", "review_notes": "Scoped and verifiable."},
    )
    assert approve_res.status_code == 200
    assert approve_res.json()["status"] == "approved"

    # Reject second task
    reject_res = client.post(
        f"/api/v1/tasks/{gen_dup.json()['id']}/review",
        headers=headers,
        json={"decision": "reject", "review_notes": "Duplicate of approved task."},
    )
    assert reject_res.status_code == 200
    assert reject_res.json()["status"] == "rejected"

    # Dashboard summary reflects real generated task count
    dash = client.get("/api/v1/dashboard/summary", headers=headers)
    assert dash.status_code == 200
    assert dash.json()["generated_tasks"] == 2
