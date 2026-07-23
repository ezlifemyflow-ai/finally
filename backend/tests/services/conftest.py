"""Shared fixtures for app.services tests (no FastAPI involved)."""

import sqlite3

import pytest

from app.market import PriceCache
from db import get_connection


@pytest.fixture
def conn(tmp_path) -> sqlite3.Connection:
    """A fresh, seeded, isolated temp-file DB connection (never the real db/finally.db)."""
    connection = get_connection(tmp_path / "finally.db")
    yield connection
    connection.close()


@pytest.fixture
def cache() -> PriceCache:
    """An empty PriceCache the test populates explicitly with known prices."""
    return PriceCache()
