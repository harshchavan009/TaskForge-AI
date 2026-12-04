from dataclasses import dataclass
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import TaskForgeError
from app.db.models.repository import EligibilityStatus, Repository
from app.db.models.track1 import StarterRepoConfig
from app.schemas.repository import parse_github_url


@dataclass(frozen=True)
class StarterRepoSpec:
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


STARTER_REPO_SPECS: tuple[StarterRepoSpec, ...] = (
    StarterRepoSpec(
        id=uuid.UUID("00000000-0000-0000-0000-000000000101"),
        key="click",
        owner_name="pallets",
        repo_name="click",
        github_url="https://github.com/pallets/click",
        language="Python",
        test_runner="pytest",
        setup_command="pip install -e .",
        test_command="pytest",
        docker_base_image="python:3.12-slim",
        default_license="BSD-3-Clause",
        package_name="click",
    ),
    StarterRepoSpec(
        id=uuid.UUID("00000000-0000-0000-0000-000000000102"),
        key="zod",
        owner_name="colinhacks",
        repo_name="zod",
        github_url="https://github.com/colinhacks/zod",
        language="TypeScript",
        test_runner="vitest",
        setup_command="pnpm install && pnpm build",
        test_command="vitest",
        docker_base_image="node:20-slim",
        default_license="MIT",
        package_name="zod",
    ),
    StarterRepoSpec(
        id=uuid.UUID("00000000-0000-0000-0000-000000000103"),
        key="jsoncpp",
        owner_name="open-source-parsers",
        repo_name="jsoncpp",
        github_url="https://github.com/open-source-parsers/jsoncpp",
        language="C++",
        test_runner="ctest",
        setup_command="cmake -B build && cmake --build build",
        test_command="ctest --test-dir build --output-on-failure",
        docker_base_image="gcc:13-bookworm",
        default_license="MIT",
        package_name="jsoncpp",
    ),
)

_BY_KEY = {spec.key: spec for spec in STARTER_REPO_SPECS}
_BY_OWNER_REPO = {(spec.owner_name.lower(), spec.repo_name.lower()): spec for spec in STARTER_REPO_SPECS}


def ensure_starter_repo_configs_seeded(db: Session) -> list[StarterRepoConfig]:
    """Ensure the three official Track 1 starter repositories exist in starter_repo_configs."""
    existing = {row.key: row for row in db.scalars(select(StarterRepoConfig))}
    changed = False
    for spec in STARTER_REPO_SPECS:
        row = existing.get(spec.key)
        if row is None:
            row = StarterRepoConfig(
                id=spec.id,
                key=spec.key,
                owner_name=spec.owner_name,
                repo_name=spec.repo_name,
                github_url=spec.github_url,
                language=spec.language,
                test_runner=spec.test_runner,
                setup_command=spec.setup_command,
                test_command=spec.test_command,
                docker_base_image=spec.docker_base_image,
                default_license=spec.default_license,
                package_name=spec.package_name,
                is_active=True,
            )
            db.add(row)
            changed = True
    if changed:
        db.commit()
    return list(db.scalars(select(StarterRepoConfig).order_by(StarterRepoConfig.key)))


def sync_repository_eligibility(db: Session) -> int:
    """Mark repositories outside the 3 starter repos as ineligible without deleting them."""
    updated = 0
    for repo in db.scalars(select(Repository)):
        spec = get_starter_spec_by_owner_repo(repo.owner_name, repo.repo_name)
        expected_status = EligibilityStatus.ELIGIBLE.value if spec else EligibilityStatus.INELIGIBLE.value
        expected_key = spec.key if spec else None
        if repo.eligibility_status != expected_status or repo.starter_key != expected_key:
            repo.eligibility_status = expected_status
            repo.starter_key = expected_key
            updated += 1
    if updated:
        db.commit()
    return updated


def get_starter_spec_by_key(key: str) -> StarterRepoSpec | None:
    return _BY_KEY.get(key.strip().lower())


def get_starter_spec_by_owner_repo(owner_name: str, repo_name: str) -> StarterRepoSpec | None:
    return _BY_OWNER_REPO.get((owner_name.strip().lower(), repo_name.strip().lower()))


def resolve_starter_spec_for_url(github_url: str) -> StarterRepoSpec:
    """Validate URL against the 3 official starter repos or raise REPO_NOT_ALLOWLISTED."""
    canonical_url, owner_name, repo_name = parse_github_url(github_url)
    spec = get_starter_spec_by_owner_repo(owner_name, repo_name)
    if spec is None:
        allowed = ", ".join(s.github_url for s in STARTER_REPO_SPECS)
        raise TaskForgeError(
            f"Repository '{canonical_url}' is not eligible. Only the official Track 1 starter repositories are permitted: {allowed}",
            status_code=422,
            code="REPO_NOT_ALLOWLISTED",
        )
    return spec


def require_eligible_repository(repo: Repository) -> StarterRepoSpec:
    """Ensure a repository record is eligible for Track 1 pipeline execution."""
    spec = get_starter_spec_by_owner_repo(repo.owner_name, repo.repo_name)
    if spec is None or repo.eligibility_status != EligibilityStatus.ELIGIBLE.value:
        raise TaskForgeError(
            f"Repository '{repo.owner_name}/{repo.repo_name}' is marked ineligible under Track 1 starter repository rules.",
            status_code=422,
            code="REPO_INELIGIBLE",
        )
    return spec


def render_starter_dockerfile(spec: StarterRepoSpec, commit_sha: str, trailing_newline: bool = True) -> str:
    """Render the reproducible Docker image definition for a pinned starter commit."""
    if spec.key == "click":
        lines = [
            f"FROM {spec.docker_base_image}",
            "RUN apt-get update && apt-get install -y --no-install-recommends git less && rm -rf /var/lib/apt/lists/*",
            "WORKDIR /app",
            f"RUN git clone {spec.github_url}.git /app && git checkout {commit_sha}",
            "RUN pip install --no-cache-dir -e . pytest==8.4.1",
        ]
    elif spec.key == "zod":
        lines = [
            f"FROM {spec.docker_base_image}",
            "ENV CI=true",
            "RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*",
            "RUN corepack enable && corepack prepare pnpm@latest --activate",
            "WORKDIR /app",
            f"RUN git clone {spec.github_url}.git /app && git checkout {commit_sha}",
            f"RUN {spec.setup_command}",
        ]
    else:
        lines = [
            f"FROM {spec.docker_base_image}",
            "RUN apt-get update && apt-get install -y --no-install-recommends git cmake && rm -rf /var/lib/apt/lists/*",
            "WORKDIR /app",
            f"RUN git clone {spec.github_url}.git /app && git checkout {commit_sha}",
            f"RUN {spec.setup_command}",
        ]
    if trailing_newline:
        lines.append("")
    return "\n".join(lines)
