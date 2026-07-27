"""Shared fixtures for route-level (TestClient) tests.

Each test gets a fresh temp-file DB and a FakeMarketDataSource with known,
fixed starting prices -- never the real db/finally.db, and never the
randomized GBM simulator, so trade/valuation assertions are exact.
"""

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.market import PriceCache
from tests.conftest import FakeMarketDataSource

KNOWN_PRICES = {"AAPL": 150.0, "GOOGL": 100.0}


@pytest.fixture
def db_path(tmp_path):
    return tmp_path / "finally.db"


@pytest.fixture
def price_cache():
    return PriceCache()


@pytest.fixture
def market_source(price_cache):
    return FakeMarketDataSource(price_cache, initial_prices=KNOWN_PRICES)


@pytest.fixture
def app(db_path, price_cache, market_source):
    # A huge snapshot_interval means the background snapshot loop never
    # fires during a test, keeping snapshot assertions deterministic
    # (only trade-triggered snapshots exist).
    return create_app(
        db_path=db_path,
        price_cache=price_cache,
        market_source=market_source,
        snapshot_interval=10_000.0,
    )


@pytest.fixture
def client(app):
    with TestClient(app) as test_client:
        yield test_client
