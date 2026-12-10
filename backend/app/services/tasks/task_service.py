import uuid

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.exceptions import NotFoundError, TaskForgeError
from app.core.logging import get_logger
from app.db.models.analysis import RepoAnalysis, TaskOpportunity
from app.db.models.repository import Repository, RepositoryStatus
from app.db.models.task import Task, TaskStatus
from app.schemas.llm import LLMMessage, LLMProvider, LLMRequest
from app.schemas.task import (
    AcceptanceCriterionItem,
    RequirementItem,
    TaskGenerateRequest,
    TaskReviewRequest,
    TaskUpdateRequest,
)
from app.services.analysis.analyzer import get_latest_analysis
from app.services.llm.adapter import LLMProviderError, ProviderIndependentLLMAdapter
from app.services.tasks.duplicate_detector import run_duplicate_and_variation_check
from app.services.tasks.opportunity_service import has_provider_key

logger = get_logger("taskforge.tasks")


class _LLMTaskSpec(BaseModel):
    title: str = Field(min_length=5, max_length=255)
    problem_statement: str = Field(min_length=20, max_length=6000)
    requirements: list[RequirementItem] = Field(min_length=2, max_length=10)
    acceptance_criteria: list[AcceptanceCriterionItem] = Field(min_length=2, max_length=10)


def generate_task(
    db: Session,
    repository: Repository,
    created_by_id: uuid.UUID,
    payload: TaskGenerateRequest,
    llm_adapter: ProviderIndependentLLMAdapter | None = None,
    workflow_run_id: uuid.UUID | None = None,
) -> Task:
    """Generate a structured feature-development task pinned to the repository commit SHA."""
    if repository.status != RepositoryStatus.READY.value or not repository.resolved_commit_sha:
        raise TaskForgeError(
            "Repository must be ready with a resolved commit SHA before generating tasks",
            status_code=409,
            code="repository_not_ready",
        )

    analysis = get_latest_analysis(db, repository.id)
    opportunity: TaskOpportunity | None = None
    if payload.opportunity_id is not None:
        opportunity = db.get(TaskOpportunity, payload.opportunity_id)
        if opportunity is None or opportunity.repository_id != repository.id:
            raise NotFoundError("Selected opportunity not found for this repository")

    settings = get_settings()
    provider = LLMProvider(payload.provider or settings.llm_default_provider)
    has_override = bool(llm_adapter and getattr(llm_adapter, "_custom_transport_override", False))
    key_available = has_provider_key(settings, provider) or has_override
    if payload.mode == "llm" and not key_available:
        raise TaskForgeError(
            f"API key for provider '{provider.value}' is not configured in backend environment",
            status_code=400,
            code="missing_llm_api_key",
        )

    use_llm = payload.mode == "llm" or (payload.mode == "auto" and key_available)
    if use_llm:
        adapter = llm_adapter or ProviderIndependentLLMAdapter(settings=settings)
        spec = _generate_spec_via_llm(
            adapter,
            db,
            repository,
            analysis,
            opportunity,
            payload,
            provider,
            workflow_run_id=workflow_run_id,
        )
    else:
        spec = _generate_spec_from_analysis(repository, analysis, opportunity, payload)

    reqs = [r.model_dump() for r in spec.requirements]
    criteria = [c.model_dump() for c in spec.acceptance_criteria]
    dup_check = run_duplicate_and_variation_check(
        db=db,
        repository_id=repository.id,
        title=spec.title,
        problem_statement=spec.problem_statement,
        requirements=reqs,
    )

    task = Task(
        repository_id=repository.id,
        opportunity_id=opportunity.id if opportunity else None,
        created_by_id=created_by_id,
        title=spec.title[:255],
        problem_statement=spec.problem_statement,
        requirements=reqs,
        acceptance_criteria=criteria,
        starting_commit_sha=repository.resolved_commit_sha,
        status=TaskStatus.DRAFT.value,
        duplicate_check=dup_check,
    )
    if opportunity is not None:
        opportunity.status = "selected"

    db.add(task)
    db.commit()
    db.refresh(task)
    logger.info("task_generated", task_id=str(task.id), repository_id=str(repository.id))
    return task


def list_tasks(
    db: Session,
    owner_id: uuid.UUID | None = None,
    repository_id: uuid.UUID | None = None,
    status_filter: str | None = None,
) -> list[Task]:
    stmt = select(Task).join(Repository, Task.repository_id == Repository.id)
    if owner_id is not None:
        stmt = stmt.where(Repository.owner_id == owner_id)
    if repository_id is not None:
        stmt = stmt.where(Task.repository_id == repository_id)
    if status_filter is not None:
        stmt = stmt.where(Task.status == status_filter)
    stmt = stmt.order_by(Task.created_at.desc())
    return list(db.scalars(stmt))


def get_task_or_404(db: Session, task_id: uuid.UUID) -> Task:
    task = db.get(Task, task_id)
    if task is None:
        raise NotFoundError("Task not found")
    return task


def update_task(db: Session, task: Task, payload: TaskUpdateRequest) -> Task:
    if task.status in {TaskStatus.VALIDATING.value, TaskStatus.EXPORTED.value}:
        raise TaskForgeError("Cannot edit a task while validating or after export", status_code=409)

    if payload.title is not None:
        task.title = payload.title.strip()
    if payload.problem_statement is not None:
        task.problem_statement = payload.problem_statement.strip()
    if payload.requirements is not None:
        task.requirements = [r.model_dump() for r in payload.requirements]
    if payload.acceptance_criteria is not None:
        task.acceptance_criteria = [c.model_dump() for c in payload.acceptance_criteria]

    task.duplicate_check = run_duplicate_and_variation_check(
        db=db,
        repository_id=task.repository_id,
        title=task.title,
        problem_statement=task.problem_statement,
        requirements=task.requirements,
        exclude_task_id=task.id,
    )
    db.commit()
    db.refresh(task)
    return task


def review_task(db: Session, task: Task, payload: TaskReviewRequest) -> Task:
    if payload.decision == "approve":
        if not task.requirements or not task.acceptance_criteria:
            raise TaskForgeError(
                "Task must have at least one requirement and one acceptance criterion before approval",
                status_code=422,
            )
        task.status = TaskStatus.APPROVED.value
    else:
        task.status = TaskStatus.REJECTED.value
    task.review_notes = payload.review_notes.strip() or None
    db.commit()
    db.refresh(task)
    return task


def _generate_spec_via_llm(
    adapter: ProviderIndependentLLMAdapter,
    db: Session,
    repository: Repository,
    analysis: RepoAnalysis,
    opportunity: TaskOpportunity | None,
    payload: TaskGenerateRequest,
    provider: LLMProvider,
    workflow_run_id: uuid.UUID | None = None,
) -> _LLMTaskSpec:
    target_hint = (
        opportunity.target_files
        if opportunity
        else [n["path"] for n in (analysis.module_graph or {}).get("nodes", [])[:3]]
    )
    title_hint = payload.custom_title or (opportunity.title if opportunity else "Implement verified feature extension")
    prompt = (
        f"Repository: {repository.owner_name}/{repository.repo_name} @ {repository.resolved_commit_sha}\n"
        f"Frameworks: {analysis.frameworks}\n"
        f"Candidate Title: {title_hint}\n"
        f"Opportunity Rationale: {opportunity.rationale if opportunity else 'User-initiated custom task'}\n"
        f"Target Files: {target_hint}\n"
        f"Constraints: difficulty={payload.constraints.difficulty}, max_files={payload.constraints.max_files}, "
        f"require_regression_tests={payload.constraints.require_regression_tests}, "
        f"preserve_public_api={payload.constraints.preserve_public_api}, "
        f"custom_instructions={payload.constraints.custom_instructions}\n"
        "Generate an unambiguous feature-development specification with numbered requirements (REQ-1..) "
        "and testable acceptance criteria (AC-1..)."
    )
    req = LLMRequest(
        provider=provider,
        model=payload.model,
        messages=[
            LLMMessage(
                role="system",
                content="You write deterministic, test-verifiable software engineering benchmark specifications.",
            ),
            LLMMessage(role="user", content=prompt),
        ],
        temperature=0.2,
    )
    try:
        spec, _ = adapter.complete_structured(
            req,
            _LLMTaskSpec,
            db=db,
            workflow_run_id=workflow_run_id,
        )
        return spec
    except LLMProviderError as exc:
        raise TaskForgeError(exc.message, status_code=502, code="llm_task_generation_failed") from exc


def _generate_spec_from_analysis(
    repository: Repository,
    analysis: RepoAnalysis,
    opportunity: TaskOpportunity | None,
    payload: TaskGenerateRequest,
) -> _LLMTaskSpec:
    nodes = (analysis.module_graph or {}).get("nodes", [])
    target_files = (
        list(opportunity.target_files)
        if opportunity and opportunity.target_files
        else [n["path"] for n in nodes[: payload.constraints.max_files]]
    )
    primary_file = target_files[0] if target_files else "app.py"
    title = payload.custom_title or (
        opportunity.title if opportunity else f"Extend {primary_file} with validated behavior"
    )

    constraints_summary = (
        f"Difficulty: {payload.constraints.difficulty}; "
        f"Max modified files: {payload.constraints.max_files}; "
        f"Preserve public API: {payload.constraints.preserve_public_api}."
    )
    extra = (
        f" Additional instructions: {payload.constraints.custom_instructions}"
        if payload.constraints.custom_instructions
        else ""
    )

    problem_statement = (
        f"In repository {repository.owner_name}/{repository.repo_name} pinned at commit "
        f"{(repository.resolved_commit_sha or '')[:12]}, implement the scoped feature targeting "
        f"{', '.join(target_files) if target_files else primary_file}. "
        f"{opportunity.rationale if opportunity else analysis.architecture_summary} "
        f"{constraints_summary}{extra}"
    )

    requirements = [
        RequirementItem(
            id="REQ-1",
            description=f"Implement the core feature logic inside {primary_file} with explicit input validation and typed return values.",
            target_file=primary_file,
        ),
        RequirementItem(
            id="REQ-2",
            description=(
                "Preserve existing exported function signatures and HTTP response contracts."
                if payload.constraints.preserve_public_api
                else "Update affected callers consistently within the allowed file budget."
            ),
            target_file=target_files[1] if len(target_files) > 1 else primary_file,
        ),
        RequirementItem(
            id="REQ-3",
            description="Add automated unit and edge-case tests covering valid inputs, invalid inputs, and boundary conditions.",
            target_file=None,
        ),
    ]

    criteria = [
        AcceptanceCriterionItem(
            id="AC-1",
            criterion=f"New behavior in {primary_file} passes all newly authored feature tests with deterministic assertions.",
            verification_type="unit_test",
        ),
        AcceptanceCriterionItem(
            id="AC-2",
            criterion="All pre-existing repository tests continue to pass without regression in an isolated sandbox.",
            verification_type="integration_test",
        ),
    ]
    if analysis.api_endpoints:
        criteria.append(
            AcceptanceCriterionItem(
                id="AC-3",
                criterion="Affected HTTP endpoints return documented status codes and validated JSON payloads.",
                verification_type="api_contract",
            )
        )

    return _LLMTaskSpec(
        title=title[:255],
        problem_statement=problem_statement,
        requirements=requirements,
        acceptance_criteria=criteria,
    )
