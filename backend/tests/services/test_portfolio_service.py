"""Unit tests for app.services.portfolio: trade execution and portfolio valuation."""

import pytest

from app.services import TradeError, execute_trade, get_portfolio_state
from db import get_cash_balance, get_position


class TestGetPortfolioState:
    def test_default_seed_state(self, conn, cache):
        state = get_portfolio_state(conn, cache)
        assert state["cash_balance"] == 10000.0
        assert state["positions"] == []
        assert state["total_value"] == 10000.0

    def test_position_valuation_with_live_price(self, conn, cache):
        cache.update("AAPL", 150.0)
        execute_trade(conn, cache, "AAPL", "buy", 10)

        # Price moves after the buy.
        cache.update("AAPL", 165.0)
        state = get_portfolio_state(conn, cache)

        assert len(state["positions"]) == 1
        pos = state["positions"][0]
        assert pos["ticker"] == "AAPL"
        assert pos["quantity"] == 10
        assert pos["avg_cost"] == 150.0
        assert pos["current_price"] == 165.0
        assert pos["has_live_price"] is True
        assert pos["market_value"] == pytest.approx(1650.0)
        assert pos["unrealized_pnl"] == pytest.approx(150.0)
        assert pos["pnl_percent"] == pytest.approx(10.0)

        assert state["cash_balance"] == pytest.approx(10000.0 - 1500.0)
        assert state["total_value"] == pytest.approx(state["cash_balance"] + 1650.0)

    def test_position_falls_back_to_avg_cost_when_no_live_price(self, conn, cache):
        cache.update("AAPL", 150.0)
        execute_trade(conn, cache, "AAPL", "buy", 10)

        # Simulate the ticker having been removed from the watchlist/cache
        # (e.g. via MarketDataSource.remove_ticker) while still held.
        cache.remove("AAPL")

        state = get_portfolio_state(conn, cache)
        pos = state["positions"][0]
        assert pos["has_live_price"] is False
        assert pos["current_price"] == pos["avg_cost"] == 150.0
        assert pos["unrealized_pnl"] == 0.0


class TestExecuteTradeBuy:
    def test_buy_success_updates_cash_and_position(self, conn, cache):
        cache.update("AAPL", 150.0)
        result = execute_trade(conn, cache, "AAPL", "buy", 10)

        assert result["trade"]["ticker"] == "AAPL"
        assert result["trade"]["side"] == "buy"
        assert result["trade"]["quantity"] == 10
        assert result["trade"]["price"] == 150.0

        assert get_cash_balance(conn) == pytest.approx(10000.0 - 1500.0)
        position = get_position(conn, "AAPL")
        assert position["quantity"] == 10
        assert position["avg_cost"] == 150.0

    def test_weighted_average_cost_across_multiple_buys(self, conn, cache):
        cache.update("AAPL", 150.0)
        execute_trade(conn, cache, "AAPL", "buy", 10)  # 10 @ 150

        cache.update("AAPL", 180.0)
        execute_trade(conn, cache, "AAPL", "buy", 10)  # 10 @ 180

        position = get_position(conn, "AAPL")
        assert position["quantity"] == 20
        # (10*150 + 10*180) / 20 = 165
        assert position["avg_cost"] == pytest.approx(165.0)

    def test_buy_insufficient_cash_raises(self, conn, cache):
        cache.update("AAPL", 150.0)
        with pytest.raises(TradeError, match="Insufficient cash"):
            execute_trade(conn, cache, "AAPL", "buy", 1000)  # costs 150,000

        # No partial side effects.
        assert get_cash_balance(conn) == 10000.0
        assert get_position(conn, "AAPL") is None

    def test_buy_exactly_at_cash_boundary_succeeds(self, conn, cache):
        cache.update("AAPL", 100.0)
        # 100 shares * $100 == exactly the $10,000 starting cash.
        result = execute_trade(conn, cache, "AAPL", "buy", 100)

        assert result["portfolio"]["cash_balance"] == pytest.approx(0.0)
        position = get_position(conn, "AAPL")
        assert position["quantity"] == 100

    def test_buy_unknown_ticker_no_live_price_raises(self, conn, cache):
        with pytest.raises(TradeError, match="No live price"):
            execute_trade(conn, cache, "ZZZZ", "buy", 1)

    def test_buy_records_trade_and_snapshot(self, conn, cache):
        cache.update("AAPL", 150.0)
        execute_trade(conn, cache, "AAPL", "buy", 10)

        from db import get_portfolio_snapshots, get_trades

        trades = get_trades(conn)
        assert len(trades) == 1
        assert trades[0]["ticker"] == "AAPL"

        snapshots = get_portfolio_snapshots(conn)
        assert len(snapshots) == 1
        assert snapshots[0]["total_value"] == pytest.approx(10000.0)


class TestExecuteTradeSell:
    def test_sell_reduces_position_and_increases_cash(self, conn, cache):
        cache.update("AAPL", 150.0)
        execute_trade(conn, cache, "AAPL", "buy", 10)

        cache.update("AAPL", 160.0)
        result = execute_trade(conn, cache, "AAPL", "sell", 4)

        assert result["trade"]["side"] == "sell"
        position = get_position(conn, "AAPL")
        assert position["quantity"] == 6
        assert position["avg_cost"] == 150.0  # cost basis unchanged by a sell

        expected_cash = 10000.0 - 10 * 150.0 + 4 * 160.0
        assert get_cash_balance(conn) == pytest.approx(expected_cash)

    def test_sell_all_shares_removes_position(self, conn, cache):
        cache.update("AAPL", 150.0)
        execute_trade(conn, cache, "AAPL", "buy", 10)
        execute_trade(conn, cache, "AAPL", "sell", 10)

        assert get_position(conn, "AAPL") is None

    def test_sell_more_than_owned_raises(self, conn, cache):
        cache.update("AAPL", 150.0)
        execute_trade(conn, cache, "AAPL", "buy", 5)

        with pytest.raises(TradeError, match="Insufficient shares"):
            execute_trade(conn, cache, "AAPL", "sell", 6)

        # Position unchanged.
        assert get_position(conn, "AAPL")["quantity"] == 5

    def test_sell_with_no_position_raises(self, conn, cache):
        cache.update("AAPL", 150.0)
        with pytest.raises(TradeError, match="Insufficient shares"):
            execute_trade(conn, cache, "AAPL", "sell", 1)


class TestExecuteTradeValidation:
    def test_zero_quantity_raises(self, conn, cache):
        cache.update("AAPL", 150.0)
        with pytest.raises(TradeError, match="positive"):
            execute_trade(conn, cache, "AAPL", "buy", 0)

    def test_negative_quantity_raises(self, conn, cache):
        cache.update("AAPL", 150.0)
        with pytest.raises(TradeError, match="positive"):
            execute_trade(conn, cache, "AAPL", "buy", -5)

    def test_invalid_side_raises(self, conn, cache):
        cache.update("AAPL", 150.0)
        with pytest.raises(TradeError, match="buy.*sell"):
            execute_trade(conn, cache, "AAPL", "hold", 1)
