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
    limit: int | None = Query(default=None, gt=0, description="Most recent N snapshots"),
) -> PortfolioHistoryOut:
    with db_conn(request) as conn:
        snapshots = get_portfolio_snapshots(conn, limit=limit)
    return PortfolioHistoryOut(snapshots=snapshots)
