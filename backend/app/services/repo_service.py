import os
import shutil
import stat
import uuid
from pathlib import Path

from git import GitCommandError, InvalidGitRepositoryError, Repo
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import NotFoundError, TaskForgeError
from app.core.logging import get_logger
from app.db.models.repository import EligibilityStatus, Repository, RepositoryStatus
from app.schemas.repository import RepositoryIngestRequest, parse_github_url
from app.services.starter_repos import (
    ensure_starter_repo_configs_seeded,
    resolve_starter_spec_for_url,
    sync_repository_eligibility,
)

logger = get_logger("taskforge.repo")

EXTENSION_LANGUAGE_MAP = {
    ".py": "Python",
    ".ts": "TypeScript",
    ".tsx": "TypeScript",
    ".js": "JavaScript",
    ".jsx": "JavaScript",
    ".go": "Go",
    ".rs": "Rust",
    ".java": "Java",
    ".rb": "Ruby",
    ".php": "PHP",
    ".cs": "C#",
    ".cpp": "C++",
    ".c": "C",
    ".sql": "SQL",
    ".sh": "Shell",
    ".yml": "YAML",
    ".yaml": "YAML",
    ".json": "JSON",
    ".md": "Markdown",
}

IGNORED_DIRS = {".git", "node_modules", ".venv", "venv", "__pycache__", ".pytest_cache", "dist", "build"}


def safe_resolve_under(base_dir: Path, relative_key: str) -> Path:
    """Resolve a storage key strictly beneath base_dir, blocking traversal."""
    base_resolved = base_dir.resolve()
    target = (base_resolved / relative_key).resolve()
    try:
        target.relative_to(base_resolved)
    except ValueError as exc:
        raise TaskForgeError("Invalid storage key path", status_code=400, code="invalid_path") from exc
    if target == base_resolved:
        raise TaskForgeError("Storage key cannot point to root directory", status_code=400, code="invalid_path")
    return target


def _make_tree_readonly(root: Path) -> None:
    """Mark all files inside an immutable snapshot read-only."""
    for dirpath, _dirnames, filenames in os.walk(root):
        for fname in filenames:
            fpath = Path(dirpath) / fname
            if not fpath.is_symlink():
                os.chmod(fpath, stat.S_IRUSR | stat.S_IRGRP | stat.S_IROTH)


def _make_tree_writable(root: Path) -> None:
    for dirpath, _dirnames, filenames in os.walk(root):
        os.chmod(dirpath, stat.S_IRWXU)
        for fname in filenames:
            fpath = Path(dirpath) / fname
            if not fpath.is_symlink():
                os.chmod(fpath, stat.S_IRUSR | stat.S_IWUSR)


def _remove_tree_force(root: Path) -> None:
    if not root.exists():
        return
    _make_tree_writable(root)
    shutil.rmtree(root, ignore_errors=True)


def _sanitize_git_error(exc: Exception) -> str:
    msg = str(exc).lower()
    if "authentication" in msg or "could not read username" in msg or "terminal prompts disabled" in msg:
        return "Repository is private or requires authentication, which is not permitted for public HTTPS ingestion."
    if "not found" in msg or "does not appear to be a git repository" in msg or "repository not found" in msg:
        return "GitHub repository was not found or is inaccessible."
    if "pathspec" in msg or "unknown revision" in msg or "did not match any file" in msg:
        return "Requested branch, tag, or commit SHA was not found in the repository."
    if "could not resolve host" in msg or "unable to access" in msg:
        return "Network error while contacting GitHub."
    return "Failed to clone repository cleanly. Verify the URL and reference."


class RepoIngestionService:
    """Handles validated GitHub cloning, immutable snapshots, SHA capture, and metadata extraction."""

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()
        self._settings.snapshots_dir.mkdir(parents=True, exist_ok=True)
        self._settings.workspaces_dir.mkdir(parents=True, exist_ok=True)

    def ingest_repository(
        self,
        db: Session,
        owner_id: uuid.UUID,
        payload: RepositoryIngestRequest,
        clone_source_override: str | None = None,
    ) -> Repository:
        """Clone a GitHub repo, capture commit SHA, store immutable snapshot, and persist metadata."""
        ensure_starter_repo_configs_seeded(db)
        canonical_url, owner_name, repo_name = parse_github_url(payload.github_url)
        starter_spec = resolve_starter_spec_for_url(canonical_url)
        repo_record = Repository(
            owner_id=owner_id,
            github_url=canonical_url,
            owner_name=owner_name,
            repo_name=repo_name,
            requested_ref=payload.requested_ref,
            status=RepositoryStatus.CLONING.value,
            eligibility_status=EligibilityStatus.ELIGIBLE.value,
            starter_key=starter_spec.key,
        )
        db.add(repo_record)
        db.commit()
        db.refresh(repo_record)

        temp_dir = safe_resolve_under(self._settings.workspaces_dir, f"clone_{repo_record.id}_{uuid.uuid4().hex[:8]}")
        source_url = clone_source_override or canonical_url

        try:
            env = {
                "GIT_TERMINAL_PROMPT": "0",
                "GIT_ASKPASS": "echo",
            }
            cloned = Repo.clone_from(
                source_url,
                str(temp_dir),
                env=env,
                no_single_branch=True,
            )
            try:
                default_branch = cloned.active_branch.name if not cloned.head.is_detached else None
            except TypeError:
                default_branch = None

            selected_ref = payload.requested_ref
            if not selected_ref and cloned.tags:
                stable_tags = [
                    t
                    for t in cloned.tags
                    if not any(marker in t.name.lower() for marker in ("alpha", "beta", "rc", "dev", "pre"))
                ]
                pool = stable_tags or list(cloned.tags)
                latest_tag = max(pool, key=lambda t: t.commit.committed_date)
                selected_ref = latest_tag.name
                repo_record.requested_ref = selected_ref

            if selected_ref:
                try:
                    cloned.git.checkout(selected_ref)
                except GitCommandError as exc:
                    raise TaskForgeError(_sanitize_git_error(exc), status_code=422, code="invalid_git_ref") from exc

            head_commit = cloned.head.commit
            commit_sha = head_commit.hexsha
            if not commit_sha or cloned.bare:
                raise TaskForgeError(
                    "Cloned repository is incomplete or missing HEAD commit", status_code=422, code="incomplete_repo"
                )

            size_bytes, file_count, languages, detected_metadata = self._inspect_checkout(temp_dir, head_commit)
            max_bytes = self._settings.max_clone_size_mb * 1024 * 1024
            if size_bytes > max_bytes:
                raise TaskForgeError(
                    f"Repository exceeds maximum allowed size of {self._settings.max_clone_size_mb} MB",
                    status_code=413,
                    code="repo_too_large",
                )

            snapshot_key = f"{repo_record.id}/{commit_sha}"
            snapshot_path = safe_resolve_under(self._settings.snapshots_dir, snapshot_key)
            if snapshot_path.exists():
                _remove_tree_force(snapshot_path)
            snapshot_path.parent.mkdir(parents=True, exist_ok=True)
            shutil.copytree(temp_dir, snapshot_path, symlinks=False, ignore=shutil.ignore_patterns("hooks"))
            _make_tree_readonly(snapshot_path)

            repo_record.resolved_commit_sha = commit_sha
            repo_record.default_branch = default_branch
            repo_record.snapshot_key = snapshot_key
            repo_record.status = RepositoryStatus.READY.value
            repo_record.size_bytes = size_bytes
            repo_record.file_count = file_count
            repo_record.languages = languages
            repo_record.detected_metadata = detected_metadata
            repo_record.error_message = None
            db.commit()
            db.refresh(repo_record)
            logger.info(
                "repository_ingested",
                repository_id=str(repo_record.id),
                commit_sha=commit_sha,
                file_count=file_count,
            )
            return repo_record
        except TaskForgeError as exc:
            repo_record.status = RepositoryStatus.FAILED.value
            repo_record.error_message = exc.message
            db.commit()
            db.refresh(repo_record)
            return repo_record
        except (GitCommandError, InvalidGitRepositoryError, OSError) as exc:
            repo_record.status = RepositoryStatus.FAILED.value
            repo_record.error_message = _sanitize_git_error(exc)
            db.commit()
            db.refresh(repo_record)
            return repo_record
        finally:
            _remove_tree_force(temp_dir)

    def create_working_copy(self, repository: Repository, workspace_name: str | None = None) -> Path:
        """Create an isolated writable working copy from a repository's immutable snapshot."""
        if not repository.snapshot_key:
            raise TaskForgeError("Repository has no immutable snapshot", status_code=409, code="missing_snapshot")
        snapshot_path = safe_resolve_under(self._settings.snapshots_dir, repository.snapshot_key)
        if not snapshot_path.exists():
            raise TaskForgeError("Repository snapshot is unavailable", status_code=404, code="missing_snapshot")

        key = workspace_name or f"work_{repository.id}_{uuid.uuid4().hex[:10]}"
        workspace_path = safe_resolve_under(self._settings.workspaces_dir, key)
        if workspace_path.exists():
            _remove_tree_force(workspace_path)
        shutil.copytree(snapshot_path, workspace_path, symlinks=False)
        _make_tree_writable(workspace_path)
        return workspace_path

    def cleanup_working_copy(self, workspace_path: Path) -> None:
        resolved = workspace_path.resolve()
        base = self._settings.workspaces_dir.resolve()
        try:
            resolved.relative_to(base)
        except ValueError as exc:
            raise TaskForgeError("Refusing to delete path outside workspaces directory", status_code=400) from exc
        _remove_tree_force(resolved)

    def _inspect_checkout(self, root: Path, head_commit) -> tuple[int, int, dict[str, int], dict]:
        total_bytes = 0
        file_count = 0
        language_counts: dict[str, int] = {}
        manifests: list[str] = []
        has_tests_dir = False

        for dirpath, dirnames, filenames in os.walk(root):
            dirnames[:] = [d for d in dirnames if d not in IGNORED_DIRS]
            rel_dir = Path(dirpath).relative_to(root)
            if any(part in {"test", "tests", "__tests__", "spec"} for part in rel_dir.parts):
                has_tests_dir = True

            for fname in filenames:
                fpath = Path(dirpath) / fname
                if fpath.is_symlink():
                    continue
                try:
                    fsize = fpath.stat().st_size
                except OSError:
                    continue
                total_bytes += fsize
                file_count += 1
                ext = fpath.suffix.lower()
                lang = EXTENSION_LANGUAGE_MAP.get(ext)
                if lang:
                    language_counts[lang] = language_counts.get(lang, 0) + 1
                if fname in {
                    "pyproject.toml",
                    "requirements.txt",
                    "setup.py",
                    "package.json",
                    "go.mod",
                    "Cargo.toml",
                    "pom.xml",
                    "Dockerfile",
                }:
                    manifests.append(str((rel_dir / fname).as_posix()).lstrip("./"))

        if file_count == 0:
            raise TaskForgeError(
                "Cloned repository contains no trackable source files", status_code=422, code="empty_repo"
            )

        detected_metadata = {
            "manifests": sorted(manifests),
            "has_tests_dir": has_tests_dir,
            "commit_summary": head_commit.summary[:200],
            "committed_at": head_commit.committed_datetime.isoformat(),
        }
        sorted_langs = dict(sorted(language_counts.items(), key=lambda kv: kv[1], reverse=True))
        return total_bytes, file_count, sorted_langs, detected_metadata


def list_repositories(db: Session, owner_id: uuid.UUID | None = None) -> list[Repository]:
    sync_repository_eligibility(db)
    stmt = select(Repository).order_by(Repository.created_at.desc())
    if owner_id is not None:
        stmt = stmt.where(Repository.owner_id == owner_id)
    return list(db.scalars(stmt))


def get_repository_or_404(db: Session, repository_id: uuid.UUID) -> Repository:
    repo = db.get(Repository, repository_id)
    if repo is None:
        raise NotFoundError("Repository not found")
    return repo
