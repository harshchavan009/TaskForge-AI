import hashlib
import json
import threading
import uuid
import zipfile
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.logging import get_logger
from app.db.models.analysis import RepoAnalysis
from app.db.models.repository import Repository, RepositoryStatus
from app.db.models.task import (
    LLMUsageLog,
    ReferenceImplementation,
    Task,
    TaskExport,
    TaskStatus,
    ValidationRun,
    ValidationState,
    WorkflowRun,
)
from app.db.models.track1 import BaselineVerificationRun, ManualFix, TaskSet
from app.schemas.repository import RepositoryIngestRequest
from app.services.analysis.analyzer import RepoAnalysisService
from app.services.repo_service import RepoIngestionService, safe_resolve_under
from app.services.starter_repos import get_starter_spec_by_key

logger = get_logger("taskforge.showcase")
_HYDRATE_LOCK = threading.Lock()


def resolve_verified_evidence_dir(settings: Settings | None = None) -> Path | None:
    """Locate the committed Stage 1 Harbor evidence bundle directory if present on disk."""
    cfg = settings or get_settings()
    candidates: list[Path] = []
    if getattr(cfg, "artifacts_dir", None):
        candidates.append(Path(cfg.artifacts_dir) / "click_release")
    candidates.append(Path("/app/artifacts/click_release"))
    candidates.append(Path(__file__).resolve().parents[3] / "artifacts" / "click_release")

    for candidate in candidates:
        if (candidate / "manifest.json").is_file():
            return candidate
    return None


def _read_json(path: Path, default):
    if not path.is_file():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def _parse_diff_paths(diff_text: str) -> list[str]:
    paths: list[str] = []
    for line in (diff_text or "").splitlines():
        if line.startswith("+++ b/"):
            p = line[6:].strip()
            if p and p not in paths:
                paths.append(p)
    return paths


def _parse_instruction_sections(instruction_md: str) -> tuple[str, list[dict], list[dict]]:
    problem_lines: list[str] = []
    reqs: list[dict] = []
    criteria: list[dict] = []
    section = ""
    for line in instruction_md.splitlines():
        low = line.strip().lower()
        if low.startswith("## problem statement"):
            section = "problem"
            continue
        if low.startswith("## requirements"):
            section = "reqs"
            continue
        if low.startswith("## acceptance criteria"):
            section = "criteria"
            continue
        if line.strip().startswith("## "):
            section = ""
            continue

        if section == "problem" and line.strip():
            problem_lines.append(line.strip())
        elif section == "reqs" and line.strip():
            reqs.append({"id": f"REQ-{len(reqs) + 1}", "description": line.strip()})
        elif section == "criteria" and line.strip():
            criteria.append(
                {
                    "id": f"AC-{len(criteria) + 1}",
                    "verification_type": "unit_test",
                    "criterion": line.strip().lstrip("- "),
                }
            )
    return "\n\n".join(problem_lines) or instruction_md[:600], reqs, criteria


def load_verified_evidence_for_user(
    db: Session,
    *,
    owner_id: uuid.UUID,
    settings: Settings | None = None,
    allow_network_clone: bool | None = None,
) -> dict:
    """Hydrate a user's workspace from the real committed Harbor evidence artifacts."""
    cfg = settings or get_settings()
    should_clone = (cfg.app_env != "production") if allow_network_clone is None else allow_network_clone
    with _HYDRATE_LOCK:
        return _load_verified_evidence_locked(
            db,
            owner_id=owner_id,
            settings=cfg,
            allow_network_clone=should_clone,
        )


def _load_verified_evidence_locked(
    db: Session,
    *,
    owner_id: uuid.UUID,
    settings: Settings | None = None,
    allow_network_clone: bool = False,
) -> dict:
    cfg = settings or get_settings()
    bundle_dir = resolve_verified_evidence_dir(cfg)
    if bundle_dir is None:
        return {
            "loaded": False,
            "repository_id": None,
            "task_set_id": None,
            "tasks_loaded": 0,
            "message": "No committed Stage 1 evidence bundle found on disk yet.",
        }

    manifest = _read_json(bundle_dir / "manifest.json", {})
    repo_meta = manifest.get("repository") or {}
    owner_repo = str(repo_meta.get("owner_repo") or "pallets/click")
    owner_name, repo_name = owner_repo.split("/", 1) if "/" in owner_repo else ("pallets", "click")
    base_commit = str(repo_meta.get("base_commit") or "")
    starter_key = str(repo_meta.get("starter_key") or "click")
    github_url = str(repo_meta.get("github_url") or f"https://github.com/{owner_name}/{repo_name}")
    spec = get_starter_spec_by_key(starter_key)

    existing_repo = db.scalar(
        select(Repository).where(
            Repository.owner_id == owner_id,
            Repository.owner_name == owner_name,
            Repository.repo_name == repo_name,
            Repository.resolved_commit_sha == base_commit,
        )
    )
    if existing_repo is not None:
        existing_ts = db.scalar(select(TaskSet).where(TaskSet.repository_id == existing_repo.id))
        task_count = (
            db.scalar(select(func.count()).select_from(Task).where(Task.repository_id == existing_repo.id)) or 0
        )
        return {
            "loaded": False,
            "repository_id": str(existing_repo.id),
            "task_set_id": str(existing_ts.id) if existing_ts else None,
            "tasks_loaded": int(task_count),
            "message": "Verified evidence bundle is already loaded in this workspace.",
        }

    manifest_tasks = manifest.get("tasks") or []
    if not manifest_tasks:
        return {
            "loaded": False,
            "repository_id": None,
            "task_set_id": None,
            "tasks_loaded": 0,
            "message": "Evidence manifest contains no tasks.",
        }

    first_task_dir = bundle_dir / str(manifest_tasks[0].get("slug") or "")
    baseline_json = _read_json(first_task_dir / "evidence" / "baseline.json", {})
    baseline_log = (
        (first_task_dir / "evidence" / "baseline.log").read_text(encoding="utf-8", errors="replace")
        if (first_task_dir / "evidence" / "baseline.log").is_file()
        else ""
    )
    first_p2p = _read_json(first_task_dir / "tests" / "pass_to_pass.json", {})
    p2p_tests = list(first_p2p.get("tests") or first_p2p.get("candidate_test_files") or [])

    module_paths: list[str] = []
    for m_row in manifest.get("variation_matrix") or []:
        for tf in m_row.get("target_files") or []:
            if isinstance(tf, str) and tf not in module_paths:
                module_paths.append(tf)
    for default_mod in (
        "src/click/__init__.py",
        "src/click/core.py",
        "src/click/decorators.py",
        "src/click/exceptions.py",
        "src/click/formatting.py",
        "src/click/globals.py",
        "src/click/parser.py",
        "src/click/utils.py",
    ):
        if default_mod not in module_paths:
            module_paths.append(default_mod)

    # Try lightweight snapshot clone so Code Explorer has full AST / file browsing when explicitly enabled (local dev)
    repo: Repository | None = None
    if allow_network_clone:
        try:
            ingested = RepoIngestionService(settings=cfg).ingest_repository(
                db,
                owner_id=owner_id,
                payload=RepositoryIngestRequest(
                    github_url=github_url,
                    requested_ref=base_commit or None,
                ),
            )
            repo = ingested
        except Exception as exc:
            logger.warning("showcase_clone_fallback", error=type(exc).__name__)

    if repo is None:
        repo = Repository(
            owner_id=owner_id,
            github_url=github_url,
            owner_name=owner_name,
            repo_name=repo_name,
            requested_ref=(manifest.get("run_config") or {}).get("requested_commit") or base_commit,
            resolved_commit_sha=base_commit,
            default_branch="main",
            status=RepositoryStatus.READY.value,
            eligibility_status="eligible",
            starter_key=starter_key,
            baseline_commit_sha=base_commit,
            baseline_verified=bool(repo_meta.get("baseline_verified", True)),
            baseline_verified_at=datetime.now(UTC),
            file_count=len(module_paths) + len(p2p_tests),
            languages={str(repo_meta.get("language") or "Python"): 100.0},
            detected_metadata={
                "source_mode": "verified_evidence_bundle",
                "base_commit": base_commit,
                "tests_count": len(p2p_tests),
                "modules_count": len(module_paths),
            },
        )
        db.add(repo)
        db.commit()
        db.refresh(repo)
    else:
        repo.baseline_commit_sha = base_commit
        repo.baseline_verified = bool(repo_meta.get("baseline_verified", True))
        repo.baseline_verified_at = datetime.now(UTC)
        meta = dict(repo.detected_metadata or {})
        meta["source_mode"] = "verified_evidence_bundle"
        repo.detected_metadata = meta
        db.commit()

    # Ensure RepoAnalysis exists
    existing_analysis = db.scalar(select(RepoAnalysis).where(RepoAnalysis.repository_id == repo.id))
    if existing_analysis is None:
        if repo.snapshot_key:
            try:
                RepoAnalysisService(settings=cfg).analyze_repository(db, repo)
            except Exception as exc:
                logger.warning("showcase_analysis_fallback", error=type(exc).__name__)
        if db.scalar(select(RepoAnalysis).where(RepoAnalysis.repository_id == repo.id)) is None:
            module_nodes = [
                {"id": p, "path": p, "language": str(repo_meta.get("language") or "Python")} for p in module_paths
            ]
            module_edges = [
                {"source": p, "target": "src/click/__init__.py"} for p in module_paths if p != "src/click/__init__.py"
            ]
            analysis = RepoAnalysis(
                repository_id=repo.id,
                commit_sha=base_commit,
                languages={str(repo_meta.get("language") or "Python"): 100.0},
                frameworks=[str(repo_meta.get("test_runner") or "pytest")],
                dependencies=[],
                test_frameworks=[str(repo_meta.get("test_runner") or "pytest")],
                detected_commands={
                    "setup_command": spec.setup_command if spec else "pip install -e .",
                    "test_command": spec.test_command if spec else "pytest",
                },
                module_graph={"nodes": module_nodes, "edges": module_edges},
                api_endpoints=[],
                test_inventory=[{"test_name": p, "file_path": p, "framework": "pytest"} for p in p2p_tests],
                file_tree=[{"path": p, "type": "source"} for p in module_paths]
                + [{"path": p, "type": "test"} for p in p2p_tests],
                architecture_summary=f"Verified Stage 1 evidence snapshot for {owner_repo} @ {base_commit[:12]}.",
            )
            db.add(analysis)
            db.commit()

    # Record baseline verification run
    baseline_run = BaselineVerificationRun(
        repository_id=repo.id,
        commit_sha=base_commit,
        status=str(baseline_json.get("status") or ("passed" if repo.baseline_verified else "blocked")),
        docker_image=str(baseline_json.get("docker_image") or f"taskforge-baseline-{starter_key}"),
        setup_command=str(baseline_json.get("setup_command") or (spec.setup_command if spec else "pip install -e .")),
        test_command=str(baseline_json.get("test_command") or (spec.test_command if spec else "pytest")),
        passed_count=int(
            baseline_json.get("passed_count") or (manifest.get("baseline_verification") or {}).get("passed_count") or 0
        ),
        failed_count=int(baseline_json.get("failed_count") or 0),
        skipped_count=int(baseline_json.get("skipped_count") or 0),
        duration_seconds=float(baseline_json.get("duration_seconds") or 0.0),
        build_log=baseline_log[:8000],
        test_log=baseline_log[-12000:],
        blocked_reason=baseline_json.get("blocked_reason"),
    )
    db.add(baseline_run)

    decl = manifest.get("declarations") or {}
    run_cfg = dict(manifest.get("run_config") or {})
    run_cfg["evidence_source"] = "committed_stage1_bundle"
    task_set = TaskSet(
        repository_id=repo.id,
        created_by_id=owner_id,
        base_commit_sha=base_commit,
        target_count=len(manifest_tasks),
        status="validated",
        variation_matrix=manifest.get("variation_matrix") or [],
        run_config=run_cfg,
        run_config_hash=str(manifest.get("run_config_hash") or ""),
        upstream_check_summary={},
        automation_rate=decl.get("automation_rate"),
        out_dir=str(bundle_dir),
    )
    db.add(task_set)
    db.flush()

    logs_dir = cfg.resolved_storage_root / "logs"
    logs_dir.mkdir(parents=True, exist_ok=True)
    cfg.exports_dir.mkdir(parents=True, exist_ok=True)

    task_id_map: dict[str, uuid.UUID] = {}
    created_tasks: list[Task] = []
    for item in manifest_tasks:
        slug = str(item.get("slug") or "")
        tdir = bundle_dir / slug
        instruction_md = (
            (tdir / "instruction.md").read_text(encoding="utf-8", errors="replace")
            if (tdir / "instruction.md").is_file()
            else f"# {item.get('title', 'Task')}\n"
        )
        problem_stmt, reqs, criteria = _parse_instruction_sections(instruction_md)
        qgates = _read_json(tdir / "evidence" / "quality_gates.json", {})
        hval = _read_json(tdir / "evidence" / "harbor_validation.json", {})
        mut = _read_json(tdir / "evidence" / "mutation.json", None)
        upstream = _read_json(tdir / "evidence" / "upstream_check.json", {})

        vstate = str(item.get("validation_state") or hval.get("overall_state") or ValidationState.PENDING.value)
        is_passed = vstate == ValidationState.PASSED.value

        task = Task(
            repository_id=repo.id,
            created_by_id=owner_id,
            title=str(item.get("title") or slug),
            problem_statement=problem_stmt,
            requirements=reqs,
            acceptance_criteria=criteria,
            starting_commit_sha=base_commit,
            status=TaskStatus.EXPORTED.value
            if is_passed
            else (TaskStatus.FAILED.value if vstate == ValidationState.FAILED.value else TaskStatus.DRAFT.value),
            duplicate_check={"is_duplicate": False, "max_similarity": 0.0},
            task_set_id=task_set.id,
            task_type=str(item.get("task_type") or "feature"),
            variation_key=item.get("variation_key"),
            harbor_package_dir=str(tdir),
            quality_gate_status=str(qgates.get("status") or ("passed" if qgates.get("passed") else "pending")),
            quality_gate_report=qgates or None,
        )
        db.add(task)
        db.flush()
        task_id_map[str(item.get("task_id"))] = task.id
        created_tasks.append(task)

        patch_diff = (
            (tdir / "solution" / "patch.diff").read_text(encoding="utf-8", errors="replace")
            if (tdir / "solution" / "patch.diff").is_file()
            else ""
        )
        test_patch_diff = (
            (tdir / "tests" / "feature.patch").read_text(encoding="utf-8", errors="replace")
            if (tdir / "tests" / "feature.patch").is_file()
            else ""
        )
        impl = ReferenceImplementation(
            task_id=task.id,
            patch_diff=patch_diff,
            changed_files=_parse_diff_paths(patch_diff),
            test_patch_diff=test_patch_diff,
            test_files=_parse_diff_paths(test_patch_diff),
            implementation_summary=f"Loaded from verified Harbor 0.25.0 bundle ({slug}).",
            review_warnings=[],
        )
        db.add(impl)
        db.flush()

        f2p = _read_json(tdir / "tests" / "fail_to_pass.json", {})
        p2p = _read_json(tdir / "tests" / "pass_to_pass.json", {})
        nop_log = (
            (tdir / "evidence" / "harbor_nop.log").read_text(encoding="utf-8", errors="replace")
            if (tdir / "evidence" / "harbor_nop.log").is_file()
            else ""
        )
        oracle_log = (
            (tdir / "evidence" / "harbor_oracle.log").read_text(encoding="utf-8", errors="replace")
            if (tdir / "evidence" / "harbor_oracle.log").is_file()
            else ""
        )

        val_id = uuid.uuid4()
        log_key = f"{val_id}.log"
        if nop_log or oracle_log:
            safe_resolve_under(logs_dir, log_key).write_text(
                f"=== HARBOR NOP LOG ===\n{nop_log}\n\n=== HARBOR ORACLE LOG ===\n{oracle_log}".strip(),
                encoding="utf-8",
            )

        nop_reward_val = (
            hval.get("harbor_nop_reward") if hval.get("harbor_nop_reward") is not None else hval.get("nop_reward")
        )
        oracle_reward_val = (
            hval.get("harbor_oracle_reward")
            if hval.get("harbor_oracle_reward") is not None
            else hval.get("oracle_reward")
        )
        oracle_retry_val = (
            hval.get("harbor_oracle_retry_reward")
            if hval.get("harbor_oracle_retry_reward") is not None
            else hval.get("oracle_retry_reward")
        )

        val_run = ValidationRun(
            id=val_id,
            task_id=task.id,
            implementation_id=impl.id,
            overall_state=vstate,
            baseline_results={
                "agent": "nop",
                "executed": nop_reward_val is not None,
                "exit_code": 0 if nop_reward_val == 0.0 else 1,
                "reward": nop_reward_val,
            },
            feature_results={
                "command": spec.test_command if spec else "pytest",
                "executed": oracle_reward_val is not None,
                "exit_code": 0 if is_passed else 1,
                "pre_implementation": {"executed": True, "exit_code": f2p.get("pre_solution_exit_code", 1)},
                "post_implementation": {
                    "executed": True,
                    "exit_code": f2p.get("post_solution_exit_code", 0 if is_passed else 1),
                    "observed_test_ids": list(f2p.get("tests") or []),
                },
            },
            regression_results={
                "executed": True,
                "exit_code": p2p.get("post_solution_exit_code", 0 if is_passed else 1),
                "observed_test_ids": list(p2p.get("tests") or []),
            },
            mutation_results=mut,
            duration_seconds=0.0,
            exit_code=0 if is_passed else 1,
            raw_log_key=log_key if (nop_log or oracle_log) else None,
            error_summary=hval.get("error_summary"),
            harbor_nop_reward=nop_reward_val,
            harbor_oracle_reward=oracle_reward_val,
            harbor_oracle_retry_reward=oracle_retry_val,
            is_flaky=bool(hval.get("is_flaky", False)),
            environment_crash=bool(hval.get("environment_crash", False)),
            nop_job_result={"reward": nop_reward_val, "log_excerpt": nop_log[-2000:]} if nop_log else None,
            oracle_job_result={"attempt_1": {"reward": oracle_reward_val, "log_excerpt": oracle_log[-2500:]}}
            if oracle_log
            else None,
            upstream_check=upstream.get("task_matrix_entry") or upstream or None,
            completed_at=datetime.now(UTC),
        )
        db.add(val_run)
        db.flush()

        if is_passed and tdir.is_dir():
            zip_name = f"harbor_{task.id}_{val_run.id}.zip"
            zip_path = safe_resolve_under(cfg.exports_dir, zip_name)
            with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
                for file_path in sorted(tdir.rglob("*")):
                    if file_path.is_file():
                        zf.write(file_path, arcname=f"{slug}/{file_path.relative_to(tdir).as_posix()}")
            digest = hashlib.sha256(zip_path.read_bytes()).hexdigest()
            exp = TaskExport(
                task_id=task.id,
                validation_run_id=val_run.id,
                exported_by_id=owner_id,
                adapter_name="harbor",
                adapter_version="0.25.0",
                package_valid=True,
                missing_fields=[],
                manifest={
                    "package_name": f"taskforge/{slug}",
                    "base_commit": base_commit,
                    "repository": owner_repo,
                    "evidence_source": "committed_stage1_bundle",
                    "size_bytes": zip_path.stat().st_size,
                },
                archive_key=zip_name,
                checksum_sha256=digest,
            )
            db.add(exp)

    # Remap variation_matrix entries onto the newly hydrated Task IDs so frontend TaskSet lookups match 1:1
    remapped_matrix = []
    for row in manifest.get("variation_matrix") or []:
        updated_row = dict(row)
        orig_tid = str(updated_row.get("task_id") or "")
        if orig_tid in task_id_map:
            updated_row["task_id"] = str(task_id_map[orig_tid])
        remapped_matrix.append(updated_row)
    task_set.variation_matrix = remapped_matrix

    # Hydrate LLM usage declarations
    for entry in decl.get("model_usage_calls") or []:
        mapped_tid = task_id_map.get(str(entry.get("task_id"))) if entry.get("task_id") else None
        db.add(
            LLMUsageLog(
                task_set_id=task_set.id,
                task_id=mapped_tid,
                stage=entry.get("purpose") or "stage1_run",
                provider=str(entry.get("provider") or "openai"),
                model=str(entry.get("model") or "qwen2.5-coder:7b"),
                prompt_tokens=int(entry.get("prompt_tokens") or 0),
                completion_tokens=int(entry.get("completion_tokens") or 0),
                total_tokens=int(entry.get("total_tokens") or 0),
                latency_ms=float(entry.get("latency_ms") or 0.0),
                success=bool(entry.get("success", True)),
                error_code=entry.get("error_code"),
            )
        )

    # Hydrate documented manual fixes
    for mf in decl.get("manual_fixes") or []:
        mapped_tid = task_id_map.get(str(mf.get("task_id"))) if mf.get("task_id") else None
        db.add(
            ManualFix(
                task_set_id=task_set.id,
                task_id=mapped_tid,
                recorded_by_id=owner_id,
                stage=str(mf.get("stage") or "implementation"),
                fix_type=str(mf.get("fix_type") or "manual_patch"),
                description=str(mf.get("description") or "Documented manual fix"),
            )
        )

    # Record summary WorkflowRun matching orchestrator PIPELINE_STAGES schema
    now_iso = datetime.now(UTC).isoformat()
    total_toks = sum(int(e.get("total_tokens") or 0) for e in (decl.get("model_usage_calls") or []))
    wf = WorkflowRun(
        repository_id=repo.id,
        task_id=created_tasks[0].id if created_tasks else None,
        triggered_by_id=owner_id,
        status="completed",
        current_stage="export",
        stages=[
            {
                "name": stage_name,
                "status": "completed",
                "started_at": now_iso,
                "completed_at": now_iso,
                "retries": 0,
                "error": None,
            }
            for stage_name in (
                "analysis",
                "planning",
                "generation",
                "implementation",
                "tests",
                "review",
                "validation",
                "export",
            )
        ],
        logs=[
            {
                "timestamp": manifest.get("generated_at") or now_iso,
                "stage": "validation",
                "level": "info",
                "message": f"Verified Stage 1 bundle for {owner_repo} @ {base_commit[:12]} loaded from committed artifacts.",
            }
        ],
        token_usage={"total_tokens": total_toks},
        started_at=datetime.now(UTC),
        completed_at=datetime.now(UTC),
    )
    db.add(wf)
    db.commit()

    return {
        "loaded": True,
        "repository_id": str(repo.id),
        "task_set_id": str(task_set.id),
        "tasks_loaded": len(created_tasks),
        "message": f"Loaded verified Harbor 0.25.0 evidence bundle for {owner_repo} ({len(created_tasks)} tasks).",
    }
