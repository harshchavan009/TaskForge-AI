from enum import StrEnum
from typing import Any

from pydantic import BaseModel, Field


class LLMProvider(StrEnum):
    OPENAI = "openai"
    ANTHROPIC = "anthropic"
    GEMINI = "gemini"


class RetryPolicy(BaseModel):
    max_retries: int = Field(default=2, ge=0, le=5)
    initial_backoff_seconds: float = Field(default=0.5, ge=0.0, le=10.0)
    backoff_multiplier: float = Field(default=2.0, ge=1.0, le=4.0)


class TokenUsage(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


class LLMMessage(BaseModel):
    role: str = Field(pattern="^(system|user|assistant)$")
    content: str = Field(min_length=1)


class LLMRequest(BaseModel):
    provider: LLMProvider | None = None
    model: str | None = None
    messages: list[LLMMessage] = Field(min_length=1)
    temperature: float = Field(default=0.2, ge=0.0, le=1.0)
    max_tokens: int = Field(default=2048, ge=1, le=32768)
    timeout_seconds: float | None = Field(default=None, gt=0.0, le=300.0)
    retry_policy: RetryPolicy | None = None
    json_schema: dict[str, Any] | None = None


class LLMResponse(BaseModel):
    provider: LLMProvider
    model: str
    content: str
    parsed_json: dict[str, Any] | None = None
    usage: TokenUsage
    latency_ms: float
    attempts: int
