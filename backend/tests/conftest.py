"""Pytest configuration and fixtures."""

import pytest

from app.market import MarketDataSource, PriceCache


@pytest.fixture
def event_loop_policy():
    """Use the default event loop policy for all async tests."""
    import asyncio

    return asyncio.DefaultEventLoopPolicy()


class FakeMarketDataSource(MarketDataSource):
    """Deterministic MarketDataSource stand-in for tests.

    Unlike the real simulator/Massive sources, this never mutates prices
    on its own -- tests set exact prices via the shared PriceCache and
    control exactly when they change. `start()`/`add_ticker()` seed the
    cache immediately (mirroring SimulatorDataSource's behavior) using
    `initial_prices`, falling back to a flat default for tickers with no
    entry there.
    """

    def __init__(
        self,
        price_cache: PriceCache,
        initial_prices: dict[str, float] | None = None,
        default_price: float = 100.0,
    ) -> None:
        self._cache = price_cache
        self._initial_prices = initial_prices or {}
        self._default_price = default_price
        self._tickers: list[str] = []

    async def start(self, tickers: list[str]) -> None:
        self._tickers = list(tickers)
        for ticker in self._tickers:
            self._cache.update(ticker, self._initial_prices.get(ticker, self._default_price))

    async def stop(self) -> None:
        pass

    async def add_ticker(self, ticker: str) -> None:
        if ticker not in self._tickers:
            self._tickers.append(ticker)
        self._cache.update(ticker, self._initial_prices.get(ticker, self._default_price))

    async def remove_ticker(self, ticker: str) -> None:
        self._tickers = [t for t in self._tickers if t != ticker]
        self._cache.remove(ticker)

    def get_tickers(self) -> list[str]:
        return list(self._tickers)
