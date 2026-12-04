import argparse
import json
from pathlib import Path
import sys
import uuid

from app.core.config import get_settings
from app.db.base import Base
import app.db.models  # noqa: F401
from app.db.models.user import User
from app.db.session import SessionLocal, engine
from app.schemas.repository import RepositoryIngestRequest
from app.services.analysis.analyzer import RepoAnalysisService
from app.services.baseline_service import BaselineVerificationService
from app.services.evidence_service import export_task_set_evidence_bundle
from app.services.repo_service import RepoIngestionService
from app.services.starter_repos import ensure_starter_repo_configs_seeded, get_starter_spec_by_key
from app.services.tasks.variation_matrix import VariationMatrixPlanner


def _resolve_repo_url(repo_arg: str) -> str:
    if repo_arg.startswith("https://"):
        return repo_arg
    spec = get_starter_spec_by_key(repo_arg)
    if spec is None:
        raise ValueError(f"Unknown starter repo '{repo_arg}'. Expected one of: click, zod, jsoncpp.")
    return spec.github_url


def run_pipeline_cli(
    *,
    repo_arg: str,
    commit: str | None,
    count: int,
    out_dir: Path,
    source_override: str | None = None,
    strict_docker: bool = False,
) -> dict:
    settings = get_settings()
    settings.snapshots_dir.mkdir(parents=True, exist_ok=True)
    settings.workspaces_dir.mkdir(parents=True, exist_ok=True)
    settings.exports_dir.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(bind=engine)

    github_url = _resolve_repo_url(repo_arg)

    with SessionLocal() as db:
        ensure_starter_repo_configs_seeded(db)
        cli_email = "cli@taskforge.local"
        user = db.query(User).filter(User.email == cli_email).first()
        if user is None:
            user = User(
                id=uuid.uuid4(),
                email=cli_email,
                full_name="TaskForge CLI",
                hashed_password="cli-non-login",
                role="admin",
                is_active=True,
            )
            db.add(user)
            db.commit()
            db.refresh(user)

        repo_service = RepoIngestionService(settings=settings)
        repo_record = repo_service.ingest_repository(
            db,
            owner_id=user.id,
            payload=RepositoryIngestRequest(github_url=github_url, requested_ref=commit),
            clone_source_override=source_override,
        )
        if repo_record.status != "ready":
            raise RuntimeError(f"Repository ingestion failed: {repo_record.error_message}")

        baseline_run = BaselineVerificationService(settings=settings).verify_baseline(
            db, repo_record, commit_sha=repo_record.resolved_commit_sha
        )
        if strict_docker and baseline_run.status != "passed":
            raise RuntimeError(
                f"Baseline Docker verification failed/blocked ({baseline_run.status}): {baseline_run.blocked_reason}"
            )

        RepoAnalysisService().analyze_repository(db, repo_record)

        task_set, tasks = VariationMatrixPlanner().generate_task_set(
            db,
            repository=repo_record,
            created_by_id=user.id,
            count=count,
            run_config={
                "cli_invocation": True,
                "repo": repo_arg,
                "requested_commit": commit,
                "strict_docker": strict_docker,
            },
            require_baseline_verified=strict_docker,
            upstream_repo_override=Path(source_override) if source_override else None,
        )

        manifest = export_task_set_evidence_bundle(db, task_set_id=task_set.id, out_dir=out_dir)
        manifest["baseline_verification"] = {
            "status": baseline_run.status,
            "blocked_reason": baseline_run.blocked_reason,
            "passed_count": baseline_run.passed_count,
            "failed_count": baseline_run.failed_count,
        }
        return manifest


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m taskforge", description="TaskForge AI Track 1 CLI")
    subparsers = parser.add_subparsers(dest="command", required=True)

    run_p = subparsers.add_parser("run", help="Run end-to-end starter repo task factory batch")
    run_p.add_argument("--repo", required=True, help="Starter repo key (click, zod, jsoncpp) or GitHub URL")
    run_p.add_argument("--commit", default=None, help="Pinned 40-char commit SHA or release tag")
    run_p.add_argument("--count", type=int, default=5, help="Number of distinct tasks to generate (default: 5)")
    run_p.add_argument("--out", required=True, help="Output directory for Harbor packages and evidence")
    run_p.add_argument("--source-override", default=None, help="Optional local git mirror path for offline runs")
    run_p.add_argument("--strict-docker", action="store_true", help="Fail if Docker baseline verification does not pass")

    args = parser.parse_args(argv)
    if args.command == "run":
        try:
            manifest = run_pipeline_cli(
                repo_arg=args.repo,
                commit=args.commit,
                count=args.count,
                out_dir=Path(args.out),
                source_override=args.source_override,
                strict_docker=args.strict_docker,
            )
            print(json.dumps(manifest, indent=2))
            return 0
        except Exception as exc:
            print(json.dumps({"error": str(exc)}), file=sys.stderr)
            return 1
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
