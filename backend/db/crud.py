"""Thin CRUD data-access helpers.

Every function takes an already-open ``sqlite3.Connection`` (see
``db.connection.get_connection``) as its first argument and performs a
straightforward read or write -- no business logic. Trade validation, P&L
math, portfolio valuation, etc. belong to the caller (the Backend/LLM
engineers), not here.

Write helpers execute their statement but do **not** commit. This lets a
caller group several writes (e.g., insert a trade, upsert the resulting
position, and record a portfolio snapshot) into a single atomic transaction
via ``conn.commit()`` or ``with conn:``.
"""

from __future__ import annotations

import json
import sqlite3
import uuid
from datetime import UTC, datetime

DEFAULT_USER_ID = "default"


def _now() -> str:
    return datetime.now(UTC).isoformat()


def _new_id() -> str:
    return str(uuid.uuid4())


# --- Profile ----------------------------------------------------------------


def get_cash_balance(conn: sqlite3.Connection, user_id: str = DEFAULT_USER_ID) -> float | None:
    """Current cash balance for a user, or None if no profile row exists."""
    row = conn.execute(
        "SELECT cash_balance FROM users_profile WHERE id = ?", (user_id,)
    ).fetchone()
    return row["cash_balance"] if row else None


def update_cash_balance(
    conn: sqlite3.Connection, cash_balance: float, user_id: str = DEFAULT_USER_ID
) -> None:
    """Set the user's cash balance to an absolute value.

    The caller computes the new balance (e.g., current - trade cost); this
    only persists it.
    """
    conn.execute(
        "UPDATE users_profile SET cash_balance = ? WHERE id = ?", (cash_balance, user_id)
    )


# --- Watchlist ----------------------------------------------------------------


def get_watchlist(conn: sqlite3.Connection, user_id: str = DEFAULT_USER_ID) -> list[dict]:
    """All watchlist entries for a user, oldest-added first."""
    rows = conn.execute(
        "SELECT id, user_id, ticker, added_at FROM watchlist WHERE user_id = ? ORDER BY added_at",
        (user_id,),
    ).fetchall()
    return [dict(row) for row in rows]


def add_watchlist_ticker(
    conn: sqlite3.Connection, ticker: str, user_id: str = DEFAULT_USER_ID
) -> None:
    """Add a ticker to the watchlist.

    Idempotent: the table has a UNIQUE(user_id, ticker) constraint, and this
    uses INSERT OR IGNORE, so re-adding a ticker already on the watchlist is
    a silent no-op rather than an error -- callers don't need to pre-check
    membership.
    """
    conn.execute(
        "INSERT OR IGNORE INTO watchlist (id, user_id, ticker, added_at) VALUES (?, ?, ?, ?)",
        (_new_id(), user_id, ticker, _now()),
    )


def remove_watchlist_ticker(
    conn: sqlite3.Connection, ticker: str, user_id: str = DEFAULT_USER_ID
) -> None:
    """Remove a ticker from the watchlist. No-op if it isn't present."""
    conn.execute("DELETE FROM watchlist WHERE user_id = ? AND ticker = ?", (user_id, ticker))


# --- Positions ----------------------------------------------------------------


def get_positions(conn: sqlite3.Connection, user_id: str = DEFAULT_USER_ID) -> list[dict]:
    """All open positions for a user, ordered by ticker."""
    rows = conn.execute(
        "SELECT id, user_id, ticker, quantity, avg_cost, updated_at FROM positions "
        "WHERE user_id = ? ORDER BY ticker",
        (user_id,),
    ).fetchall()
    return [dict(row) for row in rows]


def get_position(
    conn: sqlite3.Connection, ticker: str, user_id: str = DEFAULT_USER_ID
) -> dict | None:
    """Single position for a ticker, or None if the user holds none."""
    row = conn.execute(
        "SELECT id, user_id, ticker, quantity, avg_cost, updated_at FROM positions "
        "WHERE user_id = ? AND ticker = ?",
        (user_id, ticker),
    ).fetchone()
    return dict(row) if row else None


def upsert_position(
    conn: sqlite3.Connection,
    ticker: str,
    quantity: float,
    avg_cost: float,
    user_id: str = DEFAULT_USER_ID,
) -> None:
    """Create or replace a position's quantity/avg_cost.

    The caller computes the resulting absolute quantity and avg_cost (e.g.,
    after applying a buy/sell) and passes them in; this only persists them,
    via ``INSERT ... ON CONFLICT(user_id, ticker) DO UPDATE``.
    """
    conn.execute(
        """
        INSERT INTO positions (id, user_id, ticker, quantity, avg_cost, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (user_id, ticker) DO UPDATE SET
            quantity = excluded.quantity,
            avg_cost = excluded.avg_cost,
            updated_at = excluded.updated_at
        """,
        (_new_id(), user_id, ticker, quantity, avg_cost, _now()),
    )


def delete_position(conn: sqlite3.Connection, ticker: str, user_id: str = DEFAULT_USER_ID) -> None:
    """Remove a position entirely (e.g., once its quantity reaches zero)."""
    conn.execute("DELETE FROM positions WHERE user_id = ? AND ticker = ?", (user_id, ticker))


# --- Trades ----------------------------------------------------------------


def insert_trade(
    conn: sqlite3.Connection,
    ticker: str,
    side: str,
    quantity: float,
    price: float,
    user_id: str = DEFAULT_USER_ID,
) -> str:
    """Append a trade to the trade log (append-only). Returns the new trade id.

    ``side`` must be ``"buy"`` or ``"sell"`` (enforced by a CHECK constraint).
    """
    trade_id = _new_id()
    conn.execute(
        "INSERT INTO trades (id, user_id, ticker, side, quantity, price, executed_at) "
        "VALUES (?, ?, ?, ?, ?, ?, ?)",
        (trade_id, user_id, ticker, side, quantity, price, _now()),
    )
    return trade_id


def get_trades(
    conn: sqlite3.Connection, user_id: str = DEFAULT_USER_ID, limit: int | None = None
) -> list[dict]:
    """Trade history for a user, most recent first. Optionally capped at `limit`."""
    sql = (
        "SELECT id, user_id, ticker, side, quantity, price, executed_at FROM trades "
        "WHERE user_id = ? ORDER BY executed_at DESC"
    )
    params: tuple = (user_id,)
    if limit is not None:
        sql += " LIMIT ?"
        params = (user_id, limit)
    rows = conn.execute(sql, params).fetchall()
    return [dict(row) for row in rows]


# --- Portfolio snapshots ------------------------------------------------------


def insert_portfolio_snapshot(
    conn: sqlite3.Connection, total_value: float, user_id: str = DEFAULT_USER_ID
) -> str:
    """Record a portfolio value snapshot (for the P&L chart). Returns the new id."""
    snapshot_id = _new_id()
    conn.execute(
        "INSERT INTO portfolio_snapshots (id, user_id, total_value, recorded_at) "
        "VALUES (?, ?, ?, ?)",
        (snapshot_id, user_id, total_value, _now()),
    )
    return snapshot_id


def get_portfolio_snapshots(
    conn: sqlite3.Connection, user_id: str = DEFAULT_USER_ID, limit: int | None = None
) -> list[dict]:
    """Portfolio value snapshots in chronological order (oldest first), for charting.

    If `limit` is given, returns the most recent `limit` snapshots -- still
    returned oldest-first so they can be plotted directly.
    """
    if limit is None:
        rows = conn.execute(
            "SELECT id, user_id, total_value, recorded_at FROM portfolio_snapshots "
            "WHERE user_id = ? ORDER BY recorded_at",
            (user_id,),
        ).fetchall()
        return [dict(row) for row in rows]

    rows = conn.execute(
        "SELECT id, user_id, total_value, recorded_at FROM portfolio_snapshots "
        "WHERE user_id = ? ORDER BY recorded_at DESC LIMIT ?",
        (user_id, limit),
    ).fetchall()
    return [dict(row) for row in reversed(rows)]


# --- Chat messages ------------------------------------------------------------


def insert_chat_message(
    conn: sqlite3.Connection,
    role: str,
    content: str,
    actions: dict | list | None = None,
    user_id: str = DEFAULT_USER_ID,
) -> str:
    """Store a chat message. Returns the new message id.

    ``role`` must be ``"user"`` or ``"assistant"`` (enforced by a CHECK
    constraint). ``actions`` (trades/watchlist changes executed alongside an
    assistant reply) is JSON-serialized for storage; pass None for plain
    user messages or assistant replies with no side effects.
    """
    message_id = _new_id()
    conn.execute(
        "INSERT INTO chat_messages (id, user_id, role, content, actions, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (
            message_id,
            user_id,
            role,
            content,
            json.dumps(actions) if actions is not None else None,
            _now(),
        ),
    )
    return message_id


def get_recent_chat_messages(
    conn: sqlite3.Connection, user_id: str = DEFAULT_USER_ID, limit: int = 20
) -> list[dict]:
    """Most recent chat messages, returned oldest-first (ready to feed as LLM context).

    Each message's ``actions`` field is deserialized back into a dict/list
    (or None if it wasn't set).
    """
    rows = conn.execute(
        "SELECT id, user_id, role, content, actions, created_at FROM chat_messages "
        "WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
        (user_id, limit),
    ).fetchall()
    messages = [dict(row) for row in reversed(rows)]
    for message in messages:
        message["actions"] = json.loads(message["actions"]) if message["actions"] is not None else None
    return messages
