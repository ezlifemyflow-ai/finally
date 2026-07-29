"""Route-level tests for POST /api/chat.

Uses the shared `client`/`db_path` fixtures from `tests/api/conftest.py`
(fresh temp-file DB, `FakeMarketDataSource` seeded with AAPL=150.0 and
GOOGL=100.0 -- see `KNOWN_PRICES` there).

Two groups:
- `TestChatMockMode`: `LLM_MOCK=true`, exercising `app.llm.mock` end-to-end
  through the real route (trade/watchlist execution, DB persistence).
- `TestChatRealLLMPath`: `LLM_MOCK` unset (the default), with
  `app.api.chat.call_llm` monkeypatched directly so no real network call
  is ever made, covering structured-output handling, per-trade
  validation failures, and malformed-response handling.
"""

from __future__ import annotations

import pytest

from app.llm.client import LLMResponseError
from app.llm.schemas import ChatLLMResponse, TradeAction, WatchlistAction
from app.services.watchlist import MAX_WATCHLIST_SIZE
from db import get_connection, get_recent_chat_messages


class TestChatMockMode:
    @pytest.fixture(autouse=True)
    def _enable_mock(self, monkeypatch):
        monkeypatch.setenv("LLM_MOCK", "true")

    def test_buy_trade_executes_and_updates_portfolio(self, client):
        resp = client.post("/api/chat", json={"message": "please buy AAPL"})
        assert resp.status_code == 200
        body = resp.json()

        assert len(body["trades"]) == 1
        trade = body["trades"][0]
        assert trade["ticker"] == "AAPL"
        assert trade["side"] == "buy"
        assert trade["status"] == "executed"
        assert trade["price"] == 150.0
        assert body["watchlist_changes"] == []

        portfolio = client.get("/api/portfolio").json()
        assert portfolio["positions"][0]["ticker"] == "AAPL"
        assert portfolio["positions"][0]["quantity"] == 5

    def test_sell_without_owning_reports_failed_trade(self, client):
        resp = client.post("/api/chat", json={"message": "sell AAPL"})
        assert resp.status_code == 200
        body = resp.json()

        assert body["trades"][0]["status"] == "failed"
        assert "Insufficient shares" in body["trades"][0]["error"]

        # No position should have been created by a failed sell.
        portfolio = client.get("/api/portfolio").json()
        assert portfolio["positions"] == []

    def test_watch_adds_ticker(self, client):
        resp = client.post("/api/chat", json={"message": "watch PYPL"})
        body = resp.json()

        assert body["watchlist_changes"][0]["ticker"] == "PYPL"
        assert body["watchlist_changes"][0]["action"] == "add"
        assert body["watchlist_changes"][0]["status"] == "executed"

        tickers = {item["ticker"] for item in client.get("/api/watchlist").json()["tickers"]}
        assert "PYPL" in tickers

    def test_remove_removes_ticker(self, client):
        resp = client.post("/api/chat", json={"message": "remove AAPL from watchlist"})
        body = resp.json()

        assert body["watchlist_changes"][0]["action"] == "remove"
        assert body["watchlist_changes"][0]["status"] == "executed"

        tickers = {item["ticker"] for item in client.get("/api/watchlist").json()["tickers"]}
        assert "AAPL" not in tickers

    def test_no_ticker_returns_canned_summary(self, client):
        resp = client.post("/api/chat", json={"message": "how is my portfolio doing?"})
        body = resp.json()

        assert body["trades"] == []
        assert body["watchlist_changes"] == []
        assert "[mock]" in body["message"]

    def test_chat_history_persists_both_turns(self, client, db_path):
        resp = client.post("/api/chat", json={"message": "please buy AAPL"})
        assert resp.status_code == 200

        conn = get_connection(db_path)
        try:
            messages = get_recent_chat_messages(conn)
        finally:
            conn.close()

        assert len(messages) == 2
        assert messages[0]["role"] == "user"
        assert messages[0]["content"] == "please buy AAPL"
        assert messages[0]["actions"] is None

        assert messages[1]["role"] == "assistant"
        assert messages[1]["actions"]["trades_executed"][0]["ticker"] == "AAPL"
        assert messages[1]["actions"]["trades_failed"] == []
        assert messages[1]["actions"]["watchlist_changes_executed"] == []
        assert messages[1]["actions"]["watchlist_changes_failed"] == []

    def test_empty_message_returns_422(self, client):
        resp = client.post("/api/chat", json={"message": ""})
        assert resp.status_code == 422

    def test_missing_message_field_returns_422(self, client):
        resp = client.post("/api/chat", json={})
        assert resp.status_code == 422


class TestChatRealLLMPath:
    """`LLM_MOCK` is intentionally left unset here -- `call_llm` is
    monkeypatched directly so these still never hit the network."""

    def test_valid_structured_response_executes_trade(self, client, monkeypatch):
        fake_response = ChatLLMResponse(
            message="Buying 3 shares of AAPL for you.",
            trades=[TradeAction(ticker="AAPL", side="buy", quantity=3)],
        )
        monkeypatch.setattr("app.api.chat.call_llm", lambda messages: fake_response)

        resp = client.post("/api/chat", json={"message": "buy 3 AAPL"})
        assert resp.status_code == 200
        body = resp.json()

        assert body["message"] == "Buying 3 shares of AAPL for you."
        assert body["trades"][0]["status"] == "executed"
        assert body["trades"][0]["quantity"] == 3
        assert body["trades"][0]["price"] == 150.0

    def test_trade_validation_failure_is_reported_not_crashed(self, client, monkeypatch):
        fake_response = ChatLLMResponse(
            message="Buying a lot of AAPL.",
            trades=[TradeAction(ticker="AAPL", side="buy", quantity=1_000_000)],
        )
        monkeypatch.setattr("app.api.chat.call_llm", lambda messages: fake_response)

        resp = client.post("/api/chat", json={"message": "buy 1000000 AAPL"})
        assert resp.status_code == 200
        body = resp.json()

        assert body["trades"][0]["status"] == "failed"
        assert "Insufficient cash" in body["trades"][0]["error"]

    def test_partial_failure_does_not_lose_other_actions(self, client, monkeypatch):
        fake_response = ChatLLMResponse(
            message="Doing a few things.",
            trades=[
                TradeAction(ticker="AAPL", side="buy", quantity=1),
                TradeAction(ticker="AAPL", side="sell", quantity=1_000),
            ],
        )
        monkeypatch.setattr("app.api.chat.call_llm", lambda messages: fake_response)

        resp = client.post("/api/chat", json={"message": "buy 1 AAPL then sell 1000 AAPL"})
        body = resp.json()

        assert body["trades"][0]["status"] == "executed"
        assert body["trades"][1]["status"] == "failed"

    def test_watchlist_change_executes(self, client, monkeypatch):
        fake_response = ChatLLMResponse(
            message="Added PYPL to your watchlist.",
            watchlist_changes=[WatchlistAction(ticker="PYPL", action="add")],
        )
        monkeypatch.setattr("app.api.chat.call_llm", lambda messages: fake_response)

        resp = client.post("/api/chat", json={"message": "add pypl to my watchlist"})
        body = resp.json()

        assert body["watchlist_changes"][0]["ticker"] == "PYPL"
        assert body["watchlist_changes"][0]["status"] == "executed"

        tickers = {item["ticker"] for item in client.get("/api/watchlist").json()["tickers"]}
        assert "PYPL" in tickers

    def test_llm_watchlist_add_at_cap_is_reported_failed(self, client, monkeypatch):
        """The watchlist cap cannot be bypassed by going through the LLM.

        This is the reason the cap lives in `app/services/watchlist.py` rather
        than in `app/api/watchlist.py` (decision D-07): chat-driven adds call
        the service directly, never the REST route, so a route-layer check
        would leave this path wide open. Phase 2 Success Criterion 3 requires
        the rejection on BOTH surfaces, with the same message. The chat
        endpoint still returns 200 -- a failed action never aborts the request
        (see `backend/CLAUDE.md`, "Request / response shape").
        """
        seeded = len(client.get("/api/watchlist").json()["tickers"])
        for i in range(MAX_WATCHLIST_SIZE - seeded):
            resp = client.post("/api/watchlist", json={"ticker": f"Z{chr(65 + i)}"})
            assert resp.status_code == 201

        fake_response = ChatLLMResponse(
            message="Adding PYPL.",
            trades=[],
            watchlist_changes=[WatchlistAction(ticker="PYPL", action="add")],
        )
        monkeypatch.setattr("app.api.chat.call_llm", lambda messages: fake_response)

        resp = client.post("/api/chat", json={"message": "add PYPL to my watchlist"})
        assert resp.status_code == 200
        body = resp.json()

        assert body["watchlist_changes"][0]["status"] == "failed"
        assert "full" in body["watchlist_changes"][0]["error"].lower()
        assert body["message"] == "Adding PYPL."  # assistant reply still comes back

        listed = client.get("/api/watchlist").json()["tickers"]
        assert len(listed) == MAX_WATCHLIST_SIZE
        assert not any(item["ticker"] == "PYPL" for item in listed)

    def test_invalid_ticker_from_llm_reported_as_failed_trade(self, client, monkeypatch):
        fake_response = ChatLLMResponse(
            message="Buying some 'stock'.",
            trades=[TradeAction(ticker="not a ticker!!", side="buy", quantity=1)],
        )
        monkeypatch.setattr("app.api.chat.call_llm", lambda messages: fake_response)

        resp = client.post("/api/chat", json={"message": "buy some stock"})
        body = resp.json()

        assert body["trades"][0]["status"] == "failed"
        assert "not a valid ticker" in body["trades"][0]["error"]

    def test_malformed_llm_response_handled_gracefully(self, client, monkeypatch, db_path):
        def raise_malformed(messages):
            raise LLMResponseError("boom", raw="not json")

        monkeypatch.setattr("app.api.chat.call_llm", raise_malformed)

        resp = client.post("/api/chat", json={"message": "hello"})
        assert resp.status_code == 200
        body = resp.json()

        assert "trouble understanding" in body["message"]
        assert body["trades"] == []
        assert body["watchlist_changes"] == []

        conn = get_connection(db_path)
        try:
            messages = get_recent_chat_messages(conn)
        finally:
            conn.close()

        assert len(messages) == 2
        assert messages[0]["role"] == "user"
        assert messages[1]["role"] == "assistant"
        assert messages[1]["actions"] == {"error": "llm_response_error"}
