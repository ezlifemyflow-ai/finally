"""Portfolio, trade, and history routes.

Route handlers here are defined as plain `def` (not `async def`). FastAPI/
Starlette runs sync route functions in a threadpool automatically, which
is the simplest safe way to call blocking sqlite3 code from within an
async ASGI app without explicit `run_in_threadpool` calls at every call
site. These handlers do no `await`-requiring work (all DB + PriceCache
reads/writes are synchronous), so this is a clean fit -- see
`backend/CLAUDE.md` for the fuller rationale and where this convention
changes (watchlist add/remove, which must await the async market data
source).
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request

from app.deps import db_conn
from app.schemas import PortfolioHistoryOut, PortfolioOut, TradeRequest, TradeResponse
from app.services import TradeError, execute_trade, get_portfolio_state
from db import get_portfolio_snapshots

#: Default cap on GET /api/portfolio/history when the caller omits ?limit.
#: Snapshots accrue every 30s (`app.main.SNAPSHOT_INTERVAL_SECONDS`) plus one
#: per trade, forever -- a long-running container therefore has an
#: ever-growing `portfolio_snapshots` table and an unpaginated request would
#: return all of it. 500 rows is roughly 4.2 hours of history, enough for the
#: P&L chart while keeping the default response bounded. Response-size policy
#: lives here rather than in `db/crud.py`, which is deliberately policy-free
#: (see its module docstring). An explicit `?limit` still overrides this, with
#: no server-side ceiling -- intentional per decision D-05.
DEFAULT_HISTORY_LIMIT = 500

router = APIRouter(prefix="/api/portfolio", tags=["portfolio"])


@router.get("", response_model=PortfolioOut)
def get_portfolio(request: Request) -> PortfolioOut:
    with db_conn(request) as conn:
        state = get_portfolio_state(conn, request.app.state.price_cache)
    return PortfolioOut(**state)


@router.post("/trade", response_model=TradeResponse)
def trade(payload: TradeRequest, request: Request) -> TradeResponse:
    with db_conn(request) as conn:
        try:
            result = execute_trade(
                conn,
                request.app.state.price_cache,
                ticker=payload.ticker,
                side=payload.side.value,
                quantity=payload.quantity,
            )
        except TradeError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    return TradeResponse(trade=result["trade"], portfolio=result["portfolio"])


@router.get("/history", response_model=PortfolioHistoryOut)
def history(
    request: Request,
    limit: int = Query(
        default=DEFAULT_HISTORY_LIMIT, gt=0, description="Most recent N snapshots (default 500)"
    ),
) -> PortfolioHistoryOut:
    with db_conn(request) as conn:
        snapshots = get_portfolio_snapshots(conn, limit=limit)
    return PortfolioHistoryOut(snapshots=snapshots)
