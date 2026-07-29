"""Route-level tests: status codes and response shapes over HTTP via TestClient."""

import pytest

from app.api.portfolio import DEFAULT_HISTORY_LIMIT
from app.services.watchlist import MAX_WATCHLIST_SIZE
from db import get_connection, insert_portfolio_snapshot


def _seed_snapshots(db_path, count: int) -> None:
    """Insert `count` snapshots with ascending total_value (10_000.0 + i).

    Opens its own connection against the same temp-file DB the `client`
    fixture uses, so the route sees these rows. `insert_portfolio_snapshot`
    deliberately does not commit (callers group writes into one transaction),
    hence the explicit commit here.
    """
    conn = get_connection(db_path)
    try:
        for i in range(count):
            insert_portfolio_snapshot(conn, 10_000.0 + i)
        conn.commit()
    finally:
        conn.close()


def _fill_watchlist(client) -> None:
    """POST letter-only fillers until the watchlist holds MAX_WATCHLIST_SIZE tickers.

    Fillers are `ZA`, `ZB`, ... rather than numbered: the ticker pattern in
    `app.schemas` rejects digits, so numbered fillers would 422 at the Pydantic
    layer and the cap would never be exercised.
    """
    seeded = len(client.get("/api/watchlist").json()["tickers"])
    for i in range(MAX_WATCHLIST_SIZE - seeded):
        resp = client.post("/api/watchlist", json={"ticker": f"Z{chr(65 + i)}"})
        assert resp.status_code == 201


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

    def test_history_default_limit_bounds_response(self, client, db_path):
        """An unpaginated GET must stay bounded on a long-running container.

        Snapshots accrue every 30s (`app.main.SNAPSHOT_INTERVAL_SECONDS`) plus
        one per trade and are never pruned, so without a default the response
        would grow without limit. Per decision D-05 the default is
        `DEFAULT_HISTORY_LIMIT`, and it must return the MOST RECENT window
        (still oldest-first) so the P&L chart shows current data.
        """
        total = DEFAULT_HISTORY_LIMIT + 100
        _seed_snapshots(db_path, total)

        resp = client.get("/api/portfolio/history")
        assert resp.status_code == 200
        snapshots = resp.json()["snapshots"]
        assert len(snapshots) == DEFAULT_HISTORY_LIMIT
        # Values were inserted ascending as 10_000.0 + i, and the limited query
        # returns the newest `limit` rows oldest-first -- so the window is the
        # tail, not the head.
        assert snapshots[-1]["total_value"] == pytest.approx(10_000.0 + total - 1)
        assert snapshots[0]["total_value"] == pytest.approx(10_000.0 + 100)

    def test_history_explicit_limit_overrides_default(self, client, db_path):
        """An explicit ?limit wins in both directions -- there is no clamp (D-05)."""
        _seed_snapshots(db_path, DEFAULT_HISTORY_LIMIT + 100)

        smaller = client.get("/api/portfolio/history?limit=3")
        assert smaller.status_code == 200
        assert len(smaller.json()["snapshots"]) == 3

        larger = client.get(f"/api/portfolio/history?limit={DEFAULT_HISTORY_LIMIT + 50}")
        assert larger.status_code == 200
        assert len(larger.json()["snapshots"]) > DEFAULT_HISTORY_LIMIT

    def test_history_rejects_non_positive_limit(self, client):
        """The pre-existing `gt=0` validation is preserved by the new default."""
        resp = client.get("/api/portfolio/history?limit=0")
        assert resp.status_code == 422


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

    def test_add_ticker_beyond_cap_returns_400(self, client):
        """A 26th distinct ticker is rejected as a business-rule violation, not a 500.

        This also fixes a pre-existing bug: `add_ticker_route` had no
        `try`/`except` at all, so ANY `ValueError` raised by the service
        escaped the handler and surfaced as HTTP 500. (The 422s this route
        already produced come from Pydantic's field validator, which runs
        before the handler body.)
        """
        _fill_watchlist(client)

        resp = client.post("/api/watchlist", json={"ticker": "PYPL"})
        assert resp.status_code == 400
        assert "full" in resp.json()["detail"].lower()

        listed = client.get("/api/watchlist").json()["tickers"]
        assert len(listed) == MAX_WATCHLIST_SIZE
        assert not any(item["ticker"] == "PYPL" for item in listed)

    def test_add_existing_ticker_at_cap_is_still_idempotent(self, client):
        """Re-adding an already-watched ticker at the cap is still a 201 no-op.

        The service gates the cap on newness, so a user or LLM retry never
        turns into an error just because the watchlist happens to be full.
        """
        _fill_watchlist(client)

        resp = client.post("/api/watchlist", json={"ticker": "AAPL"})
        assert resp.status_code == 201

        listed = client.get("/api/watchlist").json()["tickers"]
        assert len(listed) == MAX_WATCHLIST_SIZE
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
