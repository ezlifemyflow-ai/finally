"""Low-level DB connection helper for request-scoped and background-task use.

Deliberately does NOT call `db.get_connection()` for these connections.
There are two layers of protection here, and it is worth being precise
about which one does what:

1. Data-level (already correct): `seed_default_data()` in `db/seed.py`
   gates the entire seed on the existence of a `users_profile` row for the
   user and returns early if one is found, so seeding is a true one-time
   event. A default watchlist ticker the user deletes is therefore NOT
   resurrected by a later `get_connection()` call. (Earlier versions of
   this docstring claimed otherwise; the gate makes that scenario
   unreachable.)

2. Call-site level (what this module provides): `get_connection()` still
   re-runs `executescript(schema.sql)` plus the seed-gate `SELECT` on
   every single call. That is pure waste on a per-request and per-30s-tick
   basis, and routing post-startup connections through it would put the
   data-correctness of the whole watchlist behind a single early-return in
   `db/seed.py`. Keeping the two paths separate is defense-in-depth if
   that gate is ever weakened.

The split: schema + seed happen once, via `init_db()` in the app lifespan
at startup (see `app.main`). Every connection opened after that -- per
request, or from the periodic snapshot task -- is a plain connection to
the already-initialized file via `open_conn()` below, configured the same
way `get_connection()` configures its connections (row factory, pragmas)
but without re-running schema or seed. This convention is enforced
statically by `backend/tests/test_db_connection_guard.py`, which fails the
suite if `get_connection()` is called anywhere under `backend/app/` or
`backend/db/` other than `app/main.py` and `db/connection.py`.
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
