import uuid
from pathlib import Path

import pytest
from alembic.config import Config
from git import Repo

from alembic import command
from app.core.config import get_settings
from app.db.models.repository import RepositoryStatus
from app.db.models.user import User
from app.schemas.repository import RepositoryIngestRequest
from app.services.repo_service import RepoIngestionService, safe_resolve_under


def _create_sample_git_repo(repo_dir: Path) -> tuple[str, str]:
    repo = Repo.init(repo_dir)
    with repo.config_writer() as cw:
        cw.set_value("user", "name", "TaskForge Test")
        cw.set_value("user", "email", "test@taskforge.local")

    (repo_dir / "pyproject.toml").write_text('[project]\nname = "sample"\n', encoding="utf-8")
    (repo_dir / "app.py").write_text("def add(a: int, b: int) -> int:\n    return a + b\n", encoding="utf-8")
    (repo_dir / "tests").mkdir()
    (repo_dir / "tests" / "test_app.py").write_text(
        "from app import add\ndef test_add():\n    assert add(1, 2) == 3\n", encoding="utf-8"
    )
    repo.index.add(["pyproject.toml", "app.py", "tests/test_app.py"])
    c1 = repo.index.commit("Initial commit")

    repo.create_head("feature-branch")
    (repo_dir / "extra.ts").write_text("export const version = 1;\n", encoding="utf-8")
    repo.index.add(["extra.ts"])
    c2 = repo.index.commit("Second commit on default branch")
    return c1.hexsha, c2.hexsha


def test_repo_ingestion_snapshot_immutability_and_working_copy(db_session, tmp_path: Path) -> None:
    source_repo = tmp_path / "upstream_repo"
    source_repo.mkdir()
    commit_one_sha, commit_two_sha = _create_sample_git_repo(source_repo)

    user = User(
        id=uuid.uuid4(),
        email="owner@example.com",
        full_name="Repo Owner",
        hashed_password="hash",
        role="engineer",
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()

    service = RepoIngestionService()
    payload = RepositoryIngestRequest(
        github_url="https://github.com/pallets/click",
        requested_ref=commit_one_sha,
    )
    record = service.ingest_repository(
        db_session,
        owner_id=user.id,
        payload=payload,
        clone_source_override=str(source_repo),
    )

    assert record.status == RepositoryStatus.READY.value
    assert record.resolved_commit_sha == commit_one_sha
    assert record.resolved_commit_sha != commit_two_sha
    assert record.file_count >= 3
    assert record.languages.get("Python") == 2
    assert "pyproject.toml" in record.detected_metadata["manifests"]
    assert record.detected_metadata["has_tests_dir"] is True

    # Verify immutable snapshot exists and working copy can be modified without affecting snapshot
    snapshot_path = safe_resolve_under(get_settings().snapshots_dir, record.snapshot_key)
    assert snapshot_path.exists()
    assert not (snapshot_path / "extra.ts").exists()

    with pytest.raises(PermissionError):
        (snapshot_path / "app.py").write_text("mutated", encoding="utf-8")

    work_dir = service.create_working_copy(record)
    (work_dir / "app.py").write_text("mutated in working copy", encoding="utf-8")
    assert "def add" in (snapshot_path / "app.py").read_text(encoding="utf-8")
    service.cleanup_working_copy(work_dir)
    assert not work_dir.exists()


def test_dashboard_empty_state_and_repo_api_negative_cases(client) -> None:
    signup = client.post(
        "/api/v1/auth/register",
        json={
            "email": "dev@example.com",
            "full_name": "Dev User",
            "password": "StrongDevPassword123!",
        },
    )
    token = signup.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Honest zero state from DB
    dash = client.get("/api/v1/dashboard/summary", headers=headers)
    assert dash.status_code == 200
    assert dash.json()["connected_repositories"] == 0
    assert dash.json()["generated_tasks"] == 0
    assert dash.json()["validated_tasks"] == 0

    # Invalid URL rejected before cloning
    bad_repo = client.post(
        "/api/v1/repositories",
        headers=headers,
        json={"github_url": "http://github.com/pallets/flask"},
    )
    assert bad_repo.status_code == 422

    # Missing repo returns 404
    missing = client.get(f"/api/v1/repositories/{uuid.uuid4()}", headers=headers)
    assert missing.status_code == 404


def test_alembic_upgrade_and_downgrade(temp_env: Path) -> None:
    backend_dir = Path(__file__).resolve().parents[2]
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    command.upgrade(cfg, "head")
    command.downgrade(cfg, "base")
    command.upgrade(cfg, "head")
