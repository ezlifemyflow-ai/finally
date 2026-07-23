"""Tests for the db.crud data-access helpers."""

from db.crud import (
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


class TestProfile:
    def test_get_cash_balance_default_user(self, conn):
        assert get_cash_balance(conn) == 10000.0

    def test_get_cash_balance_unknown_user(self, conn):
        assert get_cash_balance(conn, user_id="nobody") is None

    def test_update_cash_balance(self, conn):
        update_cash_balance(conn, 9500.5)
        conn.commit()
        assert get_cash_balance(conn) == 9500.5


class TestWatchlist:
    def test_add_new_ticker(self, conn):
        add_watchlist_ticker(conn, "PYPL")
        conn.commit()
        tickers = {row["ticker"] for row in get_watchlist(conn)}
        assert "PYPL" in tickers
        assert len(tickers) == 11

    def test_add_duplicate_ticker_is_noop(self, conn):
        add_watchlist_ticker(conn, "AAPL")  # already seeded
        conn.commit()
        tickers = [row["ticker"] for row in get_watchlist(conn)]
        assert tickers.count("AAPL") == 1

    def test_remove_ticker(self, conn):
        remove_watchlist_ticker(conn, "AAPL")
        conn.commit()
        tickers = {row["ticker"] for row in get_watchlist(conn)}
        assert "AAPL" not in tickers
        assert len(tickers) == 9

    def test_remove_nonexistent_ticker_is_noop(self, conn):
        remove_watchlist_ticker(conn, "NOPE")
        conn.commit()
        assert len(get_watchlist(conn)) == 10

    def test_watchlist_rows_shape(self, conn):
        row = get_watchlist(conn)[0]
        assert set(row.keys()) == {"id", "user_id", "ticker", "added_at"}


class TestPositions:
    def test_no_positions_initially(self, conn):
        assert get_positions(conn) == []

    def test_upsert_creates_position(self, conn):
        upsert_position(conn, "AAPL", 10, 190.0)
        conn.commit()
        position = get_position(conn, "AAPL")
        assert position["quantity"] == 10
        assert position["avg_cost"] == 190.0

    def test_upsert_updates_existing_position(self, conn):
        upsert_position(conn, "AAPL", 10, 190.0)
        conn.commit()
        upsert_position(conn, "AAPL", 15, 195.0)
        conn.commit()

        positions = get_positions(conn)
        assert len(positions) == 1  # No duplicate row
        position = get_position(conn, "AAPL")
        assert position["quantity"] == 15
        assert position["avg_cost"] == 195.0

    def test_get_position_missing_returns_none(self, conn):
        assert get_position(conn, "AAPL") is None

    def test_delete_position(self, conn):
        upsert_position(conn, "AAPL", 10, 190.0)
        conn.commit()
        delete_position(conn, "AAPL")
        conn.commit()
        assert get_position(conn, "AAPL") is None

    def test_get_positions_ordered_by_ticker(self, conn):
        upsert_position(conn, "TSLA", 1, 250.0)
        upsert_position(conn, "AAPL", 1, 190.0)
        conn.commit()
        tickers = [p["ticker"] for p in get_positions(conn)]
        assert tickers == sorted(tickers)


class TestTrades:
    def test_insert_trade_returns_id(self, conn):
        trade_id = insert_trade(conn, "AAPL", "buy", 10, 190.0)
        conn.commit()
        assert trade_id

    def test_get_trades_most_recent_first(self, conn):
        insert_trade(conn, "AAPL", "buy", 10, 190.0)
        insert_trade(conn, "AAPL", "sell", 5, 195.0)
        conn.commit()
        trades = get_trades(conn)
        assert len(trades) == 2
        assert trades[0]["side"] == "sell"
        assert trades[1]["side"] == "buy"

    def test_get_trades_limit(self, conn):
        for _ in range(5):
            insert_trade(conn, "AAPL", "buy", 1, 190.0)
        conn.commit()
        assert len(get_trades(conn, limit=2)) == 2

    def test_get_trades_empty(self, conn):
        assert get_trades(conn) == []

    def test_trades_scoped_by_user(self, conn):
        insert_trade(conn, "AAPL", "buy", 1, 190.0, user_id="default")
        insert_trade(conn, "AAPL", "buy", 1, 190.0, user_id="someone_else")
        conn.commit()
        assert len(get_trades(conn, user_id="default")) == 1


class TestPortfolioSnapshots:
    def test_insert_and_get(self, conn):
        insert_portfolio_snapshot(conn, 10000.0)
        insert_portfolio_snapshot(conn, 10250.0)
        conn.commit()
        snapshots = get_portfolio_snapshots(conn)
        assert [s["total_value"] for s in snapshots] == [10000.0, 10250.0]

    def test_chronological_order_oldest_first(self, conn):
        for value in (100.0, 200.0, 300.0):
            insert_portfolio_snapshot(conn, value)
        conn.commit()
        snapshots = get_portfolio_snapshots(conn)
        assert [s["total_value"] for s in snapshots] == [100.0, 200.0, 300.0]

    def test_limit_keeps_most_recent_in_order(self, conn):
        for value in (100.0, 200.0, 300.0):
            insert_portfolio_snapshot(conn, value)
        conn.commit()
        snapshots = get_portfolio_snapshots(conn, limit=2)
        assert [s["total_value"] for s in snapshots] == [200.0, 300.0]

    def test_empty(self, conn):
        assert get_portfolio_snapshots(conn) == []


class TestChatMessages:
    def test_insert_user_message_no_actions(self, conn):
        message_id = insert_chat_message(conn, "user", "What's my portfolio worth?")
        conn.commit()
        assert message_id
        messages = get_recent_chat_messages(conn)
        assert messages[0]["actions"] is None
        assert messages[0]["role"] == "user"
        assert messages[0]["content"] == "What's my portfolio worth?"

    def test_insert_assistant_message_with_actions(self, conn):
        actions = {"trades": [{"ticker": "AAPL", "side": "buy", "quantity": 10}]}
        insert_chat_message(conn, "assistant", "Bought 10 AAPL.", actions=actions)
        conn.commit()
        messages = get_recent_chat_messages(conn)
        assert messages[-1]["actions"] == actions

    def test_get_recent_chat_messages_oldest_first(self, conn):
        insert_chat_message(conn, "user", "first")
        insert_chat_message(conn, "assistant", "second")
        conn.commit()
        messages = get_recent_chat_messages(conn)
        assert [m["content"] for m in messages] == ["first", "second"]

    def test_get_recent_chat_messages_limit(self, conn):
        for i in range(5):
            insert_chat_message(conn, "user", f"message {i}")
        conn.commit()
        messages = get_recent_chat_messages(conn, limit=2)
        assert len(messages) == 2
        # Still the two most recent, oldest-first
        assert [m["content"] for m in messages] == ["message 3", "message 4"]

    def test_empty(self, conn):
        assert get_recent_chat_messages(conn) == []
