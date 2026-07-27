"""SQLite connection management with lazy schema initialization.

There is no separate migration step. `get_connection()` is the single entry
point for all database access: every call checks that the schema exists and
that default data is seeded, creating both if needed, before handing back a
ready-to-use connection. This means a fresh Docker volume (or a fresh temp
path in a test) always starts clean and seeded with zero manual setup, and
it is always safe to call repeatedly.

`init_db()` is a thin convenience wrapper intended to be called once at
FastAPI startup for a clear, fail-fast initialization step -- but it is not
required for correctness, since `get_connection()` self-initializes anyway.
"""

from __future__ import annotations

import sqlite3
from pathlib import Path

from .seed import seed_default_data

_SCHEMA_PATH = Path(__file__).parent / "schema.sql"

# backend/db/connection.py -> backend/db -> backend -> <repo_root> -> db/finally.db
DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent.parent / "db" / "finally.db"


def _resolve_path(path: str | Path | None) -> str:
    """Turn a path argument into a string usable by sqlite3.connect().

    None resolves to DEFAULT_DB_PATH. ':memory:' passes through unchanged.
    For any real file path, the parent directory is created if missing so
    callers never need to pre-create `db/`.
    """
    if path is None:
        path = DEFAULT_DB_PATH
    if str(path) == ":memory:":
        return ":memory:"

    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    return str(path)


def _ensure_schema(conn: sqlite3.Connection) -> None:
    """Create tables/indexes if they don't already exist."""
    conn.executescript(_SCHEMA_PATH.read_text())
    conn.commit()


def get_connection(path: str | Path | None = None) -> sqlite3.Connection:
    """Open a SQLite connection, creating and seeding the database if needed.

    Args:
        path: Filesystem path to the SQLite file, ``':memory:'`` for an
            ephemeral in-memory database, or ``None`` (default) to use
            ``<repo_root>/db/finally.db``.

    Returns:
        A ``sqlite3.Connection`` with ``row_factory`` set to
        ``sqlite3.Row`` (rows support both index and column-name access,
        e.g. ``row["ticker"]``). The caller owns the connection and is
        responsible for closing it. Write helpers in ``db.crud`` execute
        their statements but do not commit, so callers can group related
        writes into a single atomic transaction with ``conn.commit()`` or
        ``with conn:``.
    """
    resolved = _resolve_path(path)
    conn = sqlite3.connect(resolved)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    if resolved != ":memory:":
        conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA busy_timeout = 5000")

    _ensure_schema(conn)
    seed_default_data(conn)

    return conn


def init_db(path: str | Path | None = None) -> None:
    """Explicitly initialize (create schema + seed) the database, then close.

    Intended to be called once at FastAPI startup as an explicit, fail-fast
    setup step. Purely a convenience wrapper around ``get_connection()`` --
    fully idempotent, so calling it any number of times (including
    repeatedly in tests against fresh temp paths) is always safe and never
    duplicates or wipes data.
    """
    get_connection(path).close()
