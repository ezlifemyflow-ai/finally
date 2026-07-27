"""Chat route: POST /api/chat.

Per PLAN.md 8/9, one request:
  1. loads current portfolio + watchlist context and recent chat history,
  2. persists the user's message,
  3. calls the LLM (or, if `LLM_MOCK=true`, `app.llm.mock.build_mock_response`)
     for a structured `{message, trades, watchlist_changes}` reply,
  4. auto-executes every trade/watchlist change in that reply -- no
     confirmation step, per PLAN.md's explicit design choice -- collecting
     per-action success/failure so one bad action doesn't lose the rest,
  5. persists the assistant's reply + executed actions, and
  6. returns the whole thing to the caller.

This route is `async def` because watchlist changes must `await` the
`MarketDataSource` (see `app.services.watchlist`), same reasoning as
`app.api.watchlist`. The (potentially slow, network-bound) LLM call is run
in a threadpool via `run_in_threadpool` so it doesn't block the event loop
for the duration of the request -- `LLM_MOCK` mode skips this since the
mock responder is pure/instant.
"""

from __future__ import annotations

import logging
import os

from fastapi import APIRouter, Request
from fastapi.concurrency import run_in_threadpool

from app.deps import db_conn
from app.llm import LLMResponseError, build_messages, build_mock_response, call_llm
from app.schemas import (
    ChatRequest,
    ChatResponse,
    ChatTradeResult,
    ChatWatchlistResult,
    normalize_ticker,
)
from app.services import (
    TradeError,
    add_ticker_to_watchlist,
    execute_trade,
    get_portfolio_state,
    get_watchlist_with_prices,
    remove_ticker_from_watchlist,
)
from db import get_recent_chat_messages, insert_chat_message

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/chat", tags=["chat"])

_MALFORMED_RESPONSE_MESSAGE = (
    "Sorry, I had trouble understanding the response from the AI model. "
    "Please try rephrasing your message."
)


def _llm_mock_enabled() -> bool:
    """Whether LLM_MOCK mode is active. Re-read per request (not cached at
    import time) so tests can toggle it via monkeypatch.setenv per-test."""
    return os.environ.get("LLM_MOCK", "").strip().lower() == "true"


@router.post("", response_model=ChatResponse)
async def chat(payload: ChatRequest, request: Request) -> ChatResponse:
    price_cache = request.app.state.price_cache
    market_source = request.app.state.market_source

    with db_conn(request) as conn:
        portfolio = get_portfolio_state(conn, price_cache)
        watchlist = get_watchlist_with_prices(conn, price_cache)
        history = get_recent_chat_messages(conn)

        with conn:
            insert_chat_message(conn, "user", payload.message, actions=None)

        if _llm_mock_enabled():
            llm_response = build_mock_response(payload.message, portfolio, watchlist)
        else:
            messages = build_messages(payload.message, portfolio, watchlist, history)
            try:
                llm_response = await run_in_threadpool(call_llm, messages)
            except LLMResponseError:
                logger.exception("LLM call failed or returned malformed output")
                with conn:
                    insert_chat_message(
                        conn,
                        "assistant",
                        _MALFORMED_RESPONSE_MESSAGE,
                        actions={"error": "llm_response_error"},
                    )
                return ChatResponse(message=_MALFORMED_RESPONSE_MESSAGE)

        trade_results: list[ChatTradeResult] = []
        for trade in llm_response.trades:
            try:
                ticker = normalize_ticker(trade.ticker)
            except ValueError as exc:
                trade_results.append(
                    ChatTradeResult(
                        ticker=trade.ticker,
                        side=trade.side,
                        quantity=trade.quantity,
                        status="failed",
                        error=str(exc),
                    )
                )
                continue
            try:
                result = execute_trade(
                    conn, price_cache, ticker=ticker, side=trade.side, quantity=trade.quantity
                )
            except TradeError as exc:
                trade_results.append(
                    ChatTradeResult(
                        ticker=ticker,
                        side=trade.side,
                        quantity=trade.quantity,
                        status="failed",
                        error=str(exc),
                    )
                )
            else:
                trade_results.append(
                    ChatTradeResult(
                        ticker=ticker,
                        side=trade.side,
                        quantity=trade.quantity,
                        price=result["trade"]["price"],
                        status="executed",
                    )
                )

        watchlist_results: list[ChatWatchlistResult] = []
        for change in llm_response.watchlist_changes:
            try:
                ticker = normalize_ticker(change.ticker)
            except ValueError as exc:
                watchlist_results.append(
                    ChatWatchlistResult(
                        ticker=change.ticker,
                        action=change.action,
                        status="failed",
                        error=str(exc),
                    )
                )
                continue
            try:
                if change.action == "add":
                    await add_ticker_to_watchlist(conn, market_source, price_cache, ticker)
                else:
                    await remove_ticker_from_watchlist(conn, market_source, ticker)
            except Exception as exc:  # noqa: BLE001 -- defensive: no typed error today
                watchlist_results.append(
                    ChatWatchlistResult(
                        ticker=ticker, action=change.action, status="failed", error=str(exc)
                    )
                )
            else:
                watchlist_results.append(
                    ChatWatchlistResult(ticker=ticker, action=change.action, status="executed")
                )

        actions = {
            "trades_executed": [
                t.model_dump() for t in trade_results if t.status == "executed"
            ],
            "trades_failed": [t.model_dump() for t in trade_results if t.status == "failed"],
            "watchlist_changes_executed": [
                w.model_dump() for w in watchlist_results if w.status == "executed"
            ],
            "watchlist_changes_failed": [
                w.model_dump() for w in watchlist_results if w.status == "failed"
            ],
        }
        with conn:
            insert_chat_message(conn, "assistant", llm_response.message, actions=actions)

    return ChatResponse(
        message=llm_response.message, trades=trade_results, watchlist_changes=watchlist_results
    )
