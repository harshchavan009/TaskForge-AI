import json
import subprocess
import sys
import uuid
from pathlib import Path

from git import Repo

from app.core.config import get_settings
from app.db.models.task import LLMUsageLog
from app.services.evidence_service import (
    build_declarations_report,
    record_manual_fix,
)
from taskforge.__main__ import run_pipeline_cli


def _create_click_mirror(mirror_dir: Path) -> str:
    mirror_dir.mkdir(parents=True, exist_ok=True)
    repo = Repo.init(mirror_dir)
    with repo.config_writer() as cw:
        cw.set_value("user", "name", "Test")
        cw.set_value("user", "email", "t@t.local")
    (mirror_dir / "src" / "click").mkdir(parents=True)
    (mirror_dir / "pyproject.toml").write_text('[project]\nname = "click"\n', encoding="utf-8")
    for fname in ("core.py", "parser.py", "decorators.py", "formatting.py", "termui.py"):
        (mirror_dir / "src" / "click" / fname).write_text(
            f"def {fname[:-3]}_helper(val):\n    return val\n", encoding="utf-8"
        )
    repo.index.add(
        [
            "pyproject.toml",
            "src/click/core.py",
            "src/click/parser.py",
            "src/click/decorators.py",
            "src/click/formatting.py",
            "src/click/termui.py",
        ]
    )
    commit = repo.index.commit("Click 8.1.7 mirror")
    return commit.hexsha


def test_headless_cli_and_evidence_bundle_with_declarations(temp_env: Path, tmp_path: Path, monkeypatch) -> None:
    mirror = tmp_path / "click_mirror"
    base_sha = _create_click_mirror(mirror)
    out_dir = tmp_path / "out_bundle"

    # Point CLI SessionLocal/engine to test sqlite db cleanly
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    import app.db.session as session_mod

    settings = get_settings()
    test_engine = create_engine(settings.database_url, connect_args={"check_same_thread": False})
    test_session_local = sessionmaker(bind=test_engine, autocommit=False, autoflush=False, expire_on_commit=False)
    monkeypatch.setattr(session_mod, "engine", test_engine)
    monkeypatch.setattr(session_mod, "SessionLocal", test_session_local)
    import taskforge.__main__ as cli_mod

    monkeypatch.setattr(cli_mod, "engine", test_engine)
    monkeypatch.setattr(cli_mod, "SessionLocal", test_session_local)

    manifest = run_pipeline_cli(
        repo_arg="click",
        commit=base_sha,
        count=5,
        out_dir=out_dir,
        source_override=str(mirror),
        strict_docker=False,
    )

    assert manifest["repository"]["base_commit"] == base_sha
    assert len(manifest["tasks"]) == 5
    assert len(manifest["run_config_hash"]) == 64
    assert (out_dir / "manifest.json").is_file()
    assert (out_dir / "TECHNICAL_EXPLANATION.md").is_file()

    first_slug = manifest["tasks"][0]["slug"]
    task_folder = out_dir / first_slug
    assert (task_folder / "instruction.md").is_file()
    assert (task_folder / "task.toml").is_file()
    assert (task_folder / "environment" / "Dockerfile").is_file()
    assert (task_folder / "solution" / "solve.sh").is_file()
    assert (task_folder / "tests" / "test.sh").is_file()
    assert (task_folder / "evidence" / "mutation.json").is_file()
    assert json.loads((task_folder / "evidence" / "mutation.json").read_text()) == {"ran": False}

    # Verify manual fix + real LLMUsageLog declaration + automation rate math
    task_set_id = uuid.UUID(manifest["task_set_id"])
    first_task_id = uuid.UUID(manifest["tasks"][0]["task_id"])
    with test_session_local() as db:
        db.add(
            LLMUsageLog(
                task_set_id=task_set_id,
                task_id=first_task_id,
                stage="planning",
                provider="openai",
                model="gpt-4o-mini",
                prompt_tokens=120,
                completion_tokens=45,
                total_tokens=165,
                latency_ms=210.0,
                success=True,
            )
        )
        db.commit()
        record_manual_fix(
            db,
            task_set_id=task_set_id,
            task_id=first_task_id,
            stage="tests",
            fix_type="manual_test_edit",
            description="Adjusted edge-case assertion on click option.",
        )
        report = build_declarations_report(db, task_set_id)
        assert report["automation_rate"] == 0.8
        assert report["manual_fix_count"] == 1
        assert len(report["model_usage"]) == 1
        assert report["model_usage"][0]["total_tokens"] == 165

    test_engine.dispose()


def test_cli_help_entrypoint_executes() -> None:
    backend_dir = Path(__file__).resolve().parents[2]
    proc = subprocess.run(
        [sys.executable, "-m", "taskforge", "--help"],
        cwd=str(backend_dir),
        capture_output=True,
        text=True,
        check=False,
    )
    assert proc.returncode == 0
    assert "TaskForge AI Track 1 CLI" in proc.stdout


def test_load_verified_evidence_from_committed_bundle(tmp_path: Path) -> None:
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    from app.core.config import Settings
    from app.db.base import Base
    from app.db.models.user import User
    from app.services.showcase_service import load_verified_evidence_for_user

    bundle = tmp_path / "artifacts" / "click_release"
    tdir = bundle / "sample-task-1"
    (tdir / "solution").mkdir(parents=True)
    (tdir / "tests").mkdir(parents=True)
    (tdir / "evidence").mkdir(parents=True)
    (tdir / "environment").mkdir(parents=True)

    (tdir / "instruction.md").write_text(
        "# Sample Task\n\n## Problem Statement\n\nAdd sample feature.\n\n## Requirements\n\n1. Support flag.\n\n## Acceptance Criteria\n\n- Tests pass.\n"
    )
    (tdir / "environment" / "Dockerfile").write_text("FROM python:3.12-slim\n")
    (tdir / "solution" / "patch.diff").write_text(
        "--- a/src/click/__init__.py\n+++ b/src/click/__init__.py\n@@ -1 +1,2 @@\n+# feat\n"
    )
    (tdir / "tests" / "feature.patch").write_text(
        "--- /dev/null\n+++ b/tests/test_sample.py\n@@ -0,0 +1,2 @@\n+def test_ok(): assert True\n"
    )
    (tdir / "tests" / "fail_to_pass.json").write_text(
        '{"pre_solution_exit_code": 1, "post_solution_exit_code": 0, "tests": ["tests/test_sample.py"]}'
    )
    (tdir / "tests" / "pass_to_pass.json").write_text(
        '{"baseline_exit_code": 0, "post_solution_exit_code": 0, "tests": ["tests/test_basic.py"]}'
    )
    (tdir / "evidence" / "baseline.json").write_text(
        '{"status": "passed", "passed_count": 100, "failed_count": 0, "skipped_count": 0}'
    )
    (tdir / "evidence" / "harbor_nop.log").write_text("nop log")
    (tdir / "evidence" / "harbor_oracle.log").write_text("oracle log")
    (tdir / "evidence" / "harbor_validation.json").write_text(
        '{"overall_state": "PASSED", "harbor_nop_reward": 0.0, "harbor_oracle_reward": 1.0}'
    )
    (tdir / "evidence" / "mutation.json").write_text(
        '{"ran": true, "total": 2, "killed": 2, "survived": 0, "kill_rate": 1.0}'
    )
    (tdir / "evidence" / "upstream_check.json").write_text('{"status": "novel"}')
    (tdir / "evidence" / "quality_gates.json").write_text('{"passed": true, "status": "passed"}')
    (bundle / "manifest.json").write_text(
        json.dumps(
            {
                "generated_at": "2026-12-06T00:00:00+00:00",
                "repository": {
                    "owner_repo": "pallets/click",
                    "github_url": "https://github.com/pallets/click",
                    "starter_key": "click",
                    "language": "Python",
                    "test_runner": "pytest",
                    "base_commit": "cf19179e8e2fd54c601378cec9e0d21bb12b6fb1",
                    "baseline_verified": True,
                },
                "run_config": {"repo": "click"},
                "run_config_hash": "abc",
                "variation_matrix": [],
                "declarations": {
                    "automation_rate": 1.0,
                    "manual_fixes": [],
                    "model_usage_calls": [
                        {
                            "task_id": "t1",
                            "purpose": "implementation",
                            "provider": "openai",
                            "model": "qwen2.5-coder:7b",
                            "total_tokens": 250,
                        }
                    ],
                },
                "tasks": [
                    {
                        "task_id": "t1",
                        "slug": "sample-task-1",
                        "title": "Sample Task",
                        "task_type": "feature",
                        "validation_state": "PASSED",
                    }
                ],
            }
        )
    )

    db_url = f"sqlite:///{tmp_path / 'showcase.db'}"
    eng = create_engine(db_url, connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=eng)
    LocalSess = sessionmaker(bind=eng)
    settings = Settings(storage_root=tmp_path / "storage", artifacts_dir=tmp_path / "artifacts")

    with LocalSess() as db:
        user = User(email="showcase@test.local", full_name="Show", hashed_password="x", role="admin", is_active=True)
        db.add(user)
        db.commit()
        db.refresh(user)
        res = load_verified_evidence_for_user(db, owner_id=user.id, settings=settings, allow_network_clone=False)
        assert res["loaded"] is True
        assert res["tasks_loaded"] == 1
        # Idempotent second call
        res2 = load_verified_evidence_for_user(db, owner_id=user.id, settings=settings, allow_network_clone=False)
        assert res2["loaded"] is False
    eng.dispose()
