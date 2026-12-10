import uuid
from datetime import UTC, datetime
from typing import TypedDict

from langgraph.graph import END, StateGraph
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import flag_modified

from app.core.config import get_settings
from app.core.exceptions import NotFoundError, TaskForgeError
from app.core.logging import get_logger
from app.db.models.repository import Repository, RepositoryStatus
from app.db.models.task import (
    LLMUsageLog,
    ReferenceImplementation,
    Task,
    ValidationState,
    WorkflowRun,
)
from app.schemas.implementation import ImplementTaskRequest
from app.schemas.task import OpportunityDiscoverRequest, TaskGenerateRequest, TaskReviewRequest
from app.schemas.workflow import WorkflowStartRequest
from app.services.analysis.analyzer import RepoAnalysisService
from app.services.export.packager import TaskExportService
from app.services.implementation.implementer import ReferenceImplementationAgent
from app.services.llm.adapter import ProviderIndependentLLMAdapter
from app.services.repo_service import RepoIngestionService
from app.services.tasks.opportunity_service import discover_opportunities
from app.services.tasks.task_service import generate_task, review_task
from app.services.validation.engine import ValidationEngine
from app.services.validation.mutation import MutationTestingService
from app.services.validation.sandbox import SandboxRunnerProtocol

logger = get_logger("taskforge.workflow")

PIPELINE_STAGES = [
    "analysis",
    "planning",
    "generation",
    "implementation",
    "tests",
    "review",
    "validation",
    "export",
]


class WorkflowGraphState(TypedDict):
    workflow_id: str
    repository_id: str
    user_id: str
    task_id: str | None
    opportunity_id: str | None
    analysis_id: str | None
    implementation_id: str | None
    validation_id: str | None
    export_id: str | None
    failed: bool
    error_message: str | None


def _now_iso() -> str:
    return datetime.now(UTC).isoformat()


def _initial_stages() -> list[dict]:
    return [
        {
            "name": stage,
            "status": "pending",
            "started_at": None,
            "completed_at": None,
            "retries": 0,
            "error": None,
        }
        for stage in PIPELINE_STAGES
    ]


class WorkflowOrchestrator:
    """Executes the 8-stage TaskForge pipeline as a stateful LangGraph workflow."""

    def __init__(
        self,
        llm_adapter: ProviderIndependentLLMAdapter | None = None,
        sandbox: SandboxRunnerProtocol | None = None,
        repo_service: RepoIngestionService | None = None,
    ) -> None:
        self._settings = get_settings()
        self._llm = llm_adapter or ProviderIndependentLLMAdapter(settings=self._settings)
        self._repo_service = repo_service or RepoIngestionService(settings=self._settings)
        self._sandbox = sandbox

    def create_workflow_run(
        self,
        db: Session,
        triggered_by_id: uuid.UUID,
        payload: WorkflowStartRequest,
    ) -> WorkflowRun:
        repo = db.get(Repository, payload.repository_id)
        if repo is None:
            raise NotFoundError("Repository not found")
        if repo.status != RepositoryStatus.READY.value:
            raise TaskForgeError("Repository snapshot must be READY before starting workflow", status_code=409)

        run = WorkflowRun(
            repository_id=repo.id,
            task_id=payload.task_id,
            triggered_by_id=triggered_by_id,
            status="queued",
            current_stage=None,
            stages=_initial_stages(),
            logs=[
                {
                    "ts": _now_iso(),
                    "stage": "queue",
                    "level": "info",
                    "message": f"Workflow queued for {repo.owner_name}/{repo.repo_name}",
                }
            ],
            token_usage={"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
        )
        db.add(run)
        db.commit()
        db.refresh(run)
        return run

    def execute_workflow_run(
        self,
        db: Session,
        workflow_id: uuid.UUID,
        payload: WorkflowStartRequest,
    ) -> WorkflowRun:
        run = db.get(WorkflowRun, workflow_id)
        if run is None:
            raise NotFoundError("Workflow run not found")

        repo = db.get(Repository, run.repository_id)
        if repo is None:
            raise NotFoundError("Repository not found")

        run.status = "running"
        run.started_at = datetime.now(UTC)
        db.commit()

        graph = self._build_graph(db=db, run=run, repo=repo, payload=payload)
        compiled = graph.compile()

        initial_state: WorkflowGraphState = {
            "workflow_id": str(run.id),
            "repository_id": str(repo.id),
            "user_id": str(run.triggered_by_id),
            "task_id": str(payload.task_id) if payload.task_id else None,
            "opportunity_id": str(payload.opportunity_id) if payload.opportunity_id else None,
            "analysis_id": None,
            "implementation_id": None,
            "validation_id": None,
            "export_id": None,
            "failed": False,
            "error_message": None,
        }

        final_state = compiled.invoke(initial_state)

        # Aggregate real token usage from llm_usage_logs
        totals = db.execute(
            select(
                func.coalesce(func.sum(LLMUsageLog.prompt_tokens), 0),
                func.coalesce(func.sum(LLMUsageLog.completion_tokens), 0),
                func.coalesce(func.sum(LLMUsageLog.total_tokens), 0),
            ).where(LLMUsageLog.workflow_run_id == run.id)
        ).one()
        run.token_usage = {
            "prompt_tokens": int(totals[0]),
            "completion_tokens": int(totals[1]),
            "total_tokens": int(totals[2]),
        }

        if final_state.get("task_id"):
            run.task_id = uuid.UUID(final_state["task_id"])

        run.status = "failed" if final_state.get("failed") else "completed"
        run.error_message = final_state.get("error_message")
        run.completed_at = datetime.now(UTC)
        run.current_stage = None
        db.commit()
        db.refresh(run)
        return run

    def _build_graph(
        self,
        db: Session,
        run: WorkflowRun,
        repo: Repository,
        payload: WorkflowStartRequest,
    ) -> StateGraph:
        def _update_stage(stage_name: str, status: str, retries: int = 0, error: str | None = None) -> None:
            stages = [dict(item) for item in (run.stages or _initial_stages())]
            for item in stages:
                if item["name"] == stage_name:
                    if status == "running" and not item["started_at"]:
                        item["started_at"] = _now_iso()
                    if status in {"completed", "failed", "skipped"}:
                        if not item["started_at"]:
                            item["started_at"] = _now_iso()
                        item["completed_at"] = _now_iso()
                    item["status"] = status
                    item["retries"] = retries
                    item["error"] = error
                    break
            run.stages = stages
            flag_modified(run, "stages")
            run.current_stage = stage_name if status == "running" else run.current_stage
            db.commit()

        def _append_log(stage_name: str, message: str, level: str = "info") -> None:
            logs = list(run.logs or [])
            logs.append({"ts": _now_iso(), "stage": stage_name, "level": level, "message": message})
            run.logs = logs
            flag_modified(run, "logs")
            db.commit()

        def _run_with_retry(stage_name: str, state: WorkflowGraphState, fn) -> WorkflowGraphState:
            if state["failed"]:
                _update_stage(stage_name, "skipped")
                return state
            _update_stage(stage_name, "running", retries=0)
            attempts = payload.max_stage_retries + 1
            last_err = ""
            for attempt in range(attempts):
                try:
                    result = fn(state)
                    _update_stage(stage_name, "completed", retries=attempt)
                    return result
                except TaskForgeError as exc:
                    last_err = exc.message
                    _append_log(stage_name, f"Attempt {attempt + 1}/{attempts} failed: {last_err}", level="error")
                    if exc.status_code in {400, 409, 422} or attempt + 1 >= attempts:
                        break
                    _update_stage(stage_name, "running", retries=attempt + 1)
                except Exception as exc:
                    last_err = f"Unexpected stage error ({type(exc).__name__})"
                    _append_log(stage_name, f"Attempt {attempt + 1}/{attempts} failed: {last_err}", level="error")
                    if attempt + 1 >= attempts:
                        break
                    _update_stage(stage_name, "running", retries=attempt + 1)

            _update_stage(stage_name, "failed", retries=max(0, attempt), error=last_err)
            return {**state, "failed": True, "error_message": f"{stage_name}: {last_err}"}

        def stage_analysis(state: WorkflowGraphState) -> WorkflowGraphState:
            def _do(s: WorkflowGraphState) -> WorkflowGraphState:
                _append_log("analysis", "Running static AST, Tree-sitter, and manifest inspection")
                analysis = RepoAnalysisService().analyze_repository(db, repo)
                _append_log(
                    "analysis",
                    f"Analyzed {len((analysis.module_graph or {}).get('nodes', []))} modules, "
                    f"{len(analysis.api_endpoints)} endpoints, {len(analysis.test_inventory)} tests",
                )
                return {**s, "analysis_id": str(analysis.id)}

            return _run_with_retry("analysis", state, _do)

        def stage_planning(state: WorkflowGraphState) -> WorkflowGraphState:
            def _do(s: WorkflowGraphState) -> WorkflowGraphState:
                if s.get("task_id"):
                    _append_log("planning", f"Using pre-selected task {s['task_id']}")
                    return s
                if s.get("opportunity_id"):
                    _append_log("planning", f"Using pre-selected opportunity {s['opportunity_id']}")
                    return s
                _append_log("planning", f"Discovering scored feature opportunities (mode={payload.mode})")
                opps = discover_opportunities(
                    db,
                    repo,
                    OpportunityDiscoverRequest(
                        mode=payload.mode,
                        provider=payload.provider,
                        model=payload.model,
                        max_opportunities=3,
                    ),
                    llm_adapter=self._llm,
                    workflow_run_id=run.id,
                )
                picked = opps[0]
                _append_log("planning", f"Selected top opportunity '{picked.title}' (score {picked.score})")
                return {**s, "opportunity_id": str(picked.id)}

            return _run_with_retry("planning", state, _do)

        def stage_generation(state: WorkflowGraphState) -> WorkflowGraphState:
            def _do(s: WorkflowGraphState) -> WorkflowGraphState:
                if s.get("task_id"):
                    task = db.get(Task, uuid.UUID(s["task_id"]))
                    if task is None:
                        raise NotFoundError("Specified task not found")
                    _append_log("generation", f"Loaded existing task '{task.title}'")
                    return s

                opp_uuid = uuid.UUID(s["opportunity_id"]) if s.get("opportunity_id") else None
                task = generate_task(
                    db,
                    repository=repo,
                    created_by_id=uuid.UUID(s["user_id"]),
                    payload=TaskGenerateRequest(
                        repository_id=repo.id,
                        opportunity_id=opp_uuid,
                        mode=payload.mode,
                        provider=payload.provider,
                        model=payload.model,
                    ),
                    llm_adapter=self._llm,
                    workflow_run_id=run.id,
                )
                review_task(db, task, TaskReviewRequest(decision="approve", review_notes="Approved in workflow"))
                _append_log("generation", f"Generated and approved task {task.id} @ {task.starting_commit_sha[:8]}")
                return {**s, "task_id": str(task.id)}

            return _run_with_retry("generation", state, _do)

        def stage_implementation(state: WorkflowGraphState) -> WorkflowGraphState:
            def _do(s: WorkflowGraphState) -> WorkflowGraphState:
                task = db.get(Task, uuid.UUID(s["task_id"]))
                assert task is not None
                agent = ReferenceImplementationAgent(llm_adapter=self._llm, repo_service=self._repo_service)
                impl = agent.implement_task(
                    db,
                    task=task,
                    repository=repo,
                    payload=ImplementTaskRequest(
                        provider=payload.provider,
                        model=payload.model,
                        generate_tests=not payload.manual_edits,
                        manual_edits=payload.manual_edits,
                        manual_test_edits=payload.manual_test_edits,
                    ),
                    workflow_run_id=run.id,
                )
                _append_log(
                    "implementation",
                    f"Generated patch across {len(impl.changed_files)} file(s): {', '.join(impl.changed_files)}",
                )
                return {**s, "implementation_id": str(impl.id)}

            return _run_with_retry("implementation", state, _do)

        def stage_tests(state: WorkflowGraphState) -> WorkflowGraphState:
            def _do(s: WorkflowGraphState) -> WorkflowGraphState:
                impl = db.get(ReferenceImplementation, uuid.UUID(s["implementation_id"]))
                assert impl is not None
                if not impl.test_files:
                    raise TaskForgeError("No feature test files were generated", status_code=422)
                _append_log("tests", f"Verified feature test patch covering {len(impl.test_files)} test file(s)")
                return s

            return _run_with_retry("tests", state, _do)

        def stage_review(state: WorkflowGraphState) -> WorkflowGraphState:
            def _do(s: WorkflowGraphState) -> WorkflowGraphState:
                impl = db.get(ReferenceImplementation, uuid.UUID(s["implementation_id"]))
                assert impl is not None
                errors = [w for w in (impl.review_warnings or []) if w.get("severity") == "error"]
                if errors:
                    raise TaskForgeError(f"Static review blocked: {errors[0].get('message')}", status_code=422)
                _append_log(
                    "review",
                    f"Static review completed with {len(impl.review_warnings or [])} non-blocking warning(s)",
                )
                return s

            return _run_with_retry("review", state, _do)

        def stage_validation(state: WorkflowGraphState) -> WorkflowGraphState:
            def _do(s: WorkflowGraphState) -> WorkflowGraphState:
                task = db.get(Task, uuid.UUID(s["task_id"]))
                impl = db.get(ReferenceImplementation, uuid.UUID(s["implementation_id"]))
                assert task is not None and impl is not None
                engine = ValidationEngine(sandbox=self._sandbox, repo_service=self._repo_service)
                val_run = engine.run_validation(db, task=task, repository=repo, implementation=impl)
                _append_log(
                    "validation",
                    f"Sandbox validation finished with state={val_run.overall_state}, exit={val_run.exit_code}",
                )
                if val_run.overall_state != ValidationState.PASSED.value:
                    raise TaskForgeError(
                        val_run.error_summary or f"Validation {val_run.overall_state}", status_code=422
                    )

                if payload.run_mutation_testing:
                    _append_log("validation", "Running AST mutation testing inside isolated sandbox")
                    mut_run = MutationTestingService(
                        sandbox=self._sandbox,
                        repo_service=self._repo_service,
                    ).run_mutation_testing(db, val_run, repo, impl)
                    score = (mut_run.mutation_results or {}).get("score")
                    _append_log("validation", f"Mutation testing completed (score={score}%)")

                return {**s, "validation_id": str(val_run.id)}

            return _run_with_retry("validation", state, _do)

        def stage_export(state: WorkflowGraphState) -> WorkflowGraphState:
            def _do(s: WorkflowGraphState) -> WorkflowGraphState:
                if not payload.auto_export:
                    _append_log("export", "Auto-export disabled by workflow request")
                    return s
                task = db.get(Task, uuid.UUID(s["task_id"]))
                assert task is not None
                exp = TaskExportService().create_export(
                    db=db,
                    task=task,
                    repository=repo,
                    exported_by_id=uuid.UUID(s["user_id"]),
                    validation_run_id=uuid.UUID(s["validation_id"]),
                )
                _append_log("export", f"Exported verified ZIP package {exp.id} (sha256={exp.checksum_sha256[:12]})")
                return {**s, "export_id": str(exp.id)}

            return _run_with_retry("export", state, _do)

        graph = StateGraph(WorkflowGraphState)
        graph.add_node("analysis", stage_analysis)
        graph.add_node("planning", stage_planning)
        graph.add_node("generation", stage_generation)
        graph.add_node("implementation", stage_implementation)
        graph.add_node("tests", stage_tests)
        graph.add_node("review", stage_review)
        graph.add_node("validation", stage_validation)
        graph.add_node("export", stage_export)

        graph.set_entry_point("analysis")
        for idx in range(len(PIPELINE_STAGES) - 1):
            graph.add_edge(PIPELINE_STAGES[idx], PIPELINE_STAGES[idx + 1])
        graph.add_edge("export", END)
        return graph


def list_workflows(db: Session, owner_id: uuid.UUID | None = None) -> list[WorkflowRun]:
    stmt = select(WorkflowRun).join(Repository, WorkflowRun.repository_id == Repository.id)
    if owner_id is not None:
        stmt = stmt.where(Repository.owner_id == owner_id)
    stmt = stmt.order_by(WorkflowRun.created_at.desc())
    return list(db.scalars(stmt))


def get_workflow_or_404(db: Session, workflow_id: uuid.UUID) -> WorkflowRun:
    wf = db.get(WorkflowRun, workflow_id)
    if wf is None:
        raise NotFoundError("Workflow run not found")
    return wf
