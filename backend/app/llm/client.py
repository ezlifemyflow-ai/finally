"""Real LLM call: LiteLLM -> OpenRouter -> Cerebras, with structured output.

Per the project's `cerebras-inference` skill / CLAUDE.md: model
`openrouter/openai/gpt-oss-120b`, routed to the Cerebras inference
provider via `extra_body={"provider": {"order": ["cerebras"]}}`, using
LiteLLM's `response_format=<pydantic model>` for structured outputs.

`OPENROUTER_API_KEY` must be set in the environment for this to work (see
`.env` at the repo root / Docker `--env-file`). This module does not load
`.env` itself -- consistent with how `app.market.factory` reads
`MASSIVE_API_KEY` directly from `os.environ` -- the process environment is
expected to already have it (Docker `--env-file`, or exported in the
shell for local `uv run` / manual smoke testing).

IMPORTANT: `call_llm()` makes a real network call. It must never run
during the automated test suite -- tests set `LLM_MOCK=true` (see
`app.llm.mock` / `app.api.chat`) or monkeypatch `call_llm` directly.
"""

from __future__ import annotations

import logging

from litellm import completion

from .schemas import ChatLLMResponse

logger = logging.getLogger(__name__)

MODEL = "openrouter/openai/gpt-oss-120b"
EXTRA_BODY = {"provider": {"order": ["cerebras"]}}


class LLMResponseError(RuntimeError):
    """Raised when the LLM call fails outright, or its response can't be
    validated against `ChatLLMResponse` (malformed/non-conforming JSON).

    `raw` holds the raw response content when available, for logging/
    debugging -- never surfaced directly to the end user.
    """

    def __init__(self, message: str, raw: str | None = None) -> None:
        super().__init__(message)
        self.raw = raw


def call_llm(messages: list[dict]) -> ChatLLMResponse:
    """Call the chat LLM and return its parsed, schema-validated response.

    Raises `LLMResponseError` if the network/provider call fails, or if
    the model's output doesn't parse as JSON matching `ChatLLMResponse`.
    Callers (see `app.api.chat`) should catch this and degrade gracefully
    rather than letting the request crash.
    """
    try:
        response = completion(
            model=MODEL,
            messages=messages,
            response_format=ChatLLMResponse,
            reasoning_effort="low",
            extra_body=EXTRA_BODY,
        )
        content = response.choices[0].message.content
    except Exception as exc:  # noqa: BLE001 -- any provider/network failure
        raise LLMResponseError(f"LLM call failed: {exc}") from exc

    if not content:
        raise LLMResponseError("LLM returned an empty response.")

    try:
        return ChatLLMResponse.model_validate_json(content)
    except Exception as exc:  # pydantic ValidationError or json decode error
        logger.warning("LLM returned malformed structured output: %s", content)
        raise LLMResponseError(
            f"LLM returned malformed structured output: {exc}", raw=content
        ) from exc
