from pathlib import Path
import uuid

from git import Repo
import pytest

from app.db.models.repository import EligibilityStatus, Repository, RepositoryStatus
from app.db.models.user import User
from app.schemas.repository import RepositoryIngestRequest
from app.services.baseline_service import BaselineVerificationService, parse_test_counts
from app.services.repo_service import RepoIngestionService
from app.services.starter_repos import sync_repository_eligibility
from app.services.validation.sandbox import DockerSandboxRunner


def _auth_headers(client) -> tuple[dict[str, str], User]:
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": f"t1_{uuid.uuid4().hex[:6]}@example.com",
            "full_name": "Track1 Engineer",
            "password": "StrongPassword123!",
        },
    )
    assert res.status_code == 201
    token = res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}, res.json()["user"]


def test_negative_non_allowlisted_repo_rejected_and_existing_marked_ineligible(client, db_session) -> None:
    headers, user_dict = _auth_headers(client)

    # Non-allowlisted URLs (arbitrary or Django/Flask/React/Java/Kotlin) must be rejected cleanly
    for url in (
        "https://github.com/pallets/flask",
        "https://github.com/django/django",
        "https://github.com/facebook/react",
        "https://github.com/spring-projects/spring-boot",
    ):
        resp = client.post("/api/v1/repositories", headers=headers, json={"github_url": url})
        assert resp.status_code == 422
        assert resp.json()["code"] == "REPO_NOT_ALLOWLISTED"

    # Pre-existing legacy repo outside allowlist is preserved as 'ineligible', not deleted
    legacy = Repository(
        owner_id=uuid.UUID(user_dict["id"]),
        github_url="https://github.com/pallets/flask",
        owner_name="pallets",
        repo_name="flask",
        status=RepositoryStatus.READY.value,
        eligibility_status="eligible",
    )
    db_session.add(legacy)
    db_session.commit()

    sync_repository_eligibility(db_session)
    listed = client.get("/api/v1/repositories", headers=headers)
    assert listed.status_code == 200
    items = listed.json()
    assert len(items) == 1
    assert items[0]["id"] == str(legacy.id)
    assert items[0]["eligibility_status"] == EligibilityStatus.INELIGIBLE.value

    # Operations against ineligible repository are blocked with 422 REPO_INELIGIBLE
    refs_res = client.get(f"/api/v1/repositories/{legacy.id}/refs", headers=headers)
    assert refs_res.status_code == 422
    assert refs_res.json()["code"] == "REPO_INELIGIBLE"


def test_starter_repos_list_and_health_readiness(client) -> None:
    headers, _ = _auth_headers(client)
    starters = client.get("/api/v1/repositories/starter-repos", headers=headers)
    assert starters.status_code == 200
    rows = {row["key"]: row for row in starters.json()}
    assert set(rows.keys()) == {"click", "zod", "jsoncpp"}
    assert rows["click"]["test_runner"] == "pytest"
    assert rows["zod"]["test_runner"] == "vitest"
    assert rows["jsoncpp"]["test_runner"] == "ctest"

    health = client.get("/api/v1/health")
    assert health.status_code == 200
    body = health.json()
    assert body["harbor_version"] is not None
    assert body["harbor_version"].startswith("0.25.")
    assert body["harbor_compatible"] is True
    assert "docker_status" in body
    assert "git_status" in body
    assert "readiness_issues" in body


def test_commit_refs_and_baseline_verification_honest_blocked_state(client, db_session, tmp_path: Path) -> None:
    headers, user_dict = _auth_headers(client)

    upstream = tmp_path / "click_upstream"
    upstream.mkdir()
    git_repo = Repo.init(upstream)
    with git_repo.config_writer() as cw:
        cw.set_value("user", "name", "Test")
        cw.set_value("user", "email", "t@t.local")
    (upstream / "pyproject.toml").write_text('[project]\nname = "click"\n', encoding="utf-8")
    (upstream / "src.py").write_text("def greet():\n    return 'hi'\n", encoding="utf-8")
    git_repo.index.add(["pyproject.toml", "src.py"])
    c1 = git_repo.index.commit("Release 8.1.7")
    git_repo.create_tag("8.1.7")

    record = RepoIngestionService().ingest_repository(
        db_session,
        owner_id=uuid.UUID(user_dict["id"]),
        payload=RepositoryIngestRequest(github_url="https://github.com/pallets/click", requested_ref=c1.hexsha),
        clone_source_override=str(upstream),
    )
    assert record.eligibility_status == EligibilityStatus.ELIGIBLE.value
    assert record.starter_key == "click"

    refs = client.get(f"/api/v1/repositories/{record.id}/refs", headers=headers)
    assert refs.status_code == 200
    refs_body = refs.json()
    assert refs_body["release_tags"][0]["name"] == "8.1.7"
    assert refs_body["recent_commits"][0]["sha"] == c1.hexsha

    # Invalid short SHA rejected
    bad_sha = client.post(
        f"/api/v1/repositories/{record.id}/baseline-verify",
        headers=headers,
        json={"commit_sha": "deadbeef"},
    )
    assert bad_sha.status_code == 422

    # When Docker daemon is absent, baseline verification returns blocked honestly without faking passes
    runner = DockerSandboxRunner()
    if not runner.is_docker_available()[0]:
        res = client.post(
            f"/api/v1/repositories/{record.id}/baseline-verify",
            headers=headers,
            json={"commit_sha": c1.hexsha},
        )
        assert res.status_code == 200
        run_data = res.json()
        assert run_data["status"] == "blocked"
        assert run_data["passed_count"] == 0
        assert run_data["blocked_reason"]


def test_parse_baseline_test_counts_across_all_three_runners() -> None:
    assert parse_test_counts("pytest", "=== 612 passed, 3 skipped in 2.41s ===", 0) == (612, 0, 3)
    assert parse_test_counts("vitest", "Tests  42 passed | 1 skipped (43)", 0) == (42, 0, 1)
    assert parse_test_counts("ctest", "100% tests passed, 0 tests failed out of 118", 0) == (118, 0, 0)
    assert parse_test_counts("pytest", "2 passed, 1 failed", 1) == (2, 1, 0)
