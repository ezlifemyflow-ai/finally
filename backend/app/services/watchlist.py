"""Watchlist management business logic.

Adding/removing a ticker touches two independent systems that must both
be updated: the DB (source of truth for what's persisted) and the live
``MarketDataSource`` (which needs to know to start/stop producing prices
for it). These functions do both, so callers -- the watchlist routes,
and later the LLM chat engine -- only need one call site.

``MarketDataSource.add_ticker`` / ``remove_ticker`` are async (they touch
the asyncio-driven simulator/poller), so these wrapper functions are
async too, even though the DB half of the work is a plain sync sqlite3
call.
"""

from __future__ import annotations

from app.market import MarketDataSource, PriceCache
from db import (
    DEFAULT_USER_ID,
    add_watchlist_ticker,
    get_watchlist,
    remove_watchlist_ticker,
)

#: Hard cap on how many tickers one watchlist may hold (decision D-06).
#: Every watched ticker permanently adds per-tick work to the GBM simulator
#: and enlarges every `/api/stream/prices` SSE payload -- the stream pushes
#: all known tickers on each tick -- so an unbounded watchlist is an unbounded
#: streaming cost for every connected client. 25 is 2.5x the 10-ticker default
#: seed watchlist in `db/seed.py`: generous for a single user, still bounded.
MAX_WATCHLIST_SIZE = 25


def _to_item(row: dict, price_cache: PriceCache) -> dict:
    update = price_cache.get(row["ticker"])
    if update is None:
        return {
            "ticker": row["ticker"],
            "added_at": row["added_at"],
            "price": None,
            "previous_price": None,
            "change": None,
            "change_percent": None,
            "direction": None,
        }
    return {
        "ticker": row["ticker"],
        "added_at": row["added_at"],
        "price": update.price,
        "previous_price": update.previous_price,
        "change": update.change,
        "change_percent": update.change_percent,
        "direction": update.direction,
    }


def get_watchlist_with_prices(
    conn, price_cache: PriceCache, user_id: str = DEFAULT_USER_ID
) -> list[dict]:
    """Current watchlist tickers merged with their latest cached prices.

    A ticker with no cached price yet (e.g. just added, or using the
    Massive source which only seeds prices on its next poll) is included
    with null price fields rather than omitted.
    """
    return [_to_item(row, price_cache) for row in get_watchlist(conn, user_id)]


async def add_ticker_to_watchlist(
    conn,
    market_source: MarketDataSource,
    price_cache: PriceCache,
    ticker: str,
    user_id: str = DEFAULT_USER_ID,
) -> dict:
    """Add a ticker to the watchlist: persist it, then tell the market data source.

    Idempotent -- re-adding an already-watched ticker is a no-op on the DB
    side (per ``db.add_watchlist_ticker``) and ``MarketDataSource.add_ticker``
    is documented as a no-op if already present.

    Raises:
        ValueError: if the watchlist already holds ``MAX_WATCHLIST_SIZE``
            tickers and ``ticker`` is not already on it. Deliberately a plain
            ``ValueError`` with a human-readable message -- the same contract
            as ``TradeError`` -- so both callers can surface the text
            verbatim: the REST route as an HTTP 400 ``detail``, and the chat
            route as a failed ``watchlist_changes`` entry's ``error``.
            Re-adding an EXISTING ticker at the cap still succeeds; the
            idempotency contract above is unchanged by the cap.
    """
    ticker = ticker.strip().upper()
    existing = get_watchlist(conn, user_id)
    # Gate on NEWNESS, not on the row count alone: a bare `len(...) >= MAX`
    # check would break the idempotency contract above, turning a harmless
    # user/LLM retry of an already-watched ticker into an error as soon as the
    # watchlist filled up. Membership is compared after `.strip().upper()`
    # because the DB stores tickers uppercased. Enforced here rather than in
    # the route layer so chat-driven adds traverse the identical check.
    if len(existing) >= MAX_WATCHLIST_SIZE and not any(r["ticker"] == ticker for r in existing):
        raise ValueError(
            f"Watchlist is full ({MAX_WATCHLIST_SIZE} tickers max). "
            f"Remove a ticker before adding {ticker}."
        )
    with conn:
        add_watchlist_ticker(conn, ticker, user_id)
    await market_source.add_ticker(ticker)

    rows = get_watchlist(conn, user_id)
    row = next((r for r in rows if r["ticker"] == ticker), None)
    assert row is not None  # just inserted (or already present)
    return _to_item(row, price_cache)


async def remove_ticker_from_watchlist(
    conn,
    market_source: MarketDataSource,
    ticker: str,
    user_id: str = DEFAULT_USER_ID,
) -> None:
    """Remove a ticker from the watchlist: tell the market data source, then persist.

    No-op (does not raise) if the ticker wasn't on the watchlist -- mirrors
    the underlying DB helper's idempotent semantics.
    """
    ticker = ticker.strip().upper()
    await market_source.remove_ticker(ticker)
    with conn:
        remove_watchlist_ticker(conn, ticker, user_id)
