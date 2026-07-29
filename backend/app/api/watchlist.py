"""Watchlist routes.

POST/DELETE here are `async def` (unlike the mostly-sync portfolio
routes) because they must `await` the `MarketDataSource` add/remove
calls, which touch the asyncio-driven simulator/poller background task.
The DB half of the work inside them is still a plain synchronous
sqlite3 call, executed inline rather than via `run_in_threadpool` --
acceptable here per the project brief, since a local sqlite3 call
against a small DB is fast enough not to meaningfully block the event
loop. See `backend/CLAUDE.md`.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request, Response, status

from app.deps import db_conn
from app.schemas import WatchlistAddRequest, WatchlistItemOut, WatchlistOut, normalize_ticker
from app.services import (
    add_ticker_to_watchlist,
    get_watchlist_with_prices,
    remove_ticker_from_watchlist,
)

router = APIRouter(prefix="/api/watchlist", tags=["watchlist"])


@router.get("", response_model=WatchlistOut)
def get_watchlist_route(request: Request) -> WatchlistOut:
    with db_conn(request) as conn:
        items = get_watchlist_with_prices(conn, request.app.state.price_cache)
    return WatchlistOut(tickers=items)


@router.post("", response_model=WatchlistItemOut, status_code=status.HTTP_201_CREATED)
async def add_ticker_route(payload: WatchlistAddRequest, request: Request) -> WatchlistItemOut:
    with db_conn(request) as conn:
        try:
            item = await add_ticker_to_watchlist(
                conn,
                request.app.state.market_source,
                request.app.state.price_cache,
                payload.ticker,
            )
        # 400, not the 422 the DELETE route below uses: the payload is
        # well-formed here (Pydantic already validated the ticker's shape and
        # would have returned 422 before this handler ran), so a watchlist-cap
        # rejection is a business-rule violation -- the same treatment
        # `TradeError` gets in `app/api/portfolio.py`. Without this the
        # service's ValueError escaped uncaught and surfaced as a 500.
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    return WatchlistItemOut(**item)


@router.delete("/{ticker}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_ticker_route(ticker: str, request: Request) -> Response:
    try:
        ticker = normalize_ticker(ticker)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    with db_conn(request) as conn:
        await remove_ticker_from_watchlist(conn, request.app.state.market_source, ticker)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
