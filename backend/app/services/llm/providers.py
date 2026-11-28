from typing import Any, Protocol

import httpx

from app.core.config import Settings
from app.schemas.llm import LLMProvider, LLMRequest, TokenUsage


class ProviderTransportError(Exception):
    """Error raised by an LLM provider transport."""

    def __init__(self, message: str, retryable: bool = False, code: str = "provider_error") -> None:
        super().__init__(message)
        self.message = message
        self.retryable = retryable
        self.code = code


class BaseProviderTransport(Protocol):
    def send(self, request: LLMRequest, model: str, timeout: float) -> tuple[str, TokenUsage]:
        ...


def _is_retryable_status(status_code: int) -> bool:
    return status_code in {408, 409, 429, 500, 502, 503, 504}


class OpenAITransport:
    def __init__(self, settings: Settings, client: httpx.Client | None = None) -> None:
        self._api_key = settings.openai_api_key
        self._base_url = settings.openai_base_url.rstrip("/")
        self._client = client

    def send(self, request: LLMRequest, model: str, timeout: float) -> tuple[str, TokenUsage]:
        if not self._api_key:
            raise ProviderTransportError("OPENAI_API_KEY is not configured", retryable=False, code="missing_api_key")

        payload: dict[str, Any] = {
            "model": model,
            "messages": [{"role": m.role, "content": m.content} for m in request.messages],
            "temperature": request.temperature,
            "max_tokens": request.max_tokens,
        }
        if request.json_schema is not None:
            payload["response_format"] = {
                "type": "json_schema",
                "json_schema": {
                    "name": "structured_output",
                    "strict": True,
                    "schema": request.json_schema,
                },
            }

        headers = {
            "Authorization": f"Bearer {self._api_key}",
            "Content-Type": "application/json",
        }
        data = _post_json(f"{self._base_url}/chat/completions", headers, payload, timeout, self._client)
        try:
            content = data["choices"][0]["message"]["content"] or ""
        except (KeyError, IndexError, TypeError) as exc:
            raise ProviderTransportError("Unexpected OpenAI response structure", retryable=False) from exc

        usage_raw = data.get("usage") or {}
        usage = TokenUsage(
            prompt_tokens=int(usage_raw.get("prompt_tokens", 0)),
            completion_tokens=int(usage_raw.get("completion_tokens", 0)),
            total_tokens=int(usage_raw.get("total_tokens", 0)),
        )
        return content, usage


class AnthropicTransport:
    def __init__(self, settings: Settings, client: httpx.Client | None = None) -> None:
        self._api_key = settings.anthropic_api_key
        self._base_url = settings.anthropic_base_url.rstrip("/")
        self._client = client

    def send(self, request: LLMRequest, model: str, timeout: float) -> tuple[str, TokenUsage]:
        if not self._api_key:
            raise ProviderTransportError("ANTHROPIC_API_KEY is not configured", retryable=False, code="missing_api_key")

        system_parts = [m.content for m in request.messages if m.role == "system"]
        messages = [{"role": m.role, "content": m.content} for m in request.messages if m.role != "system"]
        if request.json_schema is not None:
            system_parts.append(
                f"Return valid JSON matching this JSON Schema only:\n{request.json_schema}"
            )

        payload: dict[str, Any] = {
            "model": model,
            "messages": messages,
            "max_tokens": request.max_tokens,
            "temperature": request.temperature,
        }
        if system_parts:
            payload["system"] = "\n\n".join(system_parts)

        headers = {
            "x-api-key": self._api_key,
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
        }
        data = _post_json(f"{self._base_url}/messages", headers, payload, timeout, self._client)
        try:
            blocks = data["content"]
            content = "".join(b.get("text", "") for b in blocks if b.get("type") == "text")
        except (KeyError, TypeError) as exc:
            raise ProviderTransportError("Unexpected Anthropic response structure", retryable=False) from exc

        usage_raw = data.get("usage") or {}
        prompt_tokens = int(usage_raw.get("input_tokens", 0))
        completion_tokens = int(usage_raw.get("output_tokens", 0))
        usage = TokenUsage(
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=prompt_tokens + completion_tokens,
        )
        return content, usage


class GeminiTransport:
    def __init__(self, settings: Settings, client: httpx.Client | None = None) -> None:
        self._api_key = settings.gemini_api_key
        self._base_url = settings.gemini_base_url.rstrip("/")
        self._client = client

    def send(self, request: LLMRequest, model: str, timeout: float) -> tuple[str, TokenUsage]:
        if not self._api_key:
            raise ProviderTransportError("GEMINI_API_KEY is not configured", retryable=False, code="missing_api_key")

        system_parts = [m.content for m in request.messages if m.role == "system"]
        contents = [
            {
                "role": "model" if m.role == "assistant" else "user",
                "parts": [{"text": m.content}],
            }
            for m in request.messages
            if m.role != "system"
        ]
        generation_config: dict[str, Any] = {
            "temperature": request.temperature,
            "maxOutputTokens": request.max_tokens,
        }
        if request.json_schema is not None:
            generation_config["responseMimeType"] = "application/json"
            generation_config["responseSchema"] = request.json_schema

        payload: dict[str, Any] = {
            "contents": contents,
            "generationConfig": generation_config,
        }
        if system_parts:
            payload["systemInstruction"] = {"parts": [{"text": "\n\n".join(system_parts)}]}

        url = f"{self._base_url}/models/{model}:generateContent"
        headers = {
            "x-goog-api-key": self._api_key,
            "Content-Type": "application/json",
        }
        data = _post_json(url, headers, payload, timeout, self._client)
        try:
            parts = data["candidates"][0]["content"]["parts"]
            content = "".join(p.get("text", "") for p in parts)
        except (KeyError, IndexError, TypeError) as exc:
            raise ProviderTransportError("Unexpected Gemini response structure", retryable=False) from exc

        usage_raw = data.get("usageMetadata") or {}
        prompt_tokens = int(usage_raw.get("promptTokenCount", 0))
        completion_tokens = int(usage_raw.get("candidatesTokenCount", 0))
        total_tokens = int(usage_raw.get("totalTokenCount", prompt_tokens + completion_tokens))
        usage = TokenUsage(
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=total_tokens,
        )
        return content, usage


def _post_json(
    url: str,
    headers: dict[str, str],
    payload: dict[str, Any],
    timeout: float,
    client: httpx.Client | None,
) -> dict[str, Any]:
    try:
        if client is not None:
            response = client.post(url, headers=headers, json=payload, timeout=timeout)
        else:
            with httpx.Client(timeout=timeout) as managed_client:
                response = managed_client.post(url, headers=headers, json=payload)
    except httpx.TimeoutException as exc:
        raise ProviderTransportError("LLM request timed out", retryable=True, code="timeout") from exc
    except httpx.HTTPError as exc:
        raise ProviderTransportError("LLM HTTP transport error", retryable=True, code="transport_error") from exc

    if response.status_code >= 400:
        raise ProviderTransportError(
            f"LLM provider returned HTTP {response.status_code}",
            retryable=_is_retryable_status(response.status_code),
            code=f"http_{response.status_code}",
        )
    return response.json()


def build_default_transports(
    settings: Settings,
    client: httpx.Client | None = None,
) -> dict[LLMProvider, BaseProviderTransport]:
    return {
        LLMProvider.OPENAI: OpenAITransport(settings, client=client),
        LLMProvider.ANTHROPIC: AnthropicTransport(settings, client=client),
        LLMProvider.GEMINI: GeminiTransport(settings, client=client),
    }
