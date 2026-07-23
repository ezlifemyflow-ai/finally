"""Unit tests for app.services.watchlist."""

import pytest

from app.services import (
    add_ticker_to_watchlist,
    get_watchlist_with_prices,
    remove_ticker_from_watchlist,
)
from db import get_watchlist
from tests.conftest import FakeMarketDataSource


@pytest.fixture
def source(cache):
    return FakeMarketDataSource(cache, initial_prices={"AAPL": 150.0})


class TestGetWatchlistWithPrices:
    def test_includes_default_seed_tickers(self, conn, cache):
        items = get_watchlist_with_prices(conn, cache)
        tickers = {item["ticker"] for item in items}
        assert "AAPL" in tickers
        assert len(items) == 10  # default seed watchlist size

    def test_ticker_with_no_cached_price_has_null_fields(self, conn, cache):
        # Nothing has been written to the cache at all.
        items = get_watchlist_with_prices(conn, cache)
        assert all(item["price"] is None for item in items)


class TestAddTickerToWatchlist:
    async def test_add_new_ticker_persists_and_starts_streaming(self, conn, cache, source):
        await source.start([])  # start with nothing so PYPL is genuinely new

        item = await add_ticker_to_watchlist(conn, source, cache, "pypl")

        assert item["ticker"] == "PYPL"
        assert any(row["ticker"] == "PYPL" for row in get_watchlist(conn))
        assert "PYPL" in source.get_tickers()
        assert cache.get_price("PYPL") is not None

    async def test_add_existing_ticker_is_idempotent(self, conn, cache, source):
        await source.start(["AAPL"])

        before = len(get_watchlist(conn))
        item = await add_ticker_to_watchlist(conn, source, cache, "AAPL")
        after = len(get_watchlist(conn))

        assert before == after  # no duplicate row
        assert item["ticker"] == "AAPL"


class TestRemoveTickerFromWatchlist:
    async def test_remove_ticker_persists_and_stops_streaming(self, conn, cache, source):
        await source.start(["AAPL"])

        await remove_ticker_from_watchlist(conn, source, "AAPL")

        assert not any(row["ticker"] == "AAPL" for row in get_watchlist(conn))
        assert "AAPL" not in source.get_tickers()
        assert cache.get("AAPL") is None

    async def test_remove_ticker_not_on_watchlist_is_noop(self, conn, cache, source):
        await source.start([])
        # Should not raise even though "GHI" was never added.
        await remove_ticker_from_watchlist(conn, source, "GHI")
