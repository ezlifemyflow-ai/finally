"""Shared fixtures for db tests."""

import sqlite3

import pytest

from db import get_connection


@pytest.fixture
def db_path(tmp_path):
    """Path to a fresh (nonexistent) SQLite file inside a temp directory."""
    return tmp_path / "finally.db"


@pytest.fixture
def conn(db_path) -> sqlite3.Connection:
    """An initialized, seeded connection to a fresh temp-file database."""
    connection = get_connection(db_path)
    yield connection
    connection.close()
