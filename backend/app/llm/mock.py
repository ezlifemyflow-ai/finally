"""Deterministic mock responder for `LLM_MOCK=true` mode.

Per PLAN.md 5/9, when the `LLM_MOCK` env var is `"true"`, `/api/chat`
skips the real OpenRouter/Cerebras call entirely and uses
`build_mock_response()` instead. This exists so E2E tests (and local dev
without an API key) get fast, free, fully deterministic behavior -- but
still exercise the *real* trade execution / watchlist / DB plumbing
downstream in `app.api.chat`. Only the "creativity" (what a real LLM would
say/decide) is mocked; nothing about validation, execution, or persistence
is skipped.

Exact mock behavior (read this before writing E2E assertions against it):

1. The user's message is scanned for a ticker-looking token:
   a. First preference: any whitespace-delimited token in the *original*
      message that is written in all caps and 2-5 letters (e.g. "buy
      AAPL" -> "AAPL"). This is validated/normalized via
      `app.schemas.normalize_ticker`. The length-2 floor deliberately
      excludes the common English capitalized pronoun "I" (and similar
      single-letter false positives); genuine single-letter tickers (e.g.
      "V") are still reachable via (b).
   b. Fallback: any token that case-insensitively matches a ticker
      currently on the watchlist (e.g. "buy some apple stock" won't match,
      but "buy aapl" will, if AAPL is on the watchlist; "buy v" matches if
      V is on the watchlist).
   c. If no ticker-looking token is found, no trade/watchlist action is
      taken (see case 5 below).
2. If a ticker was found AND the message contains the substring "buy"
   (case-insensitive): mock response is a single BUY trade for
   `MOCK_TRADE_QUANTITY` (5) shares of that ticker.
3. Else if a ticker was found AND the message contains "sell": mock
   response is a single SELL trade for `MOCK_TRADE_QUANTITY` (5) shares.
   (If the user doesn't actually own 5+ shares, `app.api.chat` will report
   it as a failed trade with the real `TradeError` message -- this is
   intentional so insufficient-shares handling stays testable under mock
   mode too.)
4. Else if a ticker was found AND the message contains "remove" or
   "unwatch": mock response removes that ticker from the watchlist.
5. Else if a ticker was found AND the message contains "watch" (and did
   not match case 4): mock response adds that ticker to the watchlist.
6. Otherwise (no ticker found, or none of the above keywords matched): a
   canned analytical `message` summarizing the *real* portfolio context
   passed in (cash balance, total value, position count, best performer)
   is returned with no trades/watchlist changes.

Every mock message is prefixed with "[mock]" so it's unmistakable in the
UI/logs that this wasn't a real LLM call.
"""

from __future__ import annotations

import re

from app.schemas import normalize_ticker

from .schemas import ChatLLMResponse, TradeAction, WatchlistAction

MOCK_TRADE_QUANTITY = 5.0

_TOKEN_RE = re.compile(r"[A-Za-z]+")


def _find_ticker(message: str, watchlist: list[dict]) -> str | None:
    """Find a ticker-looking token in `message`. See module docstring for rules."""
    tokens = _TOKEN_RE.findall(message)

    for token in tokens:
        if token.isupper() and 2 <= len(token) <= 5:
            try:
                return normalize_ticker(token)
            except ValueError:
                continue

    watchlist_tickers = {item["ticker"] for item in watchlist}
    for token in tokens:
        if token.upper() in watchlist_tickers:
            return token.upper()

    return None


def _canned_summary(portfolio: dict, watchlist: list[dict]) -> str:
    cash = portfolio["cash_balance"]
    total = portfolio["total_value"]
    positions = portfolio["positions"]

    if positions:
        top = max(positions, key=lambda p: p["unrealized_pnl"])
        position_detail = (
            f"You hold {len(positions)} position(s) worth "
            f"${total - cash:,.2f} in market value. Your best performer is "
            f"{top['ticker']} at {top['pnl_percent']:.2f}% unrealized P&L."
        )
    else:
        position_detail = "You hold no open positions yet."

    return (
        f"[mock] Portfolio snapshot: ${total:,.2f} total value "
        f"(${cash:,.2f} cash available). {position_detail} "
        f"Watching {len(watchlist)} ticker(s). Ask me to buy or sell a "
        f"ticker, or add/remove one from your watchlist, and I'll do it."
    )


def build_mock_response(user_message: str, portfolio: dict, watchlist: list[dict]) -> ChatLLMResponse:
    """Deterministic stand-in for a real LLM call. See module docstring."""
    lower_message = user_message.lower()
    ticker = _find_ticker(user_message, watchlist)

    if ticker and "buy" in lower_message:
        return ChatLLMResponse(
            message=f"[mock] Buying {MOCK_TRADE_QUANTITY:g} shares of {ticker} as requested.",
            trades=[TradeAction(ticker=ticker, side="buy", quantity=MOCK_TRADE_QUANTITY)],
        )

    if ticker and "sell" in lower_message:
        return ChatLLMResponse(
            message=f"[mock] Selling {MOCK_TRADE_QUANTITY:g} shares of {ticker} as requested.",
            trades=[TradeAction(ticker=ticker, side="sell", quantity=MOCK_TRADE_QUANTITY)],
        )

    if ticker and ("remove" in lower_message or "unwatch" in lower_message):
        return ChatLLMResponse(
            message=f"[mock] Removed {ticker} from your watchlist.",
            watchlist_changes=[WatchlistAction(ticker=ticker, action="remove")],
        )

    if ticker and "watch" in lower_message:
        return ChatLLMResponse(
            message=f"[mock] Added {ticker} to your watchlist.",
            watchlist_changes=[WatchlistAction(ticker=ticker, action="add")],
        )

    return ChatLLMResponse(message=_canned_summary(portfolio, watchlist))
