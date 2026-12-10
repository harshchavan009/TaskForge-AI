import hashlib
import io
import uuid
import zipfile
from pathlib import Path

from git import Repo

from app.db.models.user import User
from app.schemas.repository import RepositoryIngestRequest
from app.services.repo_service import RepoIngestionService
from app.services.validation.sandbox import SandboxExecutionResult


def _setup_repo(repo_dir: Path) -> None:
    repo = Repo.init(repo_dir)
    with repo.config_writer() as cw:
        cw.set_value("user", "name", "TaskForge Test")
        cw.set_value("user", "email", "test@taskforge.local")
    (repo_dir / "pyproject.toml").write_text(
        '[project]\nname = "demo"\n[tool.pytest.ini_options]\ntestpaths=["tests"]\n', encoding="utf-8"
    )
    (repo_dir / "mod.py").write_text("def double(x: int) -> int:\n    return x * 2\n", encoding="utf-8")
    (repo_dir / "tests").mkdir()
    (repo_dir / "tests" / "test_mod.py").write_text(
        "from mod import double\ndef test_double():\n    assert double(3) == 6\n", encoding="utf-8"
    )
    repo.index.add(["pyproject.toml", "mod.py", "tests/test_mod.py"])
    repo.index.commit("Init")


def test_export_blocks_incomplete_then_packages_and_downloads_zip(
    client, db_session, tmp_path: Path, monkeypatch
) -> None:
    signup = client.post(
        "/api/v1/auth/register",
        json={
            "email": "exp@example.com",
            "full_name": "Export User",
            "password": "StrongExportPassword123!",
        },
    )
    token = signup.json()["access_token"]
    user_id = uuid.UUID(signup.json()["user"]["id"])
    headers = {"Authorization": f"Bearer {token}"}

    upstream = tmp_path / "exp_repo"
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

    # 1. Incomplete preview & blocked export before implementation + validation
    pre_incomplete = client.get(f"/api/v1/tasks/{task_id}/export-preview", headers=headers)
    assert pre_incomplete.status_code == 200
    assert pre_incomplete.json()["package_valid"] is False
    assert "reference_implementation" in pre_incomplete.json()["missing_fields"]
    assert "validation_run" in pre_incomplete.json()["missing_fields"]

    blocked_export = client.post(f"/api/v1/tasks/{task_id}/export", headers=headers, json={})
    assert blocked_export.status_code == 422

    # 2. Apply manual implementation + tests
    client.post(
        f"/api/v1/tasks/{task_id}/implement",
        headers=headers,
        json={
            "manual_edits": [
                {
                    "file_path": "mod.py",
                    "content": "def double(x: int) -> int:\n    return x * 2\n\ndef triple(x: int) -> int:\n    return x * 3\n",
                }
            ],
            "manual_test_edits": [
                {
                    "file_path": "tests/test_triple.py",
                    "content": "from mod import triple\ndef test_triple():\n    assert triple(4) == 12\n",
                }
            ],
        },
    )

    # 3. Simulate passing isolated validation
    import subprocess
    import sys

    class _SimRunner:
        def run_in_sandbox(
            self, workspace_path: Path, command: list[str], image: str, timeout_seconds: int | None = None
        ):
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
                duration_seconds=0.1,
                stdout=proc.stdout,
                stderr=proc.stderr,
            )

    monkeypatch.setattr(
        "app.api.routes.validations.ValidationEngine",
        lambda: __import__("app.services.validation.engine", fromlist=["ValidationEngine"]).ValidationEngine(
            sandbox=_SimRunner()
        ),
    )
    val_res = client.post(f"/api/v1/tasks/{task_id}/validate", headers=headers, json={})
    assert val_res.status_code == 201
    assert val_res.json()["overall_state"] == "PASSED"

    # 4. Preview now valid with Harbor 0.25.0 package structure
    pre_valid = client.get(f"/api/v1/tasks/{task_id}/export-preview", headers=headers)
    assert pre_valid.status_code == 200
    pre_data = pre_valid.json()
    assert pre_data["missing_fields"] == []
    assert pre_data["package_valid"] is True
    assert pre_data["adapter_name"] == "harbor-0.25-track1"
    assert pre_data["schema_status"] == "OFFICIAL_TRACK1_HARBOR_0_25"
    assert {
        "instruction.md",
        "task.toml",
        "environment/Dockerfile",
        "solution/patch.diff",
        "solution/solve.sh",
        "tests/test.sh",
        "tests/feature.patch",
        "tests/regression_tests.json",
        "tests/fail_to_pass.json",
        "tests/pass_to_pass.json",
        "evidence/validation.log",
    }.issubset({f["path"] for f in pre_data["files"]})

    # 5. Export ZIP, verify history, download and verify SHA-256
    exp_res = client.post(f"/api/v1/tasks/{task_id}/export", headers=headers, json={})
    assert exp_res.status_code == 201
    exp_data = exp_res.json()
    assert exp_data["package_valid"] is True
    assert len(exp_data["checksum_sha256"]) == 64

    hist_res = client.get("/api/v1/exports", headers=headers)
    assert hist_res.status_code == 200
    assert len(hist_res.json()) == 1

    dl_res = client.get(f"/api/v1/exports/{exp_data['id']}/download", headers=headers)
    assert dl_res.status_code == 200
    assert hashlib.sha256(dl_res.content).hexdigest() == exp_data["checksum_sha256"]

    with zipfile.ZipFile(io.BytesIO(dl_res.content)) as zf:
        names = set(zf.namelist())
        assert "task.toml" in names
        assert "instruction.md" in names
        assert "solution/solve.sh" in names
        assert "tests/test.sh" in names
