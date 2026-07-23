"""Default seed data inserted into a fresh database."""

from __future__ import annotations

import sqlite3
import uuid
from datetime import UTC, datetime

DEFAULT_USER_ID = "default"
DEFAULT_CASH_BALANCE = 10000.0

# Default watchlist, per PLAN.md section 7.
SEED_WATCHLIST_TICKERS: tuple[str, ...] = (
    "AAPL",
    "GOOGL",
    "MSFT",
    "AMZN",
    "TSLA",
    "NVDA",
    "META",
    "JPM",
    "V",
    "NFLX",
)


def seed_default_data(conn: sqlite3.Connection, user_id: str = DEFAULT_USER_ID) -> None:
    """Insert the default user profile and watchlist on first init only.

    Seeding only happens once: if a users_profile row for `user_id` already
    exists, this is a no-op. This matters because the watchlist has no
    "was this ever deleted" marker -- if seeding re-ran on every call (e.g.
    every request that opens a connection), a ticker the user deliberately
    removed from their watchlist would silently reappear on the very next
    connection. Gating on profile existence makes seeding a true one-time
    event instead of relying on watchlist row presence.
    """
    row = conn.execute(
        "SELECT 1 FROM users_profile WHERE id = ?", (user_id,)
    ).fetchone()
    if row is not None:
        return

    now = datetime.now(UTC).isoformat()

    conn.execute(
        "INSERT OR IGNORE INTO users_profile (id, cash_balance, created_at) VALUES (?, ?, ?)",
        (user_id, DEFAULT_CASH_BALANCE, now),
    )

    for ticker in SEED_WATCHLIST_TICKERS:
        conn.execute(
            "INSERT OR IGNORE INTO watchlist (id, user_id, ticker, added_at) VALUES (?, ?, ?, ?)",
            (str(uuid.uuid4()), user_id, ticker, now),
        )

    conn.commit()
