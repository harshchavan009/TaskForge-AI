import pytest
from pydantic import BaseModel
from sqlalchemy import select

from app.core.config import get_settings
from app.db.models.task import LLMUsageLog
from app.schemas.llm import LLMMessage, LLMProvider, LLMRequest, RetryPolicy, TokenUsage
from app.services.llm.adapter import LLMProviderError, ProviderIndependentLLMAdapter
from app.services.llm.providers import ProviderTransportError


class SampleOutput(BaseModel):
    summary: str
    score: int


class FakeTransport:
    def __init__(self, responses: list[object]) -> None:
        self._responses = list(responses)
        self.calls = 0

    def send(self, request: LLMRequest, model: str, timeout: float) -> tuple[str, TokenUsage]:
        self.calls += 1
        item = self._responses.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


def test_llm_adapter_structured_output_and_bounded_retry(db_session) -> None:
    transport = FakeTransport(
        [
            ProviderTransportError("transient 503", retryable=True, code="http_503"),
            (
                '{"summary": "Add pagination", "score": 9}',
                TokenUsage(prompt_tokens=100, completion_tokens=20, total_tokens=120),
            ),
        ]
    )
    adapter = ProviderIndependentLLMAdapter(
        settings=get_settings(),
        transports={LLMProvider.OPENAI: transport},
    )
    req = LLMRequest(
        provider=LLMProvider.OPENAI,
        model="gpt-4o-mini",
        messages=[LLMMessage(role="user", content="Propose feature")],
        retry_policy=RetryPolicy(max_retries=2, initial_backoff_seconds=0.0),
    )
    parsed, resp = adapter.complete_structured(req, SampleOutput, db=db_session)

    assert parsed.summary == "Add pagination"
    assert parsed.score == 9
    assert resp.attempts == 2
    assert resp.usage.total_tokens == 120
    assert transport.calls == 2

    logs = list(db_session.scalars(select(LLMUsageLog)))
    assert len(logs) == 1
    assert logs[0].success is True
    assert logs[0].total_tokens == 120


def test_llm_adapter_stops_after_max_retries_and_logs_failure(db_session) -> None:
    transport = FakeTransport(
        [
            ProviderTransportError("timeout 1", retryable=True, code="timeout"),
            ProviderTransportError("timeout 2", retryable=True, code="timeout"),
        ]
    )
    adapter = ProviderIndependentLLMAdapter(
        settings=get_settings(),
        transports={LLMProvider.ANTHROPIC: transport},
    )
    req = LLMRequest(
        provider=LLMProvider.ANTHROPIC,
        model="claude-3-5-sonnet-latest",
        messages=[LLMMessage(role="user", content="Hello")],
        retry_policy=RetryPolicy(max_retries=1, initial_backoff_seconds=0.0),
    )
    with pytest.raises(LLMProviderError):
        adapter.complete(req, db=db_session)

    assert transport.calls == 2
    logs = list(db_session.scalars(select(LLMUsageLog)))
    assert len(logs) == 1
    assert logs[0].success is False
    assert logs[0].error_code == "timeout"
