import uuid

from app.db.models.repository import Repository, RepositoryStatus
from app.db.models.task import Task, TaskStatus
from app.db.models.user import User
from app.services.tasks.duplicate_detector import run_duplicate_and_variation_check


def test_duplicate_detector_identifies_overlap(db_session) -> None:
    user = User(
        id=uuid.uuid4(),
        email="dup@example.com",
        full_name="Dup Tester",
        hashed_password="hash",
        role="engineer",
        is_active=True,
    )
    repo = Repository(
        id=uuid.uuid4(),
        owner_id=user.id,
        github_url="https://github.com/example/dup-repo",
        owner_name="example",
        repo_name="dup-repo",
        resolved_commit_sha="a" * 40,
        status=RepositoryStatus.READY.value,
    )
    db_session.add_all([user, repo])
    db_session.flush()

    existing = Task(
        id=uuid.uuid4(),
        repository_id=repo.id,
        created_by_id=user.id,
        title="Add pagination and query filtering to routes.py",
        problem_statement="Add limit and offset query filtering to GET items endpoint in routes.py.",
        requirements=[{"id": "REQ-1", "description": "Add pagination", "target_file": "routes.py"}],
        acceptance_criteria=[{"id": "AC-1", "criterion": "Tests pass", "verification_type": "unit_test"}],
        starting_commit_sha="a" * 40,
        status=TaskStatus.APPROVED.value,
        duplicate_check={},
    )
    db_session.add(existing)
    db_session.commit()

    near_dup = run_duplicate_and_variation_check(
        db=db_session,
        repository_id=repo.id,
        title="Add pagination and query filtering to routes.py",
        problem_statement="Add limit and offset query filtering to GET items endpoint in routes.py.",
        requirements=[{"id": "REQ-1", "description": "Add pagination", "target_file": "routes.py"}],
    )
    assert near_dup["is_potential_duplicate"] is True
    assert near_dup["max_similarity"] >= 0.65
    assert len(near_dup["similar_tasks"]) == 1

    distinct = run_duplicate_and_variation_check(
        db=db_session,
        repository_id=repo.id,
        title="Implement CSV export streaming in exporter.py",
        problem_statement="Support chunked CSV serialization for large analytics datasets.",
        requirements=[{"id": "REQ-1", "description": "Stream rows", "target_file": "exporter.py"}],
    )
    assert distinct["is_potential_duplicate"] is False
    assert distinct["max_similarity"] < 0.65
