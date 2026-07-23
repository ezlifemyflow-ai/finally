"""SQLite persistence layer for FinAlly.

Public API:
    init_db              - Explicit (idempotent) schema creation + seeding
    get_connection        - Open a connection; lazily creates/seeds as needed
    DEFAULT_DB_PATH        - <repo_root>/db/finally.db

    Profile:   get_cash_balance, update_cash_balance
    Watchlist: get_watchlist, add_watchlist_ticker, remove_watchlist_ticker
    Positions: get_positions, get_position, upsert_position, delete_position
    Trades:    insert_trade, get_trades
    Snapshots: insert_portfolio_snapshot, get_portfolio_snapshots
    Chat:      insert_chat_message, get_recent_chat_messages

Usage:
    from db import get_connection, get_watchlist

    conn = get_connection()  # or get_connection(path) / get_connection(":memory:")
    watchlist = get_watchlist(conn)
"""

from .connection import DEFAULT_DB_PATH, get_connection, init_db
from .crud import (
    DEFAULT_USER_ID,
    add_watchlist_ticker,
    delete_position,
    get_cash_balance,
    get_portfolio_snapshots,
    get_position,
    get_positions,
    get_recent_chat_messages,
    get_trades,
    get_watchlist,
    insert_chat_message,
    insert_portfolio_snapshot,
    insert_trade,
    remove_watchlist_ticker,
    update_cash_balance,
    upsert_position,
)

__all__ = [
    "DEFAULT_DB_PATH",
    "DEFAULT_USER_ID",
    "init_db",
    "get_connection",
    "get_cash_balance",
    "update_cash_balance",
    "get_watchlist",
    "add_watchlist_ticker",
    "remove_watchlist_ticker",
    "get_positions",
    "get_position",
    "upsert_position",
    "delete_position",
    "insert_trade",
    "get_trades",
    "insert_portfolio_snapshot",
    "get_portfolio_snapshots",
    "insert_chat_message",
    "get_recent_chat_messages",
]
