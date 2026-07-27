"""Low-level DB connection helper for request-scoped and background-task use.

Deliberately does NOT call `db.get_connection()` for these connections.
`get_connection()` re-runs both schema creation *and* default-data seeding
(via `INSERT OR IGNORE`) on every single call. Schema creation is harmless
to repeat, but the seeding is not: `seed_default_data()` unconditionally
tries to (re-)insert each of the 10 default watchlist tickers, relying on
the `UNIQUE(user_id, ticker)` constraint to make repeats a no-op. Once a
user deletes one of those tickers, that constraint no longer blocks the
insert -- so the very next `get_connection()` call would silently
resurrect it. That's exactly what happens on every incoming API request
and every 30s snapshot tick if we call `get_connection()` there directly.

The fix: schema + seed only need to happen once, which `init_db()` already
does in the app lifespan at startup (see `app.main`). Every connection
opened after that -- per request, or from the periodic snapshot task --
is a plain connection to the already-initialized file via `open_conn()`
below, configured the same way `get_connection()` configures its
connections (row factory, pragmas) but without re-seeding.
"""

from __future__ import annotations

import sqlite3
from pathlib import Path

from db import DEFAULT_DB_PATH


def open_conn(db_path: str | Path | None) -> sqlite3.Connection:
    """Open a plain connection to an already-initialized DB file.

    Callers must ensure `init_db(db_path)` (or `get_connection(db_path)`)
    has already been called at least once for this path -- normally
    guaranteed by the app startup lifespan.

    `:memory:` is intentionally unsupported here: an in-memory SQLite
    database only exists for the lifetime of the connection that created
    it, so repeated calls to this function against `:memory:` would each
    see a distinct, unseeded, empty database. Use a real temp-file path
    in tests instead (see `backend/tests/api/conftest.py`).
    """
    if db_path is not None and str(db_path) == ":memory:":
        raise ValueError(
            "app.db_utils.open_conn does not support ':memory:' -- each call would "
            "open an unrelated, unseeded in-memory database. Use a real temp-file "
            "path (e.g. tmp_path / 'finally.db') for tests instead."
        )

    resolved = str(db_path) if db_path is not None else str(DEFAULT_DB_PATH)
    conn = sqlite3.connect(resolved)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 5000")
    return conn
