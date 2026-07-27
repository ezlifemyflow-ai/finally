"""Shared request-scoped helpers for route handlers.

DB-connection convention: sqlite3 connections are not safely shared
across concurrent requests, and opening a plain connection to an
already-initialized SQLite file is cheap. So rather than keep one
long-lived connection on `app.state`, every request opens its own
short-lived connection via this context manager and closes it when done.

Deliberately uses `app.db_utils.open_conn()`, NOT `db.get_connection()`
-- see that module's docstring for why calling `get_connection()` on
every request would silently resurrect deleted default watchlist
tickers. See `backend/CLAUDE.md` for the fuller rationale.
"""

from __future__ import annotations

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager

from fastapi import Request

from app.db_utils import open_conn


@contextmanager
def db_conn(request: Request) -> Iterator[sqlite3.Connection]:
    """Open a request-scoped DB connection against the app's configured db_path."""
    conn = open_conn(request.app.state.db_path)
    try:
        yield conn
    finally:
        conn.close()
