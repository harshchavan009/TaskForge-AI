from pathlib import Path
import uuid

from git import Repo
import pytest

from app.core.exceptions import TaskForgeError
from app.db.models.user import User
from app.schemas.repository import RepositoryIngestRequest
from app.services.analysis.analyzer import RepoAnalysisService
from app.services.repo_service import RepoIngestionService
from app.services.tasks.variation_matrix import UpstreamExistenceChecker, VariationMatrixPlanner


def test_five_task_variation_matrix_and_upstream_existence_check(db_session, tmp_path: Path) -> None:
    user = User(
        id=uuid.uuid4(),
        email=f"vm_{uuid.uuid4().hex[:6]}@example.com",
        full_name="Matrix Planner",
        hashed_password="hash",
        role="engineer",
        is_active=True,
    )
    db_session.add(user)
    db_session.commit()

    upstream = tmp_path / "click_upstream"
    upstream.mkdir()
    git_repo = Repo.init(upstream)
    with git_repo.config_writer() as cw:
        cw.set_value("user", "name", "Test")
        cw.set_value("user", "email", "t@t.local")
    (upstream / "src").mkdir()
    (upstream / "pyproject.toml").write_text('[project]\nname = "click"\n', encoding="utf-8")
    for fname in ("core.py", "parser.py", "decorators.py", "formatting.py", "types.py"):
        (upstream / "src" / fname).write_text(f"def {fname[:-3]}_fn(x):\n    return x\n", encoding="utf-8")
    git_repo.index.add(
        [
            "pyproject.toml",
            "src/core.py",
            "src/parser.py",
            "src/decorators.py",
            "src/formatting.py",
            "src/types.py",
        ]
    )
    c1 = git_repo.index.commit("Base release")

    repo_record = RepoIngestionService().ingest_repository(
        db_session,
        owner_id=user.id,
        payload=RepositoryIngestRequest(github_url="https://github.com/pallets/click", requested_ref=c1.hexsha),
        clone_source_override=str(upstream),
    )
    RepoAnalysisService().analyze_repository(db_session, repo_record)

    # Later commit upstream introduces 'strict_upstream_flag'
    (upstream / "src" / "core.py").write_text(
        "def core_fn(x, strict_upstream_flag=True):\n    return x\n", encoding="utf-8"
    )
    git_repo.index.add(["src/core.py"])
    git_repo.index.commit("Upstream feat: add strict_upstream_flag")

    planner = VariationMatrixPlanner()
    task_set, tasks = planner.generate_task_set(
        db_session,
        repository=repo_record,
        created_by_id=user.id,
        count=5,
        upstream_repo_override=upstream,
    )

    assert len(tasks) == 5
    assert len({t.variation_key for t in tasks}) == 5
    assert len({t.title for t in tasks}) == 5
    assert {"feature", "behavior_change"}.issubset({t.task_type for t in tasks})
    assert len(task_set.run_config_hash) == 64
    assert len(task_set.variation_matrix) == 5

    # Upstream checker catches already-existing symbol and passes novel symbol
    checker = UpstreamExistenceChecker()
    existing_res = checker.check_task_against_upstream(
        repository=repo_record,
        candidate_keywords=["strict_upstream_flag"],
        upstream_repo_override=upstream,
    )
    assert existing_res.status == "already_exists_upstream"
    assert "strict_upstream_flag" in existing_res.matched_symbols

    novel_res = checker.check_task_against_upstream(
        repository=repo_record,
        candidate_keywords=["brand_new_unimplemented_feature_xyz"],
        upstream_repo_override=upstream,
    )
    assert novel_res.status == "novel"
