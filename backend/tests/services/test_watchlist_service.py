"""Unit tests for app.services.watchlist."""

import pytest

from app.services import (
    add_ticker_to_watchlist,
    get_watchlist_with_prices,
    remove_ticker_from_watchlist,
)
from app.services.watchlist import MAX_WATCHLIST_SIZE
from db import get_watchlist
from tests.conftest import FakeMarketDataSource


@pytest.fixture
def source(cache):
    return FakeMarketDataSource(cache, initial_prices={"AAPL": 150.0})


async def _fill_watchlist(conn, source, cache, target: int = MAX_WATCHLIST_SIZE) -> None:
    """Grow the seeded 10-ticker watchlist until it holds exactly `target` rows.

    Fillers are letter-only (`ZA`, `ZB`, ...) rather than numbered: the shared
    ticker pattern in `app.schemas` rejects digits, so numbered fillers would
    pass here but fail the route-level variants of these tests.
    """
    i = 0
    while len(get_watchlist(conn)) < target:
        await add_ticker_to_watchlist(conn, source, cache, f"Z{chr(65 + i)}")
        i += 1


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

    async def test_add_new_ticker_at_cap_raises(self, conn, cache, source):
        """A brand-new ticker at MAX_WATCHLIST_SIZE is rejected, and nothing is written.

        Bounds streaming cost (decision D-06): every watched ticker adds
        per-tick simulator work and enlarges every `/api/stream/prices` frame.
        The raise must happen before the `with conn:` write block and before
        `market_source.add_ticker`, so a rejected add leaves behind neither a
        DB row nor a live price subscription.
        """
        await source.start([])  # start with nothing so PYPL is genuinely new
        await _fill_watchlist(conn, source, cache)
        assert len(get_watchlist(conn)) == MAX_WATCHLIST_SIZE

        with pytest.raises(ValueError, match="full"):
            await add_ticker_to_watchlist(conn, source, cache, "PYPL")

        assert len(get_watchlist(conn)) == MAX_WATCHLIST_SIZE  # no partial write
        assert "PYPL" not in source.get_tickers()

    async def test_add_existing_ticker_at_cap_still_succeeds(self, conn, cache, source):
        """The documented idempotency contract survives the cap.

        The guard gates on NEWNESS, not on the row count alone -- a bare
        `len(...) >= MAX` check would start failing user/LLM retries of an
        already-watched ticker the moment the watchlist filled up. Lowercase
        input also pins that membership is compared after `.strip().upper()`,
        because the DB stores tickers uppercased.
        """
        await source.start(["AAPL"])
        await _fill_watchlist(conn, source, cache)

        item = await add_ticker_to_watchlist(conn, source, cache, "aapl")

        assert item["ticker"] == "AAPL"
        assert len(get_watchlist(conn)) == MAX_WATCHLIST_SIZE

    async def test_add_new_ticker_below_cap_succeeds(self, conn, cache, source):
        """One slot short of the cap a new ticker still fits -- pins `>=`, not `>`."""
        await source.start([])
        await _fill_watchlist(conn, source, cache, MAX_WATCHLIST_SIZE - 1)
        assert len(get_watchlist(conn)) == MAX_WATCHLIST_SIZE - 1

        item = await add_ticker_to_watchlist(conn, source, cache, "PYPL")

        assert item["ticker"] == "PYPL"
        assert len(get_watchlist(conn)) == MAX_WATCHLIST_SIZE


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
