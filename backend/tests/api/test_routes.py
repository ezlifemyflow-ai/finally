"""Route-level tests: status codes and response shapes over HTTP via TestClient."""

import pytest


class TestHealth:
    def test_health_ok(self, client):
        resp = client.get("/api/health")
        assert resp.status_code == 200
        assert resp.json() == {"status": "ok"}


class TestPortfolioRoutes:
    def test_get_portfolio_initial_state(self, client):
        resp = client.get("/api/portfolio")
        assert resp.status_code == 200
        body = resp.json()
        assert body["cash_balance"] == 10000.0
        assert body["positions"] == []
        assert body["total_value"] == 10000.0

    def test_trade_buy_success(self, client):
        resp = client.post(
            "/api/portfolio/trade", json={"ticker": "AAPL", "quantity": 10, "side": "buy"}
        )
        assert resp.status_code == 200
        body = resp.json()
        assert body["trade"]["ticker"] == "AAPL"
        assert body["trade"]["side"] == "buy"
        assert body["trade"]["price"] == 150.0
        assert body["portfolio"]["cash_balance"] == pytest.approx(10000.0 - 1500.0)
        assert len(body["portfolio"]["positions"]) == 1
        assert body["portfolio"]["positions"][0]["quantity"] == 10

    def test_trade_lowercase_ticker_is_normalized(self, client):
        resp = client.post(
            "/api/portfolio/trade", json={"ticker": "aapl", "quantity": 1, "side": "buy"}
        )
        assert resp.status_code == 200
        assert resp.json()["trade"]["ticker"] == "AAPL"

    def test_trade_insufficient_cash_returns_400(self, client):
        resp = client.post(
            "/api/portfolio/trade", json={"ticker": "AAPL", "quantity": 1000, "side": "buy"}
        )
        assert resp.status_code == 400
        assert "Insufficient cash" in resp.json()["detail"]

    def test_trade_sell_more_than_owned_returns_400(self, client):
        resp = client.post(
            "/api/portfolio/trade", json={"ticker": "AAPL", "quantity": 5, "side": "sell"}
        )
        assert resp.status_code == 400
        assert "Insufficient shares" in resp.json()["detail"]

    def test_trade_unknown_ticker_returns_400(self, client):
        resp = client.post(
            "/api/portfolio/trade", json={"ticker": "ZZZZ", "quantity": 1, "side": "buy"}
        )
        assert resp.status_code == 400
        assert "No live price" in resp.json()["detail"]

    def test_trade_negative_quantity_returns_422(self, client):
        resp = client.post(
            "/api/portfolio/trade", json={"ticker": "AAPL", "quantity": -1, "side": "buy"}
        )
        assert resp.status_code == 422

    def test_trade_invalid_side_returns_422(self, client):
        resp = client.post(
            "/api/portfolio/trade", json={"ticker": "AAPL", "quantity": 1, "side": "hold"}
        )
        assert resp.status_code == 422

    def test_trade_invalid_ticker_returns_422(self, client):
        resp = client.post(
            "/api/portfolio/trade", json={"ticker": "$$$", "quantity": 1, "side": "buy"}
        )
        assert resp.status_code == 422

    def test_history_after_trade_has_snapshot(self, client):
        client.post("/api/portfolio/trade", json={"ticker": "AAPL", "quantity": 1, "side": "buy"})
        resp = client.get("/api/portfolio/history")
        assert resp.status_code == 200
        snapshots = resp.json()["snapshots"]
        assert len(snapshots) == 1
        assert snapshots[0]["total_value"] == pytest.approx(10000.0)

    def test_history_empty_before_any_trade(self, client):
        resp = client.get("/api/portfolio/history")
        assert resp.status_code == 200
        assert resp.json()["snapshots"] == []


class TestWatchlistRoutes:
    def test_get_watchlist_has_default_tickers(self, client):
        resp = client.get("/api/watchlist")
        assert resp.status_code == 200
        tickers = {item["ticker"] for item in resp.json()["tickers"]}
        assert "AAPL" in tickers
        assert len(tickers) == 10

    def test_get_watchlist_known_price_populated(self, client):
        resp = client.get("/api/watchlist")
        aapl = next(item for item in resp.json()["tickers"] if item["ticker"] == "AAPL")
        assert aapl["price"] == 150.0

    def test_add_ticker_success(self, client):
        resp = client.post("/api/watchlist", json={"ticker": "pypl"})
        assert resp.status_code == 201
        assert resp.json()["ticker"] == "PYPL"

        listed = client.get("/api/watchlist").json()["tickers"]
        assert any(item["ticker"] == "PYPL" for item in listed)

    def test_add_existing_ticker_is_idempotent(self, client):
        resp = client.post("/api/watchlist", json={"ticker": "AAPL"})
        assert resp.status_code == 201

        listed = client.get("/api/watchlist").json()["tickers"]
        assert sum(1 for item in listed if item["ticker"] == "AAPL") == 1

    def test_add_invalid_ticker_returns_422(self, client):
        resp = client.post("/api/watchlist", json={"ticker": "not a ticker!"})
        assert resp.status_code == 422

    def test_remove_ticker_success(self, client):
        resp = client.delete("/api/watchlist/AAPL")
        assert resp.status_code == 204

        listed = client.get("/api/watchlist").json()["tickers"]
        assert not any(item["ticker"] == "AAPL" for item in listed)

    def test_remove_nonexistent_ticker_is_noop_204(self, client):
        resp = client.delete("/api/watchlist/GHI")
        assert resp.status_code == 204
