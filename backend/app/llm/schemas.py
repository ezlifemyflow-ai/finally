"""Structured-output schema the LLM is asked to produce.

This is deliberately separate from `app.schemas` (the HTTP request/response
contract for `/api/chat`): this module describes what we ask the *model*
to return; `app.schemas` describes what our *API* returns to the frontend
after we've validated the model's output and executed any actions. They
happen to look similar but serve different layers and evolve independently.

`ChatLLMResponse` is passed directly as `response_format=` to LiteLLM's
`completion()` call (see `app.llm.client`), per the cerebras-inference
skill -- LiteLLM/OpenRouter/Cerebras use it to constrain the model's JSON
output, and we validate the returned JSON string against this same model.

Per PLAN.md 9, the schema is:
    {
      "message": "conversational text",
      "trades": [{"ticker": "AAPL", "side": "buy", "quantity": 10}],
      "watchlist_changes": [{"ticker": "PYPL", "action": "add"}]
    }

`trades` and `watchlist_changes` are optional (default to empty lists).
Ticker strings are intentionally *not* strictly validated here (no regex/
normalization) -- a hallucinated or malformed ticker shouldn't make the
*entire* structured response fail Pydantic validation (which would count
as a fully malformed LLM response and lose the conversational `message`
too). Instead, `app.api.chat` normalizes/validates each ticker individually
while executing trades/watchlist changes, so one bad entry is reported as
a single failed action rather than nuking the whole reply.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


class TradeAction(BaseModel):
    ticker: str
    side: Literal["buy", "sell"]
    quantity: float = Field(gt=0)


class WatchlistAction(BaseModel):
    ticker: str
    action: Literal["add", "remove"]


class ChatLLMResponse(BaseModel):
    message: str
    trades: list[TradeAction] = Field(default_factory=list)
    watchlist_changes: list[WatchlistAction] = Field(default_factory=list)
