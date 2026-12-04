from datetime import datetime
import re
import uuid

from pydantic import BaseModel, ConfigDict, Field, field_validator

GITHUB_HTTPS_RE = re.compile(
    r"^https://github\.com/(?P<owner>[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)/(?P<repo>[A-Za-z0-9._-]{1,100})(?:\.git)?/?$"
)
GIT_REF_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/\-]{0,127}$")


def parse_github_url(url: str) -> tuple[str, str, str]:
    """Validate and normalize an HTTPS GitHub repository URL."""
    cleaned = url.strip()
    if any(ch in cleaned for ch in ("@", "?", "#", " ", "\\")):
        raise ValueError("Repository URL must be a plain https://github.com/<owner>/<repo> URL")
    match = GITHUB_HTTPS_RE.match(cleaned)
    if not match:
        raise ValueError("Only public https://github.com/<owner>/<repo> URLs are permitted")
    owner = match.group("owner")
    repo = match.group("repo")
    if repo.endswith(".git"):
        repo = repo[:-4]
    if not repo or repo in {".", ".."} or ".." in repo:
        raise ValueError("Invalid GitHub repository name")
    canonical = f"https://github.com/{owner}/{repo}"
    return canonical, owner, repo


class RepositoryIngestRequest(BaseModel):
    github_url: str = Field(min_length=19, max_length=512)
    requested_ref: str | None = Field(default=None, max_length=128)

    @field_validator("github_url")
    @classmethod
    def validate_github_url(cls, value: str) -> str:
        canonical, _, _ = parse_github_url(value)
        return canonical

    @field_validator("requested_ref")
    @classmethod
    def validate_ref(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if ".." in cleaned or cleaned.startswith("-") or not GIT_REF_RE.match(cleaned):
            raise ValueError("Invalid branch, tag, or commit SHA reference")
        return cleaned


class RepositoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    owner_id: uuid.UUID
    github_url: str
    owner_name: str
    repo_name: str
    requested_ref: str | None
    resolved_commit_sha: str | None
    default_branch: str | None
    status: str
    eligibility_status: str = "eligible"
    starter_key: str | None = None
    baseline_commit_sha: str | None = None
    baseline_verified: bool = False
    baseline_verified_at: datetime | None = None
    error_message: str | None
    size_bytes: int
    file_count: int
    languages: dict[str, int]
    detected_metadata: dict
    created_at: datetime
    updated_at: datetime


class StarterRepoConfigResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    key: str
    owner_name: str
    repo_name: str
    github_url: str
    language: str
    test_runner: str
    setup_command: str
    test_command: str
    docker_base_image: str
    default_license: str
    package_name: str
    is_active: bool


class CommitRefItem(BaseModel):
    ref: str
    name: str
    sha: str
    summary: str | None = None
    committed_at: str | None = None


class RepositoryRefsResponse(BaseModel):
    repository_id: uuid.UUID
    resolved_commit_sha: str | None = None
    release_tags: list[CommitRefItem] = Field(default_factory=list)
    recent_commits: list[CommitRefItem] = Field(default_factory=list)


class BaselineVerifyRequest(BaseModel):
    commit_sha: str | None = Field(default=None, min_length=40, max_length=64)


class BaselineVerificationRunResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    repository_id: uuid.UUID
    commit_sha: str
    status: str
    docker_image: str
    setup_command: str
    test_command: str
    passed_count: int
    failed_count: int
    skipped_count: int
    duration_seconds: float
    build_log: str
    test_log: str
    blocked_reason: str | None
    created_at: datetime
