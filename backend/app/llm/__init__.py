"""LLM chat assistant subsystem for FinAlly.

Public API:
    call_llm            - Real LiteLLM/OpenRouter/Cerebras call, structured output
    LLMResponseError    - Raised when the LLM call fails or returns malformed output
    build_mock_response - Deterministic LLM_MOCK=true responder
    build_messages      - Assembles the system/context/history/user message list
    ChatLLMResponse     - Structured-output schema the LLM must produce
    TradeAction, WatchlistAction - Sub-models of ChatLLMResponse
"""

from .client import LLMResponseError, call_llm
from .mock import build_mock_response
from .prompts import build_messages
from .schemas import ChatLLMResponse, TradeAction, WatchlistAction

__all__ = [
    "call_llm",
    "LLMResponseError",
    "build_mock_response",
    "build_messages",
    "ChatLLMResponse",
    "TradeAction",
    "WatchlistAction",
]
