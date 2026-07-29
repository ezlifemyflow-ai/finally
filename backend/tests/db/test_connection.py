"""Tests for schema creation, lazy initialization, and idempotency."""

import sqlite3

import pytest

from db import DEFAULT_DB_PATH, get_connection, init_db
from db.crud import get_cash_balance, get_watchlist, remove_watchlist_ticker, update_cash_balance
from db.seed import SEED_WATCHLIST_TICKERS

TABLES = {
    "users_profile",
    "watchlist",
    "positions",
    "trades",
    "portfolio_snapshots",
    "chat_messages",
}


class TestSchemaCreation:
    """Creating the schema from scratch."""

    def test_creates_all_tables(self, db_path):
        conn = get_connection(db_path)
        rows = conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'").fetchall()
        names = {row["name"] for row in rows}
        assert TABLES <= names
        conn.close()

    def test_creates_file_on_disk(self, db_path):
        assert not db_path.exists()
        get_connection(db_path).close()
        assert db_path.exists()

    def test_creates_parent_directory(self, tmp_path):
        nested = tmp_path / "nested" / "dir" / "finally.db"
        get_connection(nested).close()
        assert nested.exists()

    def test_row_factory_is_row(self, conn):
        assert conn.row_factory is sqlite3.Row

    def test_in_memory_database(self):
        conn = get_connection(":memory:")
        rows = conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'").fetchall()
        names = {row["name"] for row in rows}
        assert TABLES <= names
        conn.close()

    def test_default_path_is_repo_root_db_finally_db(self):
        assert DEFAULT_DB_PATH.name == "finally.db"
        assert DEFAULT_DB_PATH.parent.name == "db"

    def test_none_path_uses_default_db_path(self, tmp_path, monkeypatch):
        fake_default = tmp_path / "db" / "finally.db"
        monkeypatch.setattr("db.connection.DEFAULT_DB_PATH", fake_default)

        conn = get_connection(None)
        conn.close()

        assert fake_default.exists()


class TestIdempotentInit:
    """Calling init multiple times must not wipe or duplicate data."""

    def test_init_db_twice_is_safe(self, db_path):
        init_db(db_path)
        init_db(db_path)  # Should not raise, should not reset seed data

        conn = get_connection(db_path)
        watchlist = get_watchlist(conn)
        assert len(watchlist) == len(SEED_WATCHLIST_TICKERS)
        conn.close()

    def test_get_connection_does_not_reset_existing_data(self, db_path):
        conn = get_connection(db_path)
        update_cash_balance(conn, 12345.0)
        conn.commit()
        conn.close()

        # Re-opening (which re-runs schema + seed) must not clobber the change.
        conn2 = get_connection(db_path)
        assert get_cash_balance(conn2) == 12345.0
        conn2.close()

    def test_deleted_default_ticker_is_not_resurrected(self, db_path):
        """A user-deleted default ticker must stay deleted across reconnects.

        `db.seed.seed_default_data()` gates the whole seed on the existence of
        a `users_profile` row and returns early if one is present, so seeding
        is a true one-time event (see `backend/db/seed.py`). This pins that
        behavior: without the gate, the `INSERT OR IGNORE` would silently
        re-add AAPL on the next connection, because the
        `UNIQUE(user_id, ticker)` constraint that makes the insert a no-op is
        gone once the row is deleted.
        """
        conn = get_connection(db_path)
        remove_watchlist_ticker(conn, "AAPL")
        conn.commit()
        conn.close()

        conn2 = get_connection(db_path)
        tickers = {row["ticker"] for row in get_watchlist(conn2)}
        conn2.close()

        assert "AAPL" not in tickers
        assert len(tickers) == len(SEED_WATCHLIST_TICKERS) - 1

    def test_reinit_does_not_duplicate_watchlist(self, db_path):
        get_connection(db_path).close()
        get_connection(db_path).close()
        get_connection(db_path).close()

        conn = get_connection(db_path)
        tickers = [row["ticker"] for row in get_watchlist(conn)]
        assert sorted(tickers) == sorted(SEED_WATCHLIST_TICKERS)
        conn.close()


class TestSeedData:
    """Default seed data is correct on first init."""

    def test_default_profile(self, conn):
        assert get_cash_balance(conn) == 10000.0

    def test_default_watchlist_tickers(self, conn):
        tickers = {row["ticker"] for row in get_watchlist(conn)}
        assert tickers == set(SEED_WATCHLIST_TICKERS)

    def test_default_watchlist_count(self, conn):
        assert len(get_watchlist(conn)) == 10

    def test_watchlist_rows_belong_to_default_user(self, conn):
        assert all(row["user_id"] == "default" for row in get_watchlist(conn))

    def test_profile_has_created_at_timestamp(self, conn):
        row = conn.execute(
            "SELECT created_at FROM users_profile WHERE id = 'default'"
        ).fetchone()
        assert row["created_at"]


class TestConstraints:
    """UNIQUE and CHECK constraints declared in schema.sql are enforced."""

    def test_watchlist_unique_user_ticker(self, conn):
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                "INSERT INTO watchlist (id, user_id, ticker, added_at) "
                "VALUES ('x', 'default', 'AAPL', 'now')"
            )

    def test_positions_unique_user_ticker(self, conn):
        conn.execute(
            "INSERT INTO positions (id, user_id, ticker, quantity, avg_cost, updated_at) "
            "VALUES ('p1', 'default', 'AAPL', 10, 100.0, 'now')"
        )
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                "INSERT INTO positions (id, user_id, ticker, quantity, avg_cost, updated_at) "
                "VALUES ('p2', 'default', 'AAPL', 5, 100.0, 'now')"
            )

    def test_trades_side_check_constraint(self, conn):
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                "INSERT INTO trades (id, user_id, ticker, side, quantity, price, executed_at) "
                "VALUES ('t1', 'default', 'AAPL', 'hold', 1, 1.0, 'now')"
            )

    def test_chat_role_check_constraint(self, conn):
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                "INSERT INTO chat_messages (id, user_id, role, content, actions, created_at) "
                "VALUES ('c1', 'default', 'system', 'hi', NULL, 'now')"
            )
