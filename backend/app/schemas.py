"""Pydantic request/response models for the REST API.

These are pure data-shape/validation concerns. Business logic (trade
validation, P&L math, portfolio valuation) lives in ``app.services``.
"""

from __future__ import annotations

import re
from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field, field_validator

_TICKER_RE = re.compile(r"^[A-Z]{1,10}(\.[A-Z]{1,2})?$")


def normalize_ticker(raw: str) -> str:
    """Uppercase/strip a ticker and validate its shape.

    Shared by request schemas and any service code that accepts a raw
    ticker string from a caller that isn't going through Pydantic (e.g.
    the LLM engineer's chat handler calling service functions directly).
    """
    ticker = raw.strip().upper()
    if not ticker or not _TICKER_RE.match(ticker):
        raise ValueError(f"'{raw}' is not a valid ticker symbol")
    return ticker


class TradeSide(str, Enum):
    buy = "buy"
    sell = "sell"


# --- Requests ----------------------------------------------------------------


class TradeRequest(BaseModel):
    ticker: str
    quantity: float = Field(gt=0, description="Number of shares (fractional allowed)")
    side: TradeSide

    @field_validator("ticker")
    @classmethod
    def _validate_ticker(cls, v: str) -> str:
        return normalize_ticker(v)


class WatchlistAddRequest(BaseModel):
    ticker: str

    @field_validator("ticker")
    @classmethod
    def _validate_ticker(cls, v: str) -> str:
        return normalize_ticker(v)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)


# --- Responses -----------------------------------------------------------------


class PositionOut(BaseModel):
    ticker: str
    quantity: float
    avg_cost: float
    current_price: float
    has_live_price: bool
    market_value: float
    unrealized_pnl: float
    pnl_percent: float


class PortfolioOut(BaseModel):
    cash_balance: float
    positions: list[PositionOut]
    total_value: float


class TradeExecuted(BaseModel):
    id: str
    ticker: str
    side: TradeSide
    quantity: float
    price: float
    executed_at: str


class TradeResponse(BaseModel):
    trade: TradeExecuted
    portfolio: PortfolioOut


class SnapshotOut(BaseModel):
    id: str
    total_value: float
    recorded_at: str


class PortfolioHistoryOut(BaseModel):
    snapshots: list[SnapshotOut]


class WatchlistItemOut(BaseModel):
    ticker: str
    added_at: str
    price: float | None = None
    previous_price: float | None = None
    change: float | None = None
    change_percent: float | None = None
    direction: str | None = None


class WatchlistOut(BaseModel):
    tickers: list[WatchlistItemOut]


class HealthOut(BaseModel):
    status: str


class ChatTradeResult(BaseModel):
    """Outcome of one trade the LLM asked to execute, for the `/api/chat` response."""

    ticker: str
    side: Literal["buy", "sell"]
    quantity: float
    price: float | None = None
    status: Literal["executed", "failed"]
    error: str | None = None


class ChatWatchlistResult(BaseModel):
    """Outcome of one watchlist change the LLM asked to make, for the `/api/chat` response."""

    ticker: str
    action: Literal["add", "remove"]
    status: Literal["executed", "failed"]
    error: str | None = None


class ChatResponse(BaseModel):
    message: str
    trades: list[ChatTradeResult] = Field(default_factory=list)
    watchlist_changes: list[ChatWatchlistResult] = Field(default_factory=list)
