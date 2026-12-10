import asyncio
import json
import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, sessionmaker

from app.api.deps import get_current_user, require_roles
from app.api.routes.repositories import _authorize_repo_access
from app.core.config import get_settings
from app.core.security import UserRole
from app.db.models.user import User
from app.db.models.task import WorkflowRun
from app.db.session import SessionLocal, get_db
from app.schemas.workflow import WorkflowRunResponse, WorkflowStartRequest
from app.services.quota_service import enforce_user_quota
from app.services.repo_service import get_repository_or_404
from app.services.workflows.orchestrator import (
    WorkflowOrchestrator,
    get_workflow_or_404,
    list_workflows,
)

router = APIRouter(prefix="/workflows", tags=["workflows"])


def _execute_workflow_background(workflow_id: uuid.UUID, payload_dict: dict) -> None:
    payload = WorkflowStartRequest.model_validate(payload_dict)
    with SessionLocal() as bg_db:
        WorkflowOrchestrator().execute_workflow_run(bg_db, workflow_id, payload)


@router.get("", response_model=list[WorkflowRunResponse])
def get_workflows(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[WorkflowRunResponse]:
    owner_filter = None if current_user.role == UserRole.ADMIN.value else current_user.id
    runs = list_workflows(db, owner_id=owner_filter)
    return [WorkflowRunResponse.model_validate(r) for r in runs]


@router.post("/run", response_model=WorkflowRunResponse, status_code=status.HTTP_201_CREATED)
def start_workflow(
    payload: WorkflowStartRequest,
    background_tasks: BackgroundTasks,
    run_sync: bool = Query(default=False),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> WorkflowRunResponse:
    repo = get_repository_or_404(db, payload.repository_id)
    _authorize_repo_access(repo, current_user)
    enforce_user_quota(db, current_user)

    orchestrator = WorkflowOrchestrator()
    run = orchestrator.create_workflow_run(db, triggered_by_id=current_user.id, payload=payload)

    settings = get_settings()
    if run_sync or settings.use_inline_queue:
        completed = orchestrator.execute_workflow_run(db, run.id, payload)
        return WorkflowRunResponse.model_validate(completed)

    background_tasks.add_task(_execute_workflow_background, run.id, payload.model_dump(mode="json"))
    return WorkflowRunResponse.model_validate(run)


@router.get("/{workflow_id}", response_model=WorkflowRunResponse)
def get_workflow(
    workflow_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkflowRunResponse:
    run = get_workflow_or_404(db, workflow_id)
    repo = get_repository_or_404(db, run.repository_id)
    _authorize_repo_access(repo, current_user)
    return WorkflowRunResponse.model_validate(run)


@router.post("/{workflow_id}/retry", response_model=WorkflowRunResponse, status_code=status.HTTP_201_CREATED)
def retry_workflow(
    workflow_id: uuid.UUID,
    background_tasks: BackgroundTasks,
    run_sync: bool = Query(default=False),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.ENGINEER)),
    db: Session = Depends(get_db),
) -> WorkflowRunResponse:
    prev = get_workflow_or_404(db, workflow_id)
    repo = get_repository_or_404(db, prev.repository_id)
    _authorize_repo_access(repo, current_user)
    enforce_user_quota(db, current_user)

    payload = WorkflowStartRequest(
        repository_id=prev.repository_id,
        task_id=prev.task_id,
        mode="auto",
        auto_export=True,
    )
    orchestrator = WorkflowOrchestrator()
    new_run = orchestrator.create_workflow_run(db, triggered_by_id=current_user.id, payload=payload)

    settings = get_settings()
    if run_sync or settings.use_inline_queue:
        completed = orchestrator.execute_workflow_run(db, new_run.id, payload)
        return WorkflowRunResponse.model_validate(completed)

    background_tasks.add_task(_execute_workflow_background, new_run.id, payload.model_dump(mode="json"))
    return WorkflowRunResponse.model_validate(new_run)


@router.get("/{workflow_id}/events")
async def stream_workflow_events(
    workflow_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    initial = get_workflow_or_404(db, workflow_id)
    repo = get_repository_or_404(db, initial.repository_id)
    _authorize_repo_access(repo, current_user)
    PollSession = sessionmaker(bind=db.get_bind(), autocommit=False, autoflush=False, expire_on_commit=False)

    async def event_generator():
        last_log_idx = 0
        last_stage_snapshot = ""
        ticks = 0

        while ticks < 600:
            with PollSession() as poll_db:
                wf = poll_db.get(WorkflowRun, workflow_id)
                if wf is None:
                    yield "event: error\ndata: {\"detail\": \"Workflow not found\"}\n\n"
                    return

                logs = wf.logs or []
                while last_log_idx < len(logs):
                    entry = logs[last_log_idx]
                    last_log_idx += 1
                    yield f"event: log\ndata: {json.dumps(entry)}\n\n"

                snapshot_payload = {
                    "id": str(wf.id),
                    "status": wf.status,
                    "current_stage": wf.current_stage,
                    "stages": wf.stages,
                    "token_usage": wf.token_usage,
                    "error_message": wf.error_message,
                    "task_id": str(wf.task_id) if wf.task_id else None,
                }
                serialized = json.dumps(snapshot_payload)
                if serialized != last_stage_snapshot:
                    last_stage_snapshot = serialized
                    yield f"event: status\ndata: {serialized}\n\n"

                if wf.status in {"completed", "failed", "cancelled"}:
                    yield f"event: done\ndata: {serialized}\n\n"
                    return

            ticks += 1
            if ticks % 10 == 0:
                yield ": keepalive\n\n"
            await asyncio.sleep(0.5)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
