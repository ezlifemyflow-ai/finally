"""FastAPI entrypoint for the FinAlly backend.

Run locally:
    uv run uvicorn app.main:app --reload --port 8000

See `backend/CLAUDE.md` for the API layer conventions (DB-connection-per-
request, where trade/valuation logic lives, etc).
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.api.chat import router as chat_router
from app.api.health import router as health_router
from app.api.portfolio import router as portfolio_router
from app.api.watchlist import router as watchlist_router
from app.db_utils import open_conn
from app.market import MarketDataSource, PriceCache, create_market_data_source, create_stream_router
from app.services import get_portfolio_state
from db import get_connection, get_watchlist, init_db, insert_portfolio_snapshot

logger = logging.getLogger(__name__)

SNAPSHOT_INTERVAL_SECONDS = 30.0


async def _snapshot_loop(price_cache: PriceCache, db_path: str | Path | None, interval: float) -> None:
    """Background task: record a portfolio snapshot every `interval` seconds.

    Per PLAN.md 7, snapshots also happen immediately after every trade --
    that one is handled inline inside `services.portfolio.execute_trade`,
    not here. This loop only covers the steady 30s cadence.
    """
    while True:
        await asyncio.sleep(interval)
        try:
            conn = open_conn(db_path)
            try:
                state = get_portfolio_state(conn, price_cache)
                with conn:
                    insert_portfolio_snapshot(conn, state["total_value"])
            finally:
                conn.close()
        except Exception:
            # A single failed snapshot shouldn't kill the background task.
            logger.exception("Portfolio snapshot loop iteration failed")


def create_app(
    *,
    db_path: str | Path | None = None,
    price_cache: PriceCache | None = None,
    market_source: MarketDataSource | None = None,
    snapshot_interval: float = SNAPSHOT_INTERVAL_SECONDS,
) -> FastAPI:
    """Build the FastAPI app.

    Parameters allow tests to inject an isolated `db_path` (a real
    temp-file path -- see `app.db_utils.open_conn` for why `:memory:`
    isn't supported) and a fake/deterministic `market_source` /
    `price_cache` instead of the real env-selected simulator, without
    duplicating the wiring below. Production use (`app = create_app()`)
    takes all the defaults.
    """
    if db_path is not None and str(db_path) == ":memory:":
        # See app.db_utils.open_conn's docstring: per-request connections
        # can't share an in-memory DB with the one-time init_db() call
        # below. Use a real temp-file path in tests instead.
        raise ValueError(
            "create_app(db_path=':memory:') is not supported -- use a real temp-file "
            "path (e.g. tmp_path / 'finally.db' in tests)."
        )

    cache = price_cache if price_cache is not None else PriceCache()
    source = market_source if market_source is not None else create_market_data_source(cache)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        init_db(db_path)

        conn = get_connection(db_path)
        try:
            tickers = [row["ticker"] for row in get_watchlist(conn)]
        finally:
            conn.close()

        await source.start(tickers)

        app.state.price_cache = cache
        app.state.market_source = source
        app.state.db_path = db_path

        snapshot_task = asyncio.create_task(
            _snapshot_loop(cache, db_path, snapshot_interval), name="portfolio-snapshot-loop"
        )
        try:
            yield
        finally:
            snapshot_task.cancel()
            with suppress(asyncio.CancelledError):
                await snapshot_task
            await source.stop()

    app = FastAPI(title="FinAlly API", lifespan=lifespan)

    # Market data SSE stream (already implemented in app/market/stream.py).
    app.include_router(create_stream_router(cache))

    # Portfolio / watchlist / chat / health REST routes.
    app.include_router(portfolio_router)
    app.include_router(watchlist_router)
    app.include_router(chat_router)
    app.include_router(health_router)

    # Static frontend (Next.js `output: 'export'`), mounted LAST so it never
    # shadows the /api/* routes registered above. Resolved via `Path(__file__)`
    # (three levels up from this file: app/main.py -> app -> backend -> repo
    # root) rather than a cwd-relative "frontend/out", for the same reason
    # `backend/db/connection.py`'s DEFAULT_DB_PATH does the same walk-up: it
    # must resolve identically regardless of the process's working directory,
    # both in local dev (backend/ as cwd) and in the container, where the
    # Dockerfile places the export at /app/frontend/out, a sibling of
    # /app/backend (mirroring this same repo-root-relative layout).
    frontend_dir = Path(__file__).resolve().parent.parent.parent / "frontend" / "out"
    if frontend_dir.is_dir():
        app.mount("/", StaticFiles(directory=str(frontend_dir), html=True), name="static")
    else:
        logger.warning("Frontend static export not found at %s -- '/' will 404.", frontend_dir)

    return app


app = create_app()
