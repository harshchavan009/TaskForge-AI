import hashlib
from pathlib import Path, PurePosixPath
import re
import uuid
import zipfile

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import NotFoundError, TaskForgeError
from app.core.logging import get_logger
from app.db.models.analysis import RepoAnalysis
from app.db.models.repository import Repository
from app.db.models.task import (
    ReferenceImplementation,
    Task,
    TaskExport,
    TaskStatus,
    ValidationRun,
    ValidationState,
)
from app.services.export.adapter import (
    AdaptedTaskPackage,
    HarborTaskAdapter,
    IsolatedOrganizerTaskAdapter,
    TaskExportAdapter,
)
from app.services.repo_service import safe_resolve_under
from app.services.validation.engine import ValidationEngine

logger = get_logger("taskforge.export")

SECRET_REDACT_PATTERNS = [
    re.compile(r"sk-[A-Za-z0-9\-_]{16,}"),
    re.compile(r"sk-ant-[A-Za-z0-9\-_]{16,}"),
    re.compile(r"AIza[0-9A-Za-z\-_]{24,}"),
    re.compile(r"ghp_[A-Za-z0-9]{20,}"),
]


def scrub_secrets_from_text(text: str, settings: Settings) -> str:
    """Ensure configured backend API keys or token patterns never appear in exported packages."""
    cleaned = text
    for secret in (
        settings.openai_api_key,
        settings.anthropic_api_key,
        settings.gemini_api_key,
        settings.secret_key,
    ):
        if secret and len(secret) >= 8:
            cleaned = cleaned.replace(secret, "[REDACTED]")
    for pat in SECRET_REDACT_PATTERNS:
        cleaned = pat.sub("[REDACTED]", cleaned)
    return cleaned


def validate_archive_member_path(member_path: str, max_depth: int) -> str:
    """Reject absolute paths, zip-slip traversal, and excessive nesting depth."""
    norm = member_path.strip()
    pure = PurePosixPath(norm)
    if not norm or norm.startswith("/") or ".." in pure.parts or "\\" in norm:
        raise TaskForgeError(f"Unsafe archive entry path blocked: {member_path}", status_code=400, code="zip_slip_blocked")
    if len(pure.parts) > max_depth:
        raise TaskForgeError("Archive entry exceeds maximum nesting depth", status_code=400, code="archive_depth_exceeded")
    return pure.as_posix()


class TaskExportService:
    """Validates task packages via an isolated adapter and writes safe ZIP archives."""

    def __init__(
        self,
        settings: Settings | None = None,
        adapter: TaskExportAdapter | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._adapter = adapter or HarborTaskAdapter()
        self._settings.exports_dir.mkdir(parents=True, exist_ok=True)

    def build_preview(
        self,
        db: Session,
        task: Task,
        repository: Repository,
        validation_run_id: uuid.UUID | None = None,
    ) -> tuple[AdaptedTaskPackage, ValidationRun | None]:
        validation_run: ValidationRun | None = None
        if validation_run_id is not None:
            validation_run = db.get(ValidationRun, validation_run_id)
            if validation_run is None or validation_run.task_id != task.id:
                raise NotFoundError("Validation run not found for this task")
        else:
            # Prefer latest PASSED validation run, else latest run
            validation_run = db.scalar(
                select(ValidationRun)
                .where(ValidationRun.task_id == task.id, ValidationRun.overall_state == ValidationState.PASSED.value)
                .order_by(ValidationRun.created_at.desc())
            )
            if validation_run is None:
                validation_run = db.scalar(
                    select(ValidationRun)
                    .where(ValidationRun.task_id == task.id)
                    .order_by(ValidationRun.created_at.desc())
                )

        implementation: ReferenceImplementation | None = None
        if validation_run and validation_run.implementation_id:
            implementation = db.get(ReferenceImplementation, validation_run.implementation_id)
        if implementation is None:
            implementation = db.scalar(
                select(ReferenceImplementation)
                .where(ReferenceImplementation.task_id == task.id)
                .order_by(ReferenceImplementation.created_at.desc())
            )

        raw_log_text = ""
        if validation_run and validation_run.raw_log_key:
            try:
                raw_log_text = ValidationEngine(settings=self._settings).read_raw_log(validation_run)
            except NotFoundError:
                raw_log_text = ""

        analysis = db.scalar(
            select(RepoAnalysis)
            .where(RepoAnalysis.repository_id == repository.id)
            .order_by(RepoAnalysis.created_at.desc())
        )
        if isinstance(self._adapter, HarborTaskAdapter):
            adapted = self._adapter.adapt(
                repository=repository,
                task=task,
                implementation=implementation,
                validation_run=validation_run,
                raw_log_text=scrub_secrets_from_text(raw_log_text, self._settings),
                analysis=analysis,
            )
        else:
            adapted = self._adapter.adapt(
                repository=repository,
                task=task,
                implementation=implementation,
                validation_run=validation_run,
                raw_log_text=scrub_secrets_from_text(raw_log_text, self._settings),
            )
        scrubbed_files = {
            path: scrub_secrets_from_text(content, self._settings)
            for path, content in adapted.files.items()
        }
        adapted.files = scrubbed_files
        return adapted, validation_run

    def create_export(
        self,
        db: Session,
        task: Task,
        repository: Repository,
        exported_by_id: uuid.UUID,
        validation_run_id: uuid.UUID | None = None,
    ) -> TaskExport:
        adapted, validation_run = self.build_preview(
            db=db,
            task=task,
            repository=repository,
            validation_run_id=validation_run_id,
        )

        if not adapted.package_valid or validation_run is None:
            raise TaskForgeError(
                f"Export blocked: task package is incomplete ({', '.join(adapted.missing_fields)})",
                status_code=422,
                code="incomplete_export_blocked",
            )

        total_bytes = sum(len(content.encode("utf-8")) for content in adapted.files.values())
        max_bytes = self._settings.max_archive_extraction_mb * 1024 * 1024
        if total_bytes > max_bytes:
            raise TaskForgeError("Export package exceeds maximum configured archive size", status_code=413)

        export_id = uuid.uuid4()
        archive_key = f"{export_id}.zip"
        archive_path = safe_resolve_under(self._settings.exports_dir, archive_key)

        with zipfile.ZipFile(archive_path, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
            for member_path, content in adapted.files.items():
                safe_member = validate_archive_member_path(member_path, self._settings.max_archive_depth)
                zf.writestr(safe_member, content.encode("utf-8"))

        checksum = _sha256_file(archive_path)
        record = TaskExport(
            id=export_id,
            task_id=task.id,
            validation_run_id=validation_run.id,
            exported_by_id=exported_by_id,
            adapter_name=adapted.adapter_name,
            adapter_version=adapted.adapter_version,
            package_valid=True,
            missing_fields=[],
            archive_key=archive_key,
            checksum_sha256=checksum,
            manifest=adapted.manifest,
        )
        db.add(record)
        task.status = TaskStatus.EXPORTED.value
        db.commit()
        db.refresh(record)
        logger.info("task_exported", export_id=str(record.id), task_id=str(task.id), checksum=checksum)
        return record

    def get_archive_path(self, export_record: TaskExport) -> Path:
        if not export_record.archive_key:
            raise NotFoundError("Export archive file is missing")
        path = safe_resolve_under(self._settings.exports_dir, export_record.archive_key)
        if not path.is_file():
            raise NotFoundError("Export archive file not found on storage")
        return path


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def list_exports(
    db: Session,
    owner_id: uuid.UUID | None = None,
    task_id: uuid.UUID | None = None,
) -> list[TaskExport]:
    stmt = (
        select(TaskExport)
        .join(Task, TaskExport.task_id == Task.id)
        .join(Repository, Task.repository_id == Repository.id)
    )
    if owner_id is not None:
        stmt = stmt.where(Repository.owner_id == owner_id)
    if task_id is not None:
        stmt = stmt.where(TaskExport.task_id == task_id)
    stmt = stmt.order_by(TaskExport.created_at.desc())
    return list(db.scalars(stmt))


def get_export_or_404(db: Session, export_id: uuid.UUID) -> TaskExport:
    record = db.get(TaskExport, export_id)
    if record is None:
        raise NotFoundError("Task export not found")
    return record
