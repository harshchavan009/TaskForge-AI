from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import NotFoundError, TaskForgeError
from app.core.logging import get_logger
from app.db.models.analysis import RepoAnalysis
from app.db.models.repository import Repository, RepositoryStatus
from app.services.analysis.code_inspector import analyze_source_files, build_file_tree
from app.services.analysis.manifest_detector import inspect_manifests
from app.services.repo_service import safe_resolve_under

logger = get_logger("taskforge.analysis")


class RepoAnalysisService:
    """Runs static AST, Tree-sitter, and manifest analysis on immutable repository snapshots."""

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()

    def analyze_repository(self, db: Session, repository: Repository) -> RepoAnalysis:
        if repository.status != RepositoryStatus.READY.value or not repository.snapshot_key:
            raise TaskForgeError(
                "Repository snapshot is not ready for analysis",
                status_code=409,
                code="repository_not_ready",
            )

        snapshot_path = safe_resolve_under(self._settings.snapshots_dir, repository.snapshot_key)
        if not snapshot_path.is_dir():
            raise NotFoundError("Repository snapshot directory is missing")

        dependencies, frameworks, test_frameworks, detected_commands = inspect_manifests(snapshot_path)
        file_tree = build_file_tree(snapshot_path)
        module_graph, api_endpoints, test_inventory, languages = analyze_source_files(snapshot_path)

        architecture_summary = _build_factual_architecture_summary(
            repo_name=f"{repository.owner_name}/{repository.repo_name}",
            commit_sha=repository.resolved_commit_sha or "unknown",
            languages=languages,
            frameworks=frameworks,
            dependencies_count=len(dependencies),
            module_graph=module_graph,
            api_endpoints=api_endpoints,
            test_inventory=test_inventory,
        )

        analysis = RepoAnalysis(
            repository_id=repository.id,
            commit_sha=repository.resolved_commit_sha or "",
            languages=languages,
            frameworks=frameworks,
            dependencies=dependencies,
            test_frameworks=test_frameworks,
            detected_commands=detected_commands,
            module_graph=module_graph,
            api_endpoints=api_endpoints,
            test_inventory=test_inventory,
            file_tree=file_tree,
            architecture_summary=architecture_summary,
        )
        db.add(analysis)

        updated_meta = dict(repository.detected_metadata or {})
        updated_meta["frameworks"] = frameworks
        updated_meta["test_frameworks"] = test_frameworks
        updated_meta["detected_commands"] = detected_commands
        updated_meta["dependencies_count"] = len(dependencies)
        updated_meta["endpoints_count"] = len(api_endpoints)
        updated_meta["tests_count"] = len(test_inventory)
        repository.detected_metadata = updated_meta
        if languages:
            repository.languages = languages

        db.commit()
        db.refresh(analysis)
        logger.info(
            "repository_analyzed",
            repository_id=str(repository.id),
            analysis_id=str(analysis.id),
            modules=len(module_graph.get("nodes", [])),
            endpoints=len(api_endpoints),
            tests=len(test_inventory),
        )
        return analysis

    def read_snapshot_file(self, repository: Repository, relative_path: str) -> dict:
        if not repository.snapshot_key:
            raise TaskForgeError("Repository snapshot is not available", status_code=409, code="missing_snapshot")
        snapshot_path = safe_resolve_under(self._settings.snapshots_dir, repository.snapshot_key)
        target = safe_resolve_under(snapshot_path, relative_path)
        if not target.is_file() or target.is_symlink():
            raise NotFoundError("File not found in repository snapshot")
        size_bytes = target.stat().st_size
        if size_bytes > 256 * 1024:
            raise TaskForgeError("File exceeds 256 KB preview limit", status_code=413, code="file_too_large")
        content = target.read_text(encoding="utf-8", errors="replace")
        return {
            "path": Path(relative_path).as_posix(),
            "size_bytes": size_bytes,
            "content": content,
        }


def get_latest_analysis(db: Session, repository_id) -> RepoAnalysis:
    analysis = db.scalar(
        select(RepoAnalysis)
        .where(RepoAnalysis.repository_id == repository_id)
        .order_by(RepoAnalysis.created_at.desc())
    )
    if analysis is None:
        raise NotFoundError("No analysis has been run for this repository yet")
    return analysis


def _build_factual_architecture_summary(
    repo_name: str,
    commit_sha: str,
    languages: dict[str, int],
    frameworks: list[str],
    dependencies_count: int,
    module_graph: dict,
    api_endpoints: list[dict],
    test_inventory: list[dict],
) -> str:
    nodes = module_graph.get("nodes", [])
    edges = module_graph.get("edges", [])
    internal_edges = [e for e in edges if e.get("is_internal")]
    lang_summary = ", ".join(f"{lang} ({count})" for lang, count in list(languages.items())[:5]) or "None detected"
    fw_summary = ", ".join(frameworks) if frameworks else "None detected"

    return (
        f"Static analysis of {repo_name} at commit {commit_sha[:12]} inspected {len(nodes)} source module(s) "
        f"with {len(internal_edges)} internal import edge(s) and {len(edges) - len(internal_edges)} external dependency reference(s). "
        f"Primary languages: {lang_summary}. Detected frameworks: {fw_summary}. "
        f"Inventory recorded {dependencies_count} declared dependencies, {len(api_endpoints)} API endpoint(s), "
        f"and {len(test_inventory)} test item(s)."
    )
