from pathlib import Path

import pytest
from pydantic import ValidationError

from app.core.exceptions import TaskForgeError
from app.schemas.repository import RepositoryIngestRequest, parse_github_url
from app.services.repo_service import safe_resolve_under


@pytest.mark.parametrize(
    "url,expected",
    [
        ("https://github.com/pallets/flask", "https://github.com/pallets/flask"),
        ("https://github.com/pallets/flask.git", "https://github.com/pallets/flask"),
        ("https://github.com/fastapi/fastapi/", "https://github.com/fastapi/fastapi"),
    ],
)
def test_valid_github_urls(url: str, expected: str) -> None:
    canonical, owner, repo = parse_github_url(url)
    assert canonical == expected
    assert owner
    assert repo


@pytest.mark.parametrize(
    "bad_url",
    [
        "http://github.com/pallets/flask",
        "git@github.com:pallets/flask.git",
        "ssh://github.com/pallets/flask",
        "file:///etc/passwd",
        "https://user:pass@github.com/pallets/flask",
        "https://gitlab.com/org/repo",
        "https://github.com/pallets/flask?token=abc",
        "https://github.com/pallets/..",
        "https://127.0.0.1/pallets/flask",
    ],
)
def test_reject_invalid_repo_urls(bad_url: str) -> None:
    with pytest.raises((ValueError, ValidationError)):
        RepositoryIngestRequest(github_url=bad_url)


@pytest.mark.parametrize("bad_ref", ["-upload-pack=evil", "main..evil", "feat branch", "../etc"])
def test_reject_unsafe_git_refs(bad_ref: str) -> None:
    with pytest.raises(ValidationError):
        RepositoryIngestRequest(github_url="https://github.com/pallets/flask", requested_ref=bad_ref)


def test_safe_resolve_under_blocks_traversal(tmp_path: Path) -> None:
    base = tmp_path / "snapshots"
    base.mkdir()
    ok = safe_resolve_under(base, "repo-1/abc123")
    assert ok == (base / "repo-1" / "abc123").resolve()

    with pytest.raises(TaskForgeError):
        safe_resolve_under(base, "../../etc/passwd")

    with pytest.raises(TaskForgeError):
        safe_resolve_under(base, ".")
