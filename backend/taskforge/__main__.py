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
from app.schemas.implementation import ImplementTaskRequest
from app.schemas.llm import LLMProvider
from app.schemas.repository import RepositoryIngestRequest
from app.services.analysis.analyzer import RepoAnalysisService
from app.services.baseline_service import BaselineVerificationService
from app.services.evidence_service import export_task_set_evidence_bundle
from app.services.export.harbor_builder import render_instruction_md
from app.services.implementation.implementer import ReferenceImplementationAgent
from app.services.repo_service import RepoIngestionService
from app.services.starter_repos import ensure_starter_repo_configs_seeded, get_starter_spec_by_key, get_starter_spec_by_owner_repo
from app.services.tasks.opportunity_service import has_provider_key
from app.services.tasks.variation_matrix import VariationMatrixPlanner
from app.services.validation.harbor_runner import HarborValidationRunner
from app.services.validation.mutation import MutationTestingService
from app.services.validation.quality_gates import QualityGateService
from app.services.validation.sandbox import DockerSandboxRunner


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
    run_mutation: bool = True,
    plan_only: bool = False,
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

        if source_override and not strict_docker:
            baseline_run = None
        else:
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
                "requested_commit": repo_record.requested_ref or commit,
                "resolved_commit_sha": repo_record.resolved_commit_sha,
                "strict_docker": strict_docker,
                "mutation_enabled": run_mutation,
            },
            require_baseline_verified=strict_docker,
            upstream_repo_override=Path(source_override) if source_override else None,
        )

        provider = LLMProvider(settings.llm_default_provider)
        llm_ready = has_provider_key(settings, provider)
        docker_ready, _docker_reason = DockerSandboxRunner(settings).is_docker_available()
        spec = get_starter_spec_by_owner_repo(repo_record.owner_name, repo_record.repo_name)

        impl_agent = ReferenceImplementationAgent(repo_service=repo_service)
        harbor_runner = HarborValidationRunner(settings=settings)
        mut_service = MutationTestingService(settings=settings, repo_service=repo_service)
        qg_service = QualityGateService()

        execution_results: list[dict] = []
        if not plan_only and llm_ready:
            for task in tasks:
                item_report: dict = {"task_id": str(task.id), "title": task.title}
                try:
                    try:
                        impl = impl_agent.implement_task(
                            db,
                            task=task,
                            repository=repo_record,
                            payload=ImplementTaskRequest(
                                provider=provider,
                                model=settings.llm_default_model,
                                generate_tests=True,
                            ),
                        )
                    except Exception as first_exc:
                        impl = impl_agent.implement_task(
                            db,
                            task=task,
                            repository=repo_record,
                            payload=ImplementTaskRequest(
                                provider=provider,
                                model=settings.llm_default_model,
                                generate_tests=True,
                                repair_feedback=(
                                    f"Previous implementation generation failed with: {first_exc}. "
                                    "Put new feature code in a brand-new module under src/click/ with create_or_overwrite "
                                    "and export via append in src/click/__init__.py; avoid large search_replace blocks."
                                ),
                            ),
                        )
                    item_report["implementation_id"] = str(impl.id)

                    instruction_text = (
                        render_instruction_md(task, repo_record, spec)
                        if spec
                        else f"# {task.title}\n{task.problem_statement}"
                    )
                    qg = qg_service.evaluate_task(
                        task=task,
                        siblings=[t for t in tasks if t.id != task.id],
                        instruction_text=instruction_text,
                        implementation=impl,
                    )
                    syntax_errors = [w.get("message", "") for w in (impl.review_warnings or []) if w.get("severity") == "error"]
                    if syntax_errors or not qg.passed:
                        pre_feedback = "; ".join(syntax_errors + qg.notes)
                        try:
                            impl = impl_agent.implement_task(
                                db,
                                task=task,
                                repository=repo_record,
                                payload=ImplementTaskRequest(
                                    provider=provider,
                                    model=settings.llm_default_model,
                                    generate_tests=True,
                                    repair_feedback=f"Static/quality pre-check failed before Harbor run: {pre_feedback}",
                                ),
                            )
                            item_report["implementation_id"] = str(impl.id)
                            item_report["pre_repaired"] = True
                            qg = qg_service.evaluate_task(
                                task=task,
                                siblings=[t for t in tasks if t.id != task.id],
                                instruction_text=instruction_text,
                                implementation=impl,
                            )
                        except Exception as pre_exc:
                            item_report["pre_repair_error"] = str(pre_exc)

                    task.quality_gate_status = "passed" if qg.passed else "failed"
                    task.quality_gate_report = qg.to_dict()
                    db.commit()
                    item_report["quality_gates_passed"] = qg.passed

                    if docker_ready:
                        val_run = harbor_runner.validate_task_with_harbor(
                            db,
                            task=task,
                            repository=repo_record,
                            implementation=impl,
                        )
                        if val_run.overall_state != "PASSED":
                            # 1 bounded feedback-driven LLM repair attempt using real Harbor container failure log
                            nop_log = (val_run.nop_job_result or {}).get("log_excerpt") or ""
                            o1_log = ((val_run.oracle_job_result or {}).get("attempt_1") or {}).get("log_excerpt") or ""
                            feedback = f"Harbor state={val_run.overall_state}; error={val_run.error_summary}\nNOP:\n{nop_log[-1000:]}\nORACLE:\n{o1_log[-1500:]}"
                            try:
                                impl = impl_agent.implement_task(
                                    db,
                                    task=task,
                                    repository=repo_record,
                                    payload=ImplementTaskRequest(
                                        provider=provider,
                                        model=settings.llm_default_model,
                                        generate_tests=True,
                                        repair_feedback=feedback,
                                    ),
                                )
                                item_report["implementation_id"] = str(impl.id)
                                item_report["repaired"] = True
                                qg = qg_service.evaluate_task(
                                    task=task,
                                    siblings=[t for t in tasks if t.id != task.id],
                                    instruction_text=instruction_text,
                                    implementation=impl,
                                )
                                task.quality_gate_status = "passed" if qg.passed else "failed"
                                task.quality_gate_report = qg.to_dict()
                                db.commit()
                                item_report["quality_gates_passed"] = qg.passed
                                val_run = harbor_runner.validate_task_with_harbor(
                                    db,
                                    task=task,
                                    repository=repo_record,
                                    implementation=impl,
                                )
                            except Exception as repair_exc:
                                item_report["repair_error"] = str(repair_exc)

                        item_report["validation_state"] = val_run.overall_state
                        item_report["nop_reward"] = val_run.harbor_nop_reward
                        item_report["oracle_reward"] = val_run.harbor_oracle_reward

                        if run_mutation and val_run.overall_state == "PASSED":
                            try:
                                val_run = mut_service.run_mutation_testing(
                                    db,
                                    validation_run=val_run,
                                    repository=repo_record,
                                    implementation=impl,
                                )
                                item_report["mutation"] = val_run.mutation_results
                            except Exception as mut_exc:
                                item_report["mutation_error"] = str(mut_exc)
                    else:
                        item_report["validation_state"] = "SKIPPED_NO_DOCKER"
                except Exception as exc:
                    item_report["error"] = str(exc)
                execution_results.append(item_report)

        manifest = export_task_set_evidence_bundle(db, task_set_id=task_set.id, out_dir=out_dir)
        manifest["baseline_verification"] = (
            {
                "status": baseline_run.status,
                "blocked_reason": baseline_run.blocked_reason,
                "passed_count": baseline_run.passed_count,
                "failed_count": baseline_run.failed_count,
            }
            if baseline_run is not None
            else {"status": "skipped_local_mirror", "blocked_reason": None, "passed_count": 0, "failed_count": 0}
        )
        manifest["execution_results"] = execution_results
        return manifest


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m taskforge", description="TaskForge AI Track 1 CLI")
    subparsers = parser.add_subparsers(dest="command", required=True)

    run_p = subparsers.add_parser("run", help="Run end-to-end starter repo task factory batch")
    run_p.add_argument("--repo", required=True, help="Starter repo key (click, zod, jsoncpp) or GitHub URL")
    run_p.add_argument("--commit", default=None, help="Pinned 40-char commit SHA or release tag (defaults to latest stable release tag)")
    run_p.add_argument("--count", type=int, default=5, help="Number of distinct tasks to generate (default: 5)")
    run_p.add_argument("--out", required=True, help="Output directory for Harbor packages and evidence")
    run_p.add_argument("--source-override", default=None, help="Optional local git mirror path for offline runs")
    run_p.add_argument("--strict-docker", action="store_true", help="Fail if Docker baseline verification does not pass")
    run_p.add_argument("--no-mutation", action="store_true", help="Disable mutation testing (enabled by default)")
    run_p.add_argument("--plan-only", action="store_true", help="Only plan and export task specs without calling LLM implementation/validation")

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
                run_mutation=not args.no_mutation,
                plan_only=args.plan_only,
            )
            print(json.dumps(manifest, indent=2))
            return 0
        except Exception as exc:
            print(json.dumps({"error": str(exc)}), file=sys.stderr)
            return 1
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
