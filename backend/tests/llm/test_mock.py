"""Unit tests for app.llm.mock.build_mock_response.

See the docstring on `app.llm.mock` for the exact behavior contract this
tests against -- also required reading for anyone writing E2E assertions
against `LLM_MOCK=true`.
"""

from __future__ import annotations

from app.llm.mock import MOCK_TRADE_QUANTITY, build_mock_response

EMPTY_PORTFOLIO = {"cash_balance": 10000.0, "positions": [], "total_value": 10000.0}
WATCHLIST = [
    {"ticker": "AAPL", "price": 150.0},
    {"ticker": "GOOGL", "price": 100.0},
]


class TestBuyDetection:
    def test_uppercase_ticker_triggers_buy(self):
        resp = build_mock_response("please buy AAPL", EMPTY_PORTFOLIO, WATCHLIST)
        assert len(resp.trades) == 1
        assert resp.trades[0].ticker == "AAPL"
        assert resp.trades[0].side == "buy"
        assert resp.trades[0].quantity == MOCK_TRADE_QUANTITY
        assert resp.watchlist_changes == []

    def test_lowercase_ticker_matches_via_watchlist_fallback(self):
        resp = build_mock_response("buy some aapl please", EMPTY_PORTFOLIO, WATCHLIST)
        assert resp.trades[0].ticker == "AAPL"
        assert resp.trades[0].side == "buy"

    def test_lowercase_ticker_not_on_watchlist_is_not_matched(self):
        resp = build_mock_response("buy some zzzz please", EMPTY_PORTFOLIO, WATCHLIST)
        assert resp.trades == []


class TestSellDetection:
    def test_uppercase_ticker_triggers_sell(self):
        resp = build_mock_response("sell GOOGL now", EMPTY_PORTFOLIO, WATCHLIST)
        assert resp.trades[0].ticker == "GOOGL"
        assert resp.trades[0].side == "sell"
        assert resp.trades[0].quantity == MOCK_TRADE_QUANTITY


class TestWatchlistDetection:
    def test_watch_adds_ticker(self):
        resp = build_mock_response("watch TSLA", EMPTY_PORTFOLIO, WATCHLIST)
        assert resp.trades == []
        assert resp.watchlist_changes[0].ticker == "TSLA"
        assert resp.watchlist_changes[0].action == "add"

    def test_remove_removes_ticker(self):
        resp = build_mock_response("remove AAPL from my watchlist", EMPTY_PORTFOLIO, WATCHLIST)
        assert resp.watchlist_changes[0].ticker == "AAPL"
        assert resp.watchlist_changes[0].action == "remove"

    def test_unwatch_removes_ticker(self):
        resp = build_mock_response("unwatch AAPL", EMPTY_PORTFOLIO, WATCHLIST)
        assert resp.watchlist_changes[0].action == "remove"


class TestCannedFallback:
    def test_no_ticker_returns_canned_summary(self):
        resp = build_mock_response("how is my portfolio doing?", EMPTY_PORTFOLIO, WATCHLIST)
        assert resp.trades == []
        assert resp.watchlist_changes == []
        assert "[mock]" in resp.message
        assert "10,000.00" in resp.message

    def test_canned_summary_references_real_positions(self):
        portfolio = {
            "cash_balance": 5000.0,
            "positions": [
                {
                    "ticker": "AAPL",
                    "quantity": 10,
                    "avg_cost": 100.0,
                    "current_price": 150.0,
                    "has_live_price": True,
                    "market_value": 1500.0,
                    "unrealized_pnl": 500.0,
                    "pnl_percent": 50.0,
                }
            ],
            "total_value": 6500.0,
        }
        resp = build_mock_response("what's up", portfolio, WATCHLIST)
        assert "AAPL" in resp.message
        assert "6,500.00" in resp.message

    def test_buy_keyword_without_any_ticker_falls_back_to_summary(self):
        resp = build_mock_response("should I buy something today?", EMPTY_PORTFOLIO, WATCHLIST)
        assert resp.trades == []
        assert "[mock]" in resp.message
