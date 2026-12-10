import subprocess
import sys
import uuid
from pathlib import Path

import pytest
from git import Repo

from app.core.exceptions import TaskForgeError
from app.db.models.user import User
from app.schemas.implementation import FileEditSpec, ImplementTaskRequest
from app.schemas.repository import RepositoryIngestRequest
from app.schemas.task import TaskGenerateRequest, TaskReviewRequest
from app.services.analysis.analyzer import RepoAnalysisService
from app.services.implementation.implementer import ReferenceImplementationAgent
from app.services.repo_service import RepoIngestionService
from app.services.tasks.task_service import generate_task, review_task
from app.services.validation.engine import ValidationEngine
from app.services.validation.mutation import MutationTestingService, generate_python_mutants
from app.services.validation.sandbox import SandboxExecutionResult


def test_generate_python_mutants_produces_valid_ast() -> None:
    src = "def check(a: int, b: int) -> bool:\n    total = a + b\n    return total == 10\n"
    mutants = generate_python_mutants("check.py", src, max_mutants=5)
    assert len(mutants) >= 2
    assert any("+" in m.description for m in mutants)
    assert any("==" in m.description for m in mutants)


def test_mutation_testing_service_killed_and_never_fakes_on_blocked(db_session, tmp_path: Path) -> None:
    user = User(
        id=uuid.uuid4(),
        email="mut@example.com",
        full_name="Mut Tester",
        hashed_password="hash",
        role="engineer",
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()

    upstream = tmp_path / "mut_repo"
    upstream.mkdir()
    repo = Repo.init(upstream)
    with repo.config_writer() as cw:
        cw.set_value("user", "name", "Test")
        cw.set_value("user", "email", "t@t.local")
    (upstream / "pyproject.toml").write_text(
        '[project]\nname="m"\n[tool.pytest.ini_options]\ntestpaths=["tests"]\n', encoding="utf-8"
    )
    (upstream / "ops.py").write_text("def base():\n    return 1\n", encoding="utf-8")
    (upstream / "tests").mkdir()
    (upstream / "tests" / "test_base.py").write_text(
        "from ops import base\ndef test_base():\n    assert base() == 1\n", encoding="utf-8"
    )
    repo.index.add(["pyproject.toml", "ops.py", "tests/test_base.py"])
    repo.index.commit("Init")

    repo_service = RepoIngestionService()
    repo_record = repo_service.ingest_repository(
        db_session,
        owner_id=user.id,
        payload=RepositoryIngestRequest(github_url="https://github.com/pallets/click"),
        clone_source_override=str(upstream),
    )
    RepoAnalysisService().analyze_repository(db_session, repo_record)
    task = generate_task(
        db_session,
        repository=repo_record,
        created_by_id=user.id,
        payload=TaskGenerateRequest(repository_id=repo_record.id, custom_title="Add add_ten", mode="static"),
    )
    review_task(db_session, task, TaskReviewRequest(decision="approve"))

    impl = ReferenceImplementationAgent(repo_service=repo_service).implement_task(
        db_session,
        task=task,
        repository=repo_record,
        payload=ImplementTaskRequest(
            manual_edits=[
                FileEditSpec(
                    file_path="ops.py",
                    content="def base():\n    return 1\n\ndef add_ten(x: int) -> int:\n    return x + 10\n",
                )
            ],
            manual_test_edits=[
                FileEditSpec(
                    file_path="tests/test_add_ten.py",
                    content="from ops import add_ten\ndef test_add_ten():\n    assert add_ten(5) == 15\n",
                )
            ],
        ),
    )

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
                duration_seconds=0.05,
                stdout=proc.stdout,
                stderr=proc.stderr,
            )

    val_run = ValidationEngine(sandbox=_SimRunner(), repo_service=repo_service).run_validation(
        db_session, task=task, repository=repo_record, implementation=impl
    )
    assert val_run.overall_state == "PASSED"

    mut_service = MutationTestingService(sandbox=_SimRunner(), repo_service=repo_service)
    updated = mut_service.run_mutation_testing(db_session, val_run, repo_record, impl, max_mutants=4)
    assert updated.mutation_results is not None
    assert updated.mutation_results["total"] >= 1
    assert updated.mutation_results["killed"] >= 1
    assert updated.mutation_results["score"] == 100.0

    # Blocked sandbox must clear/avoid fabricating mutation results
    class _BlockedRunner:
        def run_in_sandbox(
            self, workspace_path: Path, command: list[str], image: str, timeout_seconds: int | None = None
        ):
            return SandboxExecutionResult(
                executed=False,
                blocked_reason="No Docker",
                exit_code=None,
                duration_seconds=0.0,
                stdout="",
                stderr="No Docker",
            )

    blocked_mut = MutationTestingService(sandbox=_BlockedRunner(), repo_service=repo_service)
    with pytest.raises(TaskForgeError):
        blocked_mut.run_mutation_testing(db_session, val_run, repo_record, impl)
    db_session.refresh(val_run)
    assert val_run.mutation_results is None
