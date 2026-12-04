import json
from pathlib import Path
import subprocess
import sys
import uuid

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
    import app.db.session as session_mod
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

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
