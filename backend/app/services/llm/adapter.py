import json
import time
from typing import TypeVar
import uuid

from pydantic import BaseModel, ValidationError
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import ExternalServiceError
from app.core.logging import get_logger
from app.db.models.task import LLMUsageLog
from app.schemas.llm import LLMProvider, LLMRequest, LLMResponse, RetryPolicy, TokenUsage
from app.services.llm.providers import BaseProviderTransport, ProviderTransportError, build_default_transports

logger = get_logger("taskforge.llm")

SchemaT = TypeVar("SchemaT", bound=BaseModel)


class LLMProviderError(ExternalServiceError):
    """Raised when an LLM request fails after bounded retries."""


class ProviderIndependentLLMAdapter:
    """Provider-independent LLM adapter with structured output, bounded retries, timeouts, and token tracking."""

    def __init__(
        self,
        settings: Settings | None = None,
        transports: dict[LLMProvider, BaseProviderTransport] | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._custom_transport_override = transports is not None
        self._transports = transports or build_default_transports(self._settings)

    def complete(
        self,
        request: LLMRequest,
        db: Session | None = None,
        workflow_run_id: uuid.UUID | None = None,
        task_set_id: uuid.UUID | None = None,
        task_id: uuid.UUID | None = None,
        stage: str | None = None,
    ) -> LLMResponse:
        provider = request.provider or LLMProvider(self._settings.llm_default_provider)
        model = request.model or self._settings.llm_default_model
        timeout = request.timeout_seconds or self._settings.llm_timeout_seconds
        retry_policy = request.retry_policy or RetryPolicy(max_retries=self._settings.llm_max_retries)

        transport = self._transports.get(provider)
        if transport is None:
            raise LLMProviderError(f"Unsupported LLM provider: {provider.value}")

        backoff = retry_policy.initial_backoff_seconds
        last_error: ProviderTransportError | None = None
        start = time.perf_counter()

        for attempt in range(1, retry_policy.max_retries + 2):
            try:
                content, usage = transport.send(request, model=model, timeout=timeout)
                parsed_json = None
                if request.json_schema is not None:
                    parsed_json = _extract_json_object(content)

                latency_ms = round((time.perf_counter() - start) * 1000, 2)
                self._record_usage(
                    db=db,
                    workflow_run_id=workflow_run_id,
                    task_set_id=task_set_id,
                    task_id=task_id,
                    stage=stage,
                    provider=provider.value,
                    model=model,
                    usage=usage,
                    latency_ms=latency_ms,
                    success=True,
                    error_code=None,
                )
                return LLMResponse(
                    provider=provider,
                    model=model,
                    content=content,
                    parsed_json=parsed_json,
                    usage=usage,
                    latency_ms=latency_ms,
                    attempts=attempt,
                )
            except ProviderTransportError as exc:
                last_error = exc
                if not exc.retryable or attempt > retry_policy.max_retries:
                    break
                logger.warning(
                    "llm_retry",
                    provider=provider.value,
                    model=model,
                    attempt=attempt,
                    error_code=exc.code,
                )
                if backoff > 0:
                    time.sleep(min(backoff, 10.0))
                backoff *= retry_policy.backoff_multiplier
            except ValueError as exc:
                last_error = ProviderTransportError(str(exc), retryable=False, code="invalid_structured_output")
                break

        latency_ms = round((time.perf_counter() - start) * 1000, 2)
        error_code = last_error.code if last_error else "unknown_error"
        self._record_usage(
            db=db,
            workflow_run_id=workflow_run_id,
            task_set_id=task_set_id,
            task_id=task_id,
            stage=stage,
            provider=provider.value,
            model=model,
            usage=TokenUsage(),
            latency_ms=latency_ms,
            success=False,
            error_code=error_code,
        )
        raise LLMProviderError(last_error.message if last_error else "LLM invocation failed")

    def complete_structured(
        self,
        request: LLMRequest,
        output_model: type[SchemaT],
        db: Session | None = None,
        workflow_run_id: uuid.UUID | None = None,
        task_set_id: uuid.UUID | None = None,
        task_id: uuid.UUID | None = None,
        stage: str | None = None,
    ) -> tuple[SchemaT, LLMResponse]:
        """Run completion enforcing a Pydantic output schema."""
        enriched = request.model_copy(update={"json_schema": output_model.model_json_schema()})
        response = self.complete(
            enriched,
            db=db,
            workflow_run_id=workflow_run_id,
            task_set_id=task_set_id,
            task_id=task_id,
            stage=stage,
        )
        if response.parsed_json is None:
            raise LLMProviderError("Model output did not contain valid JSON")
        try:
            validated = output_model.model_validate(response.parsed_json)
        except ValidationError as exc:
            raise LLMProviderError(f"Structured output failed schema validation: {exc.error_count()} error(s)") from exc
        return validated, response

    @staticmethod
    def _record_usage(
        db: Session | None,
        workflow_run_id: uuid.UUID | None,
        provider: str,
        model: str,
        usage: TokenUsage,
        latency_ms: float,
        success: bool,
        error_code: str | None,
        task_set_id: uuid.UUID | None = None,
        task_id: uuid.UUID | None = None,
        stage: str | None = None,
    ) -> None:
        if db is None:
            return
        log_entry = LLMUsageLog(
            workflow_run_id=workflow_run_id,
            task_set_id=task_set_id,
            task_id=task_id,
            stage=stage,
            provider=provider,
            model=model,
            prompt_tokens=usage.prompt_tokens,
            completion_tokens=usage.completion_tokens,
            total_tokens=usage.total_tokens,
            latency_ms=latency_ms,
            success=success,
            error_code=error_code,
        )
        db.add(log_entry)
        db.commit()


def _extract_json_object(raw: str) -> dict:
    text = raw.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if len(lines) >= 3:
            text = "\n".join(lines[1:-1]).strip()
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError as exc:
        raise ValueError("LLM structured response was not valid JSON") from exc
    if not isinstance(parsed, dict):
        raise ValueError("LLM structured response must be a JSON object")
    return parsed
