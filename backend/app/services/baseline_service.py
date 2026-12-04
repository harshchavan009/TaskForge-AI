from datetime import datetime, timezone
import importlib.metadata
import re
import shutil
import subprocess
import tempfile
import time
import uuid

from git import GitCommandError, Repo
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import TaskForgeError
from app.db.models.repository import Repository
from app.db.models.track1 import BaselineVerificationRun
from app.services.repo_service import safe_resolve_under
from app.services.starter_repos import StarterRepoSpec, require_eligible_repository
from app.services.validation.sandbox import DockerSandboxRunner

FULL_SHA_RE = re.compile(r"^[0-9a-f]{40}$", re.IGNORECASE)


def normalize_full_sha(commit_sha: str) -> str:
    cleaned = commit_sha.strip().lower()
    if not FULL_SHA_RE.match(cleaned):
        raise TaskForgeError(
            "Baseline commit must be a full 40-character hexadecimal Git SHA.",
            status_code=422,
            code="INVALID_COMMIT_SHA",
        )
    return cleaned


def check_harbor_runtime() -> tuple[str | None, bool]:
    """Verify installed harbor package matches Track 1 required 0.25.x release."""
    try:
        version = importlib.metadata.version("harbor")
    except importlib.metadata.PackageNotFoundError:
        return None, False
    compatible = version.startswith("0.25.")
    return version, compatible


def check_git_runtime() -> tuple[bool, str | None]:
    git_bin = shutil.which("git")
    if not git_bin:
        return False, None
    try:
        proc = subprocess.run([git_bin, "--version"], capture_output=True, text=True, timeout=5, check=False)
        if proc.returncode == 0:
            return True, proc.stdout.strip()
        return False, None
    except (OSError, subprocess.TimeoutExpired):
        return False, None


def list_repository_refs(
    repo: Repository,
    settings: Settings | None = None,
    remote_override: str | None = None,
    limit: int = 20,
) -> dict:
    """List release tags and recent commits from local snapshot or upstream remote."""
    cfg = settings or get_settings()
    tags: list[dict] = []
    commits: list[dict] = []

    if repo.snapshot_key:
        snap_path = safe_resolve_under(cfg.snapshots_dir, repo.snapshot_key)
        if snap_path.exists():
            try:
                git_repo = Repo(snap_path)
                tag_items = sorted(git_repo.tags, key=lambda t: t.commit.committed_date, reverse=True)[:limit]
                for tag in tag_items:
                    tags.append(
                        {
                            "ref": f"refs/tags/{tag.name}",
                            "name": tag.name,
                            "sha": tag.commit.hexsha,
                            "summary": tag.commit.summary[:160],
                            "committed_at": tag.commit.committed_datetime.isoformat(),
                        }
                    )
                for commit in git_repo.iter_commits(max_count=limit):
                    commits.append(
                        {
                            "ref": commit.hexsha,
                            "name": commit.hexsha[:10],
                            "sha": commit.hexsha,
                            "summary": commit.summary[:160],
                            "committed_at": commit.committed_datetime.isoformat(),
                        }
                    )
            except (GitCommandError, Exception):
                pass

    source_url = remote_override or repo.github_url
    git_bin = shutil.which("git")
    if git_bin and (not tags or not commits):
        try:
            proc = subprocess.run(
                [git_bin, "ls-remote", "--tags", "--heads", source_url],
                capture_output=True,
                text=True,
                timeout=15,
                check=False,
                env={"GIT_TERMINAL_PROMPT": "0", "GIT_ASKPASS": "echo"},
            )
            if proc.returncode == 0:
                seen_tags = {item["name"] for item in tags}
                for line in proc.stdout.splitlines():
                    parts = line.split("\t", 1)
                    if len(parts) != 2:
                        continue
                    sha, ref = parts[0].strip(), parts[1].strip()
                    if ref.startswith("refs/tags/") and not ref.endswith("^{}"):
                        tname = ref[len("refs/tags/") :]
                        if tname not in seen_tags and len(tags) < limit:
                            seen_tags.add(tname)
                            tags.append(
                                {
                                    "ref": ref,
                                    "name": tname,
                                    "sha": sha,
                                    "summary": f"Tag {tname}",
                                    "committed_at": None,
                                }
                            )
        except (OSError, subprocess.TimeoutExpired):
            pass

    return {
        "repository_id": repo.id,
        "resolved_commit_sha": repo.resolved_commit_sha,
        "release_tags": tags[:limit],
        "recent_commits": commits[:limit],
    }


def parse_test_counts(test_runner: str, output: str, exit_code: int | None) -> tuple[int, int, int]:
    """Extract (passed, failed, skipped) counts from pytest, vitest, or ctest logs."""
    passed = failed = skipped = 0
    if test_runner == "pytest":
        m_p = re.search(r"(\d+)\s+passed", output)
        m_f = re.search(r"(\d+)\s+failed", output)
        m_e = re.search(r"(\d+)\s+error", output)
        m_s = re.search(r"(\d+)\s+skipped", output)
        passed = int(m_p.group(1)) if m_p else 0
        failed = (int(m_f.group(1)) if m_f else 0) + (int(m_e.group(1)) if m_e else 0)
        skipped = int(m_s.group(1)) if m_s else 0
    elif test_runner == "vitest":
        tests_line = re.search(r"Tests\s+(.+)", output)
        segment = tests_line.group(1) if tests_line else output
        m_p = re.search(r"(\d+)\s+passed", segment)
        m_f = re.search(r"(\d+)\s+failed", segment)
        m_s = re.search(r"(\d+)\s+skipped", segment)
        passed = int(m_p.group(1)) if m_p else 0
        failed = int(m_f.group(1)) if m_f else 0
        skipped = int(m_s.group(1)) if m_s else 0
    elif test_runner == "ctest":
        m_total = re.search(r"(\d+)% tests passed,\s+(\d+)\s+tests failed out of\s+(\d+)", output)
        if m_total:
            failed = int(m_total.group(2))
            total = int(m_total.group(3))
            passed = max(0, total - failed)
        else:
            passed = len(re.findall(r"\bPassed\b", output))
            failed = len(re.findall(r"\bFailed\b", output))

    if passed == 0 and failed == 0 and exit_code is not None and exit_code != 0:
        failed = 1
    return passed, failed, skipped


class BaselineVerificationService:
    """Builds and verifies a starter repository baseline inside Docker at a pinned 40-char commit."""

    def __init__(self, settings: Settings | None = None, docker_runner: DockerSandboxRunner | None = None) -> None:
        self._settings = settings or get_settings()
        self._docker_runner = docker_runner or DockerSandboxRunner(self._settings)

    def render_baseline_dockerfile(self, spec: StarterRepoSpec, commit_sha: str) -> str:
        if spec.key == "click":
            return "\n".join(
                [
                    f"FROM {spec.docker_base_image}",
                    "RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*",
                    "WORKDIR /app",
                    f"RUN git clone {spec.github_url}.git /app && git checkout {commit_sha}",
                    "RUN pip install --no-cache-dir -e . pytest==8.4.1",
                ]
            )
        if spec.key == "zod":
            return "\n".join(
                [
                    f"FROM {spec.docker_base_image}",
                    "RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*",
                    "RUN corepack enable && corepack prepare pnpm@latest --activate",
                    "WORKDIR /app",
                    f"RUN git clone {spec.github_url}.git /app && git checkout {commit_sha}",
                    "RUN pnpm install && pnpm build",
                ]
            )
        return "\n".join(
            [
                f"FROM {spec.docker_base_image}",
                "RUN apt-get update && apt-get install -y --no-install-recommends git cmake && rm -rf /var/lib/apt/lists/*",
                "WORKDIR /app",
                f"RUN git clone {spec.github_url}.git /app && git checkout {commit_sha}",
                f"RUN {spec.setup_command}",
            ]
        )

    def verify_baseline(
        self,
        db: Session,
        repo: Repository,
        commit_sha: str | None = None,
    ) -> BaselineVerificationRun:
        spec = require_eligible_repository(repo)
        target_sha = normalize_full_sha(commit_sha or repo.resolved_commit_sha or "")

        available, blocked_reason = self._docker_runner.is_docker_available()
        if not available:
            run = BaselineVerificationRun(
                repository_id=repo.id,
                commit_sha=target_sha,
                status="blocked",
                docker_image=spec.docker_base_image,
                setup_command=spec.setup_command,
                test_command=spec.test_command,
                blocked_reason=blocked_reason,
                build_log="",
                test_log="",
            )
            repo.baseline_verified = False
            db.add(run)
            db.commit()
            db.refresh(run)
            return run

        docker_bin = shutil.which("docker") or "docker"
        image_tag = f"taskforge-baseline-{spec.key}-{target_sha[:12]}-{uuid.uuid4().hex[:6]}"
        dockerfile_text = self.render_baseline_dockerfile(spec, target_sha)

        start = time.perf_counter()
        build_log = ""
        test_log = ""
        try:
            with tempfile.TemporaryDirectory() as tmpdir:
                ctx = Path_from_str(tmpdir)
                (ctx / "Dockerfile").write_text(dockerfile_text, encoding="utf-8")
                build_proc = subprocess.run(
                    [docker_bin, "build", "-t", image_tag, str(ctx)],
                    capture_output=True,
                    text=True,
                    timeout=300,
                    check=False,
                )
                build_log = (build_proc.stdout + "\n" + build_proc.stderr)[-20000:]
                if build_proc.returncode != 0:
                    elapsed = round(time.perf_counter() - start, 3)
                    run = BaselineVerificationRun(
                        repository_id=repo.id,
                        commit_sha=target_sha,
                        status="failed",
                        docker_image=image_tag,
                        setup_command=spec.setup_command,
                        test_command=spec.test_command,
                        failed_count=1,
                        duration_seconds=elapsed,
                        build_log=build_log,
                        test_log="",
                        blocked_reason="Docker baseline image build failed",
                    )
                    repo.baseline_verified = False
                    db.add(run)
                    db.commit()
                    db.refresh(run)
                    return run

                test_proc = subprocess.run(
                    [
                        docker_bin,
                        "run",
                        "--rm",
                        "--network",
                        "none",
                        image_tag,
                        "sh",
                        "-lc",
                        spec.test_command,
                    ],
                    capture_output=True,
                    text=True,
                    timeout=max(120, self._settings.sandbox_timeout_seconds),
                    check=False,
                )
                elapsed = round(time.perf_counter() - start, 3)
                test_log = (test_proc.stdout + "\n" + test_proc.stderr)[-20000:]
                passed_count, failed_count, skipped_count = parse_test_counts(
                    spec.test_runner, test_log, test_proc.returncode
                )
                status_val = "passed" if test_proc.returncode == 0 and failed_count == 0 else "failed"

                run = BaselineVerificationRun(
                    repository_id=repo.id,
                    commit_sha=target_sha,
                    status=status_val,
                    docker_image=image_tag,
                    setup_command=spec.setup_command,
                    test_command=spec.test_command,
                    passed_count=passed_count,
                    failed_count=failed_count,
                    skipped_count=skipped_count,
                    duration_seconds=elapsed,
                    build_log=build_log,
                    test_log=test_log,
                )
                if status_val == "passed":
                    repo.baseline_verified = True
                    repo.baseline_commit_sha = target_sha
                    repo.resolved_commit_sha = target_sha
                    repo.baseline_verified_at = datetime.now(timezone.utc)
                else:
                    repo.baseline_verified = False
                db.add(run)
                db.commit()
                db.refresh(run)
                return run
        finally:
            if shutil.which("docker"):
                subprocess.run([docker_bin, "rmi", "-f", image_tag], capture_output=True, text=True, check=False)


def Path_from_str(value: str):
    from pathlib import Path

    return Path(value)


def list_baseline_runs(db: Session, repository_id: uuid.UUID) -> list[BaselineVerificationRun]:
    stmt = (
        select(BaselineVerificationRun)
        .where(BaselineVerificationRun.repository_id == repository_id)
        .order_by(BaselineVerificationRun.created_at.desc())
    )
    return list(db.scalars(stmt))
