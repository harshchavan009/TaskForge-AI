import uuid
from pathlib import Path

from git import Repo

from app.db.models.user import User
from app.schemas.repository import RepositoryIngestRequest
from app.services.repo_service import RepoIngestionService


def _build_demo_repo(repo_dir: Path) -> str:
    repo = Repo.init(repo_dir)
    with repo.config_writer() as cw:
        cw.set_value("user", "name", "TaskForge Test")
        cw.set_value("user", "email", "test@taskforge.local")

    (repo_dir / "requirements.txt").write_text("fastapi==0.115.0\npytest==8.3.0\n", encoding="utf-8")
    (repo_dir / "service.py").write_text("def greet(name: str) -> str:\n    return f'hi {name}'\n", encoding="utf-8")
    (repo_dir / "api.py").write_text(
        "from fastapi import FastAPI\n"
        "from service import greet\n"
        "app = FastAPI()\n"
        "@app.get('/hello')\n"
        "def hello():\n"
        "    return {'msg': greet('world')}\n",
        encoding="utf-8",
    )
    (repo_dir / "tests").mkdir()
    (repo_dir / "tests" / "test_service.py").write_text(
        "from service import greet\ndef test_greet():\n    assert greet('x') == 'hi x'\n",
        encoding="utf-8",
    )
    repo.index.add(["requirements.txt", "service.py", "api.py", "tests/test_service.py"])
    commit = repo.index.commit("Initial FastAPI repo")
    return commit.hexsha


def test_analysis_endpoints_and_security_guards(client, db_session, tmp_path: Path) -> None:
    admin_signup = client.post(
        "/api/v1/auth/register",
        json={
            "email": "admin2@example.com",
            "full_name": "Admin User",
            "password": "StrongAdminPassword123!",
        },
    )
    admin_token = admin_signup.json()["access_token"]
    admin_id = uuid.UUID(admin_signup.json()["user"]["id"])
    headers = {"Authorization": f"Bearer {admin_token}"}

    upstream = tmp_path / "upstream_fastapi"
    upstream.mkdir()
    sha = _build_demo_repo(upstream)

    owner = db_session.get(User, admin_id)
    assert owner is not None
    repo_record = RepoIngestionService().ingest_repository(
        db_session,
        owner_id=owner.id,
        payload=RepositoryIngestRequest(github_url="https://github.com/pallets/click"),
        clone_source_override=str(upstream),
    )

    # Before analysis, GET returns 404
    pre = client.get(f"/api/v1/repositories/{repo_record.id}/analysis", headers=headers)
    assert pre.status_code == 404

    # Run analysis
    run_res = client.post(f"/api/v1/repositories/{repo_record.id}/analyze", headers=headers)
    assert run_res.status_code == 201
    data = run_res.json()
    assert data["commit_sha"] == sha
    assert "FastAPI" in data["frameworks"]
    assert "Pytest" in data["test_frameworks"]
    assert len(data["api_endpoints"]) == 1
    assert data["api_endpoints"][0]["path"] == "/hello"
    assert len(data["test_inventory"]) == 1
    assert (
        data["test_inventory"][0]["test_name"] == "test_square"
        or data["test_inventory"][0]["test_name"] == "test_greet"
    )
    assert any(
        e["source"] == "api.py" and e["target"] == "service.py" and e["is_internal"]
        for e in data["module_graph"]["edges"]
    )

    # Fetch stored analysis
    fetch_res = client.get(f"/api/v1/repositories/{repo_record.id}/analysis", headers=headers)
    assert fetch_res.status_code == 200
    assert fetch_res.json()["id"] == data["id"]

    # Read valid file from immutable snapshot
    file_res = client.get(
        f"/api/v1/repositories/{repo_record.id}/file",
        params={"path": "api.py"},
        headers=headers,
    )
    assert file_res.status_code == 200
    assert "def hello()" in file_res.json()["content"]

    # Path traversal blocked
    traversal = client.get(
        f"/api/v1/repositories/{repo_record.id}/file",
        params={"path": "../../etc/passwd"},
        headers=headers,
    )
    assert traversal.status_code == 400

    # Missing file returns 404
    missing = client.get(
        f"/api/v1/repositories/{repo_record.id}/file",
        params={"path": "does_not_exist.py"},
        headers=headers,
    )
    assert missing.status_code == 404
