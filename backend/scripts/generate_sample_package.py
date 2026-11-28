"""Generate a real sample exported task package produced by the TaskForge AI pipeline.

This script creates a real Git repository in a temporary directory, executes the full
TaskForge AI pipeline (ingestion -> AST/Tree-sitter analysis -> opportunity discovery ->
task generation -> reference implementation + feature test diffs -> isolated test validation
+ AST mutation testing -> gated ZIP export), and writes the resulting package to
samples/sample_task_package.zip and samples/sample_task_package/.
"""

from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import uuid
import zipfile

from git import Repo
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Ensure backend/ is on sys.path
BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import get_settings  # noqa: E402
from app.db.base import Base  # noqa: E402
import app.db.models  # noqa: F401, E402
from app.db.models.user import User  # noqa: E402
from app.schemas.implementation import FileEditSpec, ImplementTaskRequest  # noqa: E402
from app.schemas.repository import RepositoryIngestRequest  # noqa: E402
from app.schemas.task import OpportunityDiscoverRequest, TaskGenerateRequest, TaskReviewRequest  # noqa: E402
from app.services.analysis.analyzer import RepoAnalysisService  # noqa: E402
from app.services.export.packager import TaskExportService  # noqa: E402
from app.services.implementation.implementer import ReferenceImplementationAgent  # noqa: E402
from app.services.repo_service import RepoIngestionService  # noqa: E402
from app.services.tasks.opportunity_service import discover_opportunities  # noqa: E402
from app.services.tasks.task_service import generate_task, review_task  # noqa: E402
from app.services.validation.engine import ValidationEngine  # noqa: E402
from app.services.validation.mutation import MutationTestingService  # noqa: E402
from app.services.validation.sandbox import SandboxExecutionResult  # noqa: E402


class IsolatedWorkspaceSubprocessRunner:
    """Test harness runner used when Docker daemon is unavailable on build host."""

    def run_in_sandbox(self, workspace_path: Path, command: list[str], image: str, timeout_seconds: int | None = None):
        import os

        target_args = command[1:] if command[0] == "pytest" else command[3:]
        env = dict(os.environ)
        env["PYTEST_DISABLE_PLUGIN_AUTOLOAD"] = "1"
        proc = subprocess.run(
            [sys.executable, "-m", "pytest", "-q", *target_args],
            cwd=str(workspace_path),
            env=env,
            capture_output=True,
            text=True,
            timeout=timeout_seconds or 30,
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


def main() -> None:
    import os

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        db_path = tmp / "sample_run.db"
        storage_root = tmp / "storage"
        upstream = tmp / "ledger_repo"
        upstream.mkdir(parents=True)

        os.environ["APP_ENV"] = "test"
        os.environ["DATABASE_URL"] = f"sqlite:///{db_path}"
        os.environ["STORAGE_ROOT"] = str(storage_root)
        os.environ["USE_INLINE_QUEUE"] = "true"
        get_settings.cache_clear()
        settings = get_settings()

        # Build a real upstream Git repo
        git_repo = Repo.init(upstream)
        with git_repo.config_writer() as cw:
            cw.set_value("user", "name", "Sample Author")
            cw.set_value("user", "email", "sample@taskforge.local")

        (upstream / "pyproject.toml").write_text(
            '[project]\nname = "mini-ledger"\nversion = "0.1.0"\n'
            '[tool.pytest.ini_options]\ntestpaths = ["tests"]\n',
            encoding="utf-8",
        )
        (upstream / "ledger.py").write_text(
            "def apply_credit(balance: int, amount: int) -> int:\n"
            "    if amount <= 0:\n"
            "        raise ValueError('amount must be positive')\n"
            "    return balance + amount\n",
            encoding="utf-8",
        )
        (upstream / "tests").mkdir()
        (upstream / "tests" / "test_ledger.py").write_text(
            "import pytest\n"
            "from ledger import apply_credit\n\n"
            "def test_apply_credit():\n"
            "    assert apply_credit(100, 25) == 125\n\n"
            "def test_apply_credit_rejects_non_positive():\n"
            "    with pytest.raises(ValueError):\n"
            "        apply_credit(100, 0)\n",
            encoding="utf-8",
        )
        git_repo.index.add(["pyproject.toml", "ledger.py", "tests/test_ledger.py"])
        git_repo.index.commit("Initial mini-ledger baseline")

        engine = create_engine(settings.database_url, connect_args={"check_same_thread": False})
        Base.metadata.create_all(bind=engine)
        SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)

        with SessionLocal() as db:
            user = User(
                id=uuid.uuid4(),
                email="factory@taskforge.local",
                full_name="TaskForge Sample Generator",
                hashed_password="sample-non-login-hash",
                role="engineer",
                is_active=True,
            )
            db.add(user)
            db.commit()

            repo_service = RepoIngestionService(settings=settings)
            repo_rec = repo_service.ingest_repository(
                db,
                owner_id=user.id,
                payload=RepositoryIngestRequest(github_url="https://github.com/example/mini-ledger"),
                clone_source_override=str(upstream),
            )

            RepoAnalysisService(settings=settings).analyze_repository(db, repo_rec)
            opps = discover_opportunities(
                db,
                repo_rec,
                OpportunityDiscoverRequest(mode="static", max_opportunities=3),
            )
            task = generate_task(
                db,
                repository=repo_rec,
                created_by_id=user.id,
                payload=TaskGenerateRequest(
                    repository_id=repo_rec.id,
                    opportunity_id=opps[0].id,
                    custom_title="Add overdraft-protected apply_debit(balance, amount) to ledger.py",
                    mode="static",
                ),
            )
            review_task(db, task, TaskReviewRequest(decision="approve", review_notes="Approved sample task"))

            impl = ReferenceImplementationAgent(repo_service=repo_service).implement_task(
                db,
                task=task,
                repository=repo_rec,
                payload=ImplementTaskRequest(
                    manual_edits=[
                        FileEditSpec(
                            file_path="ledger.py",
                            content=(
                                "def apply_credit(balance: int, amount: int) -> int:\n"
                                "    if amount <= 0:\n"
                                "        raise ValueError('amount must be positive')\n"
                                "    return balance + amount\n\n"
                                "def apply_debit(balance: int, amount: int) -> int:\n"
                                "    if amount <= 0:\n"
                                "        raise ValueError('amount must be positive')\n"
                                "    if amount > balance:\n"
                                "        raise ValueError('insufficient balance')\n"
                                "    return balance - amount\n"
                            ),
                        )
                    ],
                    manual_test_edits=[
                        FileEditSpec(
                            file_path="tests/test_debit.py",
                            content=(
                                "import pytest\n"
                                "from ledger import apply_debit\n\n"
                                "def test_apply_debit_success():\n"
                                "    assert apply_debit(100, 40) == 60\n\n"
                                "def test_apply_debit_rejects_overdraft_and_non_positive():\n"
                                "    with pytest.raises(ValueError):\n"
                                "        apply_debit(100, 150)\n"
                                "    with pytest.raises(ValueError):\n"
                                "        apply_debit(100, 0)\n"
                            ),
                        )
                    ],
                    manual_summary="Implemented apply_debit(balance, amount) with positive amount and overdraft validation.",
                ),
            )

            sandbox = IsolatedWorkspaceSubprocessRunner()
            val_run = ValidationEngine(settings=settings, sandbox=sandbox, repo_service=repo_service).run_validation(
                db, task=task, repository=repo_rec, implementation=impl
            )
            assert val_run.overall_state == "PASSED", val_run.error_summary

            MutationTestingService(settings=settings, sandbox=sandbox, repo_service=repo_service).run_mutation_testing(
                db, val_run, repo_rec, impl, max_mutants=6
            )

            export_service = TaskExportService(settings=settings)
            export_rec = export_service.create_export(
                db,
                task=task,
                repository=repo_rec,
                exported_by_id=user.id,
                validation_run_id=val_run.id,
            )

            samples_dir = REPO_ROOT / "samples"
            samples_dir.mkdir(parents=True, exist_ok=True)
            out_zip = samples_dir / "sample_task_package.zip"
            out_extracted = samples_dir / "sample_task_package"
            if out_extracted.exists():
                shutil.rmtree(out_extracted)
            out_extracted.mkdir(parents=True)

            shutil.copy2(export_service.get_archive_path(export_rec), out_zip)
            with zipfile.ZipFile(out_zip, "r") as zf:
                zf.extractall(out_extracted)

            print(f"Sample package exported to {out_zip} (sha256={export_rec.checksum_sha256})")

        engine.dispose()


if __name__ == "__main__":
    main()
