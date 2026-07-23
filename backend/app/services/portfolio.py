"""Portfolio valuation and trade execution business logic.

This module has no FastAPI dependency -- it works with a plain
``sqlite3.Connection`` (see ``db.get_connection``) and an
``app.market.PriceCache``. That makes ``execute_trade`` directly
importable by other engineers (e.g. the LLM chat engineer, who needs to
execute trades the assistant decides on) without going through HTTP.

Design notes:
- Fractional shares are supported (per PLAN.md), so all quantity
  comparisons use a small epsilon tolerance rather than exact equality,
  to avoid floating-point false negatives/positives (e.g. "sell all"
  leaving a position at 1e-16 shares instead of exactly zero).
- All state changes for a single trade (position, cash balance, trade
  log, portfolio snapshot) are performed inside one ``with conn:`` block
  so they commit -- or roll back -- atomically.
"""

from __future__ import annotations

from app.market import PriceCache
from db import (
    DEFAULT_USER_ID,
    get_cash_balance,
    get_position,
    get_positions,
    insert_portfolio_snapshot,
    insert_trade,
    update_cash_balance,
    upsert_position,
)
from db import delete_position as db_delete_position

_EPSILON = 1e-9


class TradeError(ValueError):
    """Raised when a trade fails business-rule validation.

    The message is written to be human-readable as-is -- it is intended
    to be surfaced directly in the chat UI / API error response.
    """


def get_portfolio_state(
    conn, price_cache: PriceCache, user_id: str = DEFAULT_USER_ID
) -> dict:
    """Compute the full portfolio view: cash, positions (with live P&L), total value.

    For each held position, the current price comes from the live
    ``PriceCache``. If a ticker has since been removed from the watchlist
    (and so has no cached price), its average cost is used as a fallback
    so the position still values sensibly; ``has_live_price`` flags which
    case applies so callers (UI, LLM) can be transparent about it.
    """
    cash_balance = get_cash_balance(conn, user_id) or 0.0

    positions = []
    total_position_value = 0.0
    for row in get_positions(conn, user_id):
        ticker = row["ticker"]
        quantity = row["quantity"]
        avg_cost = row["avg_cost"]

        live_price = price_cache.get_price(ticker)
        has_live_price = live_price is not None
        current_price = live_price if has_live_price else avg_cost

        market_value = quantity * current_price
        cost_basis = quantity * avg_cost
        unrealized_pnl = market_value - cost_basis
        pnl_percent = (unrealized_pnl / cost_basis * 100) if cost_basis else 0.0

        total_position_value += market_value
        positions.append(
            {
                "ticker": ticker,
                "quantity": quantity,
                "avg_cost": avg_cost,
                "current_price": current_price,
                "has_live_price": has_live_price,
                "market_value": market_value,
                "unrealized_pnl": unrealized_pnl,
                "pnl_percent": pnl_percent,
            }
        )

    return {
        "cash_balance": cash_balance,
        "positions": positions,
        "total_value": cash_balance + total_position_value,
    }


def execute_trade(
    conn,
    price_cache: PriceCache,
    ticker: str,
    side: str,
    quantity: float,
    user_id: str = DEFAULT_USER_ID,
) -> dict:
    """Validate and execute a market order, atomically. Returns trade + updated portfolio.

    Raises ``TradeError`` (with a human-readable message) if the trade is
    invalid: unknown ticker / no live price, insufficient cash on a buy,
    or insufficient shares on a sell. Callers (route handlers, the LLM
    chat engine) should catch ``TradeError`` and surface its message.

    On success, within a single transaction:
      1. Position is upserted (weighted-average cost on buys; reduced or
         deleted on sells).
      2. Cash balance is updated.
      3. A trade record is appended to the trade log.
      4. A portfolio snapshot is recorded (per PLAN.md 7 -- snapshots are
         taken immediately after every trade, in addition to the 30s
         background cadence).
    """
    ticker = ticker.strip().upper()
    side = side.strip().lower()
    if side not in ("buy", "sell"):
        raise TradeError(f"Invalid trade side '{side}': must be 'buy' or 'sell'.")
    if quantity <= 0:
        raise TradeError("Trade quantity must be positive.")

    price = price_cache.get_price(ticker)
    if price is None:
        raise TradeError(
            f"No live price available for {ticker} yet -- it may not be on the "
            "watchlist, or the market data feed hasn't produced a price for it."
        )

    cash_balance = get_cash_balance(conn, user_id) or 0.0
    existing = get_position(conn, ticker, user_id)
    existing_qty = existing["quantity"] if existing else 0.0
    existing_avg_cost = existing["avg_cost"] if existing else 0.0

    if side == "buy":
        cost = quantity * price
        if cost > cash_balance + _EPSILON:
            raise TradeError(
                f"Insufficient cash: buying {quantity:g} shares of {ticker} at "
                f"${price:,.2f} costs ${cost:,.2f}, but available cash is "
                f"${cash_balance:,.2f}."
            )
        new_quantity = existing_qty + quantity
        new_avg_cost = (
            (existing_qty * existing_avg_cost + quantity * price) / new_quantity
            if new_quantity > _EPSILON
            else price
        )
        new_cash_balance = cash_balance - cost
    else:  # sell
        if quantity > existing_qty + _EPSILON:
            owned_desc = f"{existing_qty:g}" if existing else "0"
            raise TradeError(
                f"Insufficient shares: you own {owned_desc} shares of {ticker}, "
                f"cannot sell {quantity:g}."
            )
        proceeds = quantity * price
        new_quantity = existing_qty - quantity
        new_avg_cost = existing_avg_cost  # avg cost basis is unchanged by a sell
        new_cash_balance = cash_balance + proceeds

    with conn:
        if new_quantity <= _EPSILON:
            db_delete_position(conn, ticker, user_id)
        else:
            upsert_position(conn, ticker, new_quantity, new_avg_cost, user_id)
        update_cash_balance(conn, new_cash_balance, user_id)
        trade_id = insert_trade(conn, ticker, side, quantity, price, user_id)

        portfolio_state = get_portfolio_state(conn, price_cache, user_id)
        insert_portfolio_snapshot(conn, portfolio_state["total_value"], user_id)

    trade_row = conn.execute(
        "SELECT id, ticker, side, quantity, price, executed_at FROM trades WHERE id = ?",
        (trade_id,),
    ).fetchone()

    return {
        "trade": dict(trade_row),
        "portfolio": portfolio_state,
    }
