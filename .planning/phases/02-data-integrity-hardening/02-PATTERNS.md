# Phase 2: Data Integrity Hardening - Pattern Map

**Mapped:** 2026-07-29
**Files analyzed:** 11 (5 source edits incl. 2 doc-only, 1 new test file, 4 test-file edits, 1 optional source edit)
**Analogs found:** 10 / 11 (1 file — the AST guard test — has no analog in this repo)

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `backend/app/api/portfolio.py` (EDIT: `DEFAULT_HISTORY_LIMIT` + `Query(default=...)`) | route (controller) | request-response / read | **itself**, lines 33-46 (`trade` route) + `app/api/watchlist.py` for `Query` conventions | exact (in-file precedent) |
| `backend/app/api/watchlist.py` (EDIT: `except ValueError → 400`) | route (controller) | request-response / write | `app/api/portfolio.py:33-46` (`TradeError` → `HTTPException(400)`) | exact |
| `backend/app/services/watchlist.py` (EDIT: `MAX_WATCHLIST_SIZE` + cap guard) | service | CRUD / validate-then-write | `app/services/portfolio.py:34-42, 95-131` (`_EPSILON` const, `TradeError`, validate-before-mutate) | exact |
| `backend/tests/test_db_connection_guard.py` (**NEW**) | test (architectural/static analysis) | file-I/O / batch (source scan) | **none** — see "No Analog Found" | no analog |
| `backend/tests/db/test_connection.py` (EDIT: seed-gate regression) | test | CRUD / state assertion | **itself**, `TestIdempotentInit` lines 65-96 | exact |
| `backend/tests/api/test_routes.py` (EDIT: history-limit + 400 tests) | test | request-response | **itself**, lines 42-47 (400 + `detail` assert) and 81-92 (history) | exact |
| `backend/tests/services/test_watchlist_service.py` (EDIT: cap tests) | test | CRUD (async service) | **itself**, lines 32-51 + `tests/services/test_portfolio_service.py` (`pytest.raises(TradeError)`) | exact |
| `backend/tests/api/test_chat.py` (EDIT: LLM-at-cap failed entry) | test | request-response / event-driven | **itself**, `TestChatRealLLMPath` lines 122-136, 168-182 | exact |
| `backend/app/db_utils.py` (EDIT: docstring correction only) | utility (doc) | n/a | `db/seed.py:28-37` (the docstring that states the *correct* rationale) | role-match |
| `backend/CLAUDE.md` (EDIT: § "DB-connection convention" prose) | config/docs | n/a | `db/seed.py:28-37` | role-match |
| `backend/app/main.py` (OPTIONAL EDIT: `get_connection` → `open_conn` at line 89) | config/entrypoint | request-response | `app/main.py:45` (`_snapshot_loop` already uses `open_conn`) | exact (in-file precedent) |

**Not modified (verified — no change needed):** `backend/db/crud.py`, `backend/db/seed.py`, `backend/app/deps.py`, `backend/app/schemas.py`, `backend/app/api/chat.py`. CONTEXT.md lists these as "files this phase will touch," but RESEARCH.md's call-graph analysis shows each already has the required behavior (crud stays policy-free per C2; seed gate already correct; chat's `except Exception` already surfaces the cap error). Planner should list them as **read-only reference files**, not edit targets.

---

## Pattern Assignments

### `backend/app/api/portfolio.py` (route, request-response)

**Analog:** itself — the file already contains both the `Query` idiom and a module-constant-free route body. The change is confined to lines 49-56.

**Imports pattern** (lines 14-21) — unchanged; `Query` is already imported:
```python
from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Request

from app.deps import db_conn
from app.schemas import PortfolioHistoryOut, PortfolioOut, TradeRequest, TradeResponse
from app.services import TradeError, execute_trade, get_portfolio_state
from db import get_portfolio_snapshots
```

**Existing route to modify** (lines 49-56) — note `db_conn(request)` context-manager wrapping, which must be preserved verbatim:
```python
@router.get("/history", response_model=PortfolioHistoryOut)
def history(
    request: Request,
    limit: int | None = Query(default=None, gt=0, description="Most recent N snapshots"),
) -> PortfolioHistoryOut:
    with db_conn(request) as conn:
        snapshots = get_portfolio_snapshots(conn, limit=limit)
    return PortfolioHistoryOut(snapshots=snapshots)
```
Change `int | None` → `int` and `default=None` → `default=DEFAULT_HISTORY_LIMIT`. Keep `gt=0`. **Do not** add an `if limit is None:` branch (RESEARCH Pitfall 6).

**Module-constant pattern to copy** — from `app/services/portfolio.py:34` and `app/main.py:32`, both of which place a bare `UPPER_SNAKE` constant after imports, before the first def:
```python
# app/main.py:32
SNAPSHOT_INTERVAL_SECONDS = 30.0

# app/services/portfolio.py:34
_EPSILON = 1e-9
```
Public constant (no leading underscore) is correct here since the test imports it. Precedent for a public module constant imported by tests: `db/seed.py:13` `SEED_WATCHLIST_TICKERS`, imported by `tests/db/test_connection.py:9`.

**Docstring/rationale-comment style to copy** — this module's header (lines 1-12) explains *why* the routes are sync `def`, citing `backend/CLAUDE.md`. Match that density for the new constant (cite D-05 / the 30s snapshot cadence).

**Do NOT touch** `db/crud.py:204-225`. Its `limit is None` branch is depended on by `tests/db/test_crud.py:137-161`, and its module docstring (lines 1-13) declares it policy-free:
```python
"""Thin CRUD data-access helpers.
...
straightforward read or write -- no business logic. Trade validation, P&L
math, portfolio valuation, etc. belong to the caller...
"""
```

---

### `backend/app/api/watchlist.py` (route, request-response)

**Analog:** `backend/app/api/portfolio.py` lines 33-46 — the canonical domain-error → HTTP 400 translation in this codebase.

**Auth/guard pattern:** none — this project has no auth layer (single-user, `user_id="default"`). Do not add one.

**Core pattern to copy — domain error → HTTP 400** (`app/api/portfolio.py:33-46`):
```python
@router.post("/trade", response_model=TradeResponse)
def trade(payload: TradeRequest, request: Request) -> TradeResponse:
    with db_conn(request) as conn:
        try:
            result = execute_trade(
                conn,
                request.app.state.price_cache,
                ticker=payload.ticker,
                side=payload.side.value,
                quantity=payload.quantity,
            )
        except TradeError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    return TradeResponse(trade=result["trade"], portfolio=result["portfolio"])
```
Key details to replicate exactly: `try` sits **inside** `with db_conn(request) as conn:`; `detail=str(exc)`; `from exc` chaining; the success `return` is **outside** the `with` block.

**Target — current code** (`app/api/watchlist.py:35-44`, unguarded; returns 500 today per RESEARCH Finding #2):
```python
@router.post("", response_model=WatchlistItemOut, status_code=status.HTTP_201_CREATED)
async def add_ticker_route(payload: WatchlistAddRequest, request: Request) -> WatchlistItemOut:
    with db_conn(request) as conn:
        item = await add_ticker_to_watchlist(
            conn,
            request.app.state.market_source,
            request.app.state.price_cache,
            payload.ticker,
        )
    return WatchlistItemOut(**item)
```

**Second in-file precedent — `ValueError` → `HTTPException`, same module** (lines 47-55). Copy its `except ValueError as exc: ... from exc` shape but use **400**, not 422 (that route's 422 is for a *malformed* ticker; the cap is a well-formed request violating a business rule):
```python
@router.delete("/{ticker}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_ticker_route(ticker: str, request: Request) -> Response:
    try:
        ticker = normalize_ticker(ticker)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
```

**Imports:** no new imports needed — `HTTPException` is already imported at line 15.

---

### `backend/app/services/watchlist.py` (service, CRUD / validate-then-write)

**Analog:** `backend/app/services/portfolio.py` — the sibling service module, same layer, same "validate then mutate atomically" flow.

**Imports pattern** (`app/services/watchlist.py:15-23`) — unchanged; `get_watchlist` is already imported, so the cap check needs **no new import**:
```python
from __future__ import annotations

from app.market import MarketDataSource, PriceCache
from db import (
    DEFAULT_USER_ID,
    add_watchlist_ticker,
    get_watchlist,
    remove_watchlist_ticker,
)
```
Note: no `fastapi` import anywhere in this module — preserve that (constraint C1).

**Module-constant + domain-error pattern** (`app/services/portfolio.py:34-42`):
```python
_EPSILON = 1e-9


class TradeError(ValueError):
    """Raised when a trade fails business-rule validation.

    The message is written to be human-readable as-is -- it is intended
    to be surfaced directly in the chat UI / API error response.
    """
```
D-07 locks the cap to a **plain `ValueError`**, not a subclass — so copy the *message discipline* (human-readable, no HTTP vocabulary, surfaced verbatim on both paths) but not the class.

**Core pattern — validate-before-mutate with f-string messages** (`app/services/portfolio.py:119-131, 138-145`):
```python
    ticker = ticker.strip().upper()
    side = side.strip().lower()
    if side not in ("buy", "sell"):
        raise TradeError(f"Invalid trade side '{side}': must be 'buy' or 'sell'.")
    if quantity <= 0:
        raise TradeError("Trade quantity must be positive.")

    price = price_cache.get_price(ticker)
    if price is None:
        raise TradeError(
            f"No live price available for {ticker} yet -- it may not be on the "
            "watchlist, or the market data feed hasn't produced a price for it."
        )
    ...
        if cost > cash_balance + _EPSILON:
            raise TradeError(
                f"Insufficient cash: buying {quantity:g} shares of {ticker} at "
                f"${price:,.2f} costs ${cost:,.2f}, but available cash is "
                f"${cash_balance:,.2f}."
            )
```
Structural rule: **all raises happen before the `with conn:` write block** — no partial mutation on a rejected request.

**Target — current function** (`app/services/watchlist.py:61-82`). Insert the guard between line 74 (`ticker = ticker.strip().upper()`) and line 75 (`with conn:`), so the newness check compares against already-uppercased DB values (RESEARCH Pitfall 3):
```python
async def add_ticker_to_watchlist(
    conn,
    market_source: MarketDataSource,
    price_cache: PriceCache,
    ticker: str,
    user_id: str = DEFAULT_USER_ID,
) -> dict:
    """Add a ticker to the watchlist: persist it, then tell the market data source.

    Idempotent -- re-adding an already-watched ticker is a no-op on the DB
    side (per ``db.add_watchlist_ticker``) and ``MarketDataSource.add_ticker``
    is documented as a no-op if already present.
    """
    ticker = ticker.strip().upper()
    with conn:
        add_watchlist_ticker(conn, ticker, user_id)
    await market_source.add_ticker(ticker)

    rows = get_watchlist(conn, user_id)
    row = next((r for r in rows if r["ticker"] == ticker), None)
    assert row is not None  # just inserted (or already present)
    return _to_item(row, price_cache)
```
The existing docstring already documents the idempotency contract — extend it with a `Raises:` section rather than replacing it (the `Raises:` block style has precedent in `execute_trade`'s docstring, `app/services/portfolio.py:103-118`).

**Row-membership idiom already in this file** (line 80) — reuse for the newness check rather than inventing a new one:
```python
    row = next((r for r in rows if r["ticker"] == ticker), None)
```

**Chat path — read-only reference, NO EDIT** (`app/api/chat.py:149-163`). This already converts the service's `ValueError` into a per-item `failed` entry; confirm the plan does not duplicate the cap check here:
```python
            try:
                if change.action == "add":
                    await add_ticker_to_watchlist(conn, market_source, price_cache, ticker)
                else:
                    await remove_ticker_from_watchlist(conn, market_source, ticker)
            except Exception as exc:  # noqa: BLE001 -- defensive: no typed error today
                watchlist_results.append(
                    ChatWatchlistResult(
                        ticker=ticker, action=change.action, status="failed", error=str(exc)
                    )
                )
```

---

### `backend/tests/db/test_connection.py` (test, CRUD state assertion) — EDIT

**Analog:** itself, `TestIdempotentInit` (lines 65-96) — same class, same fixture, same three-step shape.

**Imports pattern** (lines 1-9) — the new test needs `remove_watchlist_ticker` appended to the `db.crud` import line:
```python
"""Tests for schema creation, lazy initialization, and idempotency."""

import sqlite3

import pytest

from db import DEFAULT_DB_PATH, get_connection, init_db
from db.crud import get_cash_balance, get_watchlist, update_cash_balance
from db.seed import SEED_WATCHLIST_TICKERS
```
Note: **no `from __future__ import annotations`** in this test file — match the file's existing style. (Some test files have it, e.g. `tests/api/test_chat.py:16`; follow whichever the edited file already uses.)

**Core pattern to copy — mutate / close / reconnect / assert** (lines 77-86):
```python
    def test_get_connection_does_not_reset_existing_data(self, db_path):
        conn = get_connection(db_path)
        update_cash_balance(conn, 12345.0)
        conn.commit()
        conn.close()

        # Re-opening (which re-runs schema + seed) must not clobber the change.
        conn2 = get_connection(db_path)
        assert get_cash_balance(conn2) == 12345.0
        conn2.close()
```
The new seed-gate regression test is this exact shape with `remove_watchlist_ticker(conn, "AAPL")` substituted for `update_cash_balance`, asserting `"AAPL" not in tickers` and `len(tickers) == len(SEED_WATCHLIST_TICKERS) - 1`. Place it in `TestIdempotentInit` (its docstring — "Calling init multiple times must not wipe or duplicate data" — already covers this).

**Fixtures available** (`tests/db/conftest.py:10-21`) — use `db_path`, not `conn`, since the test needs to control connection lifetime:
```python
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
```

**Source under test — read-only reference** (`db/seed.py:27-42`); the docstring here is the *correct* rationale that the stale docs in `app/db_utils.py` and `backend/CLAUDE.md` should be rewritten to match:
```python
def seed_default_data(conn: sqlite3.Connection, user_id: str = DEFAULT_USER_ID) -> None:
    """Insert the default user profile and watchlist on first init only.

    Seeding only happens once: if a users_profile row for `user_id` already
    exists, this is a no-op. ... Gating on profile existence makes seeding a
    true one-time event instead of relying on watchlist row presence.
    """
    row = conn.execute(
        "SELECT 1 FROM users_profile WHERE id = ?", (user_id,)
    ).fetchone()
    if row is not None:
        return
```

---

### `backend/tests/api/test_routes.py` (test, request-response) — EDIT

**Analog:** itself. Two existing tests are the direct templates.

**400 + message assertion pattern** (lines 42-47) — copy verbatim for the watchlist-cap test:
```python
    def test_trade_insufficient_cash_returns_400(self, client):
        resp = client.post(
            "/api/portfolio/trade", json={"ticker": "AAPL", "quantity": 1000, "side": "buy"}
        )
        assert resp.status_code == 400
        assert "Insufficient cash" in resp.json()["detail"]
```

**History-route test pattern** (lines 81-92) — the two tests the default-limit change must not break, and the shape the new limit tests copy:
```python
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
```

**Idempotency test that must keep passing at the cap** (lines 116-121) — the plan must add an "add existing ticker while at cap still 201" variant:
```python
    def test_add_existing_ticker_is_idempotent(self, client):
        resp = client.post("/api/watchlist", json={"ticker": "AAPL"})
        assert resp.status_code == 201

        listed = client.get("/api/watchlist").json()["tickers"]
        assert sum(1 for item in listed if item["ticker"] == "AAPL") == 1
```

**Fixtures** (`tests/api/conftest.py:15, 33-49`) — `client` is the only fixture the new tests need; note `snapshot_interval=10_000.0` keeps the background snapshot loop from firing, so history assertions stay deterministic:
```python
KNOWN_PRICES = {"AAPL": 150.0, "GOOGL": 100.0}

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
```

**Filler-ticker trap** — the seeded watchlist is 10 tickers, so a cap test must add 15 more. Ticker validation (`app/schemas.py:15`) **rejects digits**:
```python
_TICKER_RE = re.compile(r"^[A-Z]{1,10}(\.[A-Z]{1,2})?$")
```
Use letter-only fillers (e.g. `f"Z{chr(65 + i)}"` → `ZA`, `ZB`, …), never `f"ZZ{i:02d}"`.

---

### `backend/tests/services/test_watchlist_service.py` (test, CRUD / async service) — EDIT

**Analog:** itself, `TestAddTickerToWatchlist` (lines 32-51).

**Imports + fixture pattern** (lines 1-16):
```python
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
```
`MAX_WATCHLIST_SIZE` must be imported from `app.services.watchlist` (not `app.services`) unless the plan also re-exports it in `app/services/__init__.py` — check that file before writing the import.

**Async test pattern** (lines 33-51) — bare `async def` with no decorator (`asyncio_mode = "auto"`):
```python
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
```

**Raises-assertion pattern** — from the sibling service test suite (`tests/services/test_portfolio_service.py`, `pytest.raises(TradeError)`) and `tests/db/test_connection.py:125-130`:
```python
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(...)
```
For the cap: `with pytest.raises(ValueError, match="full"):` — assert on the message, since the type is a bare `ValueError`.

**Fixtures** (`tests/services/conftest.py:11-22`) — `conn` is a seeded temp-file DB (10 tickers already present), `cache` is empty:
```python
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
```

---

### `backend/tests/api/test_chat.py` (test, request-response) — EDIT

**Analog:** itself, `TestChatRealLLMPath` (lines 118-182). Add the cap test to that class (not `TestChatMockMode`), since it needs a specific `watchlist_changes` payload.

**Imports pattern** (lines 16-22) — `WatchlistAction` is already imported:
```python
from __future__ import annotations

import pytest

from app.llm.client import LLMResponseError
from app.llm.schemas import ChatLLMResponse, TradeAction, WatchlistAction
from db import get_connection, get_recent_chat_messages
```

**Core pattern — monkeypatch `call_llm`, assert per-item result** (lines 122-136 + 168-182):
```python
class TestChatRealLLMPath:
    """`LLM_MOCK` is intentionally left unset here -- `call_llm` is
    monkeypatched directly so these still never hit the network."""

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
```

**Failed-action assertion pattern** (lines 138-150) — the shape the cap test copies (`status == "failed"` + substring on `error`, response still 200):
```python
    def test_trade_validation_failure_is_reported_not_crashed(self, client, monkeypatch):
        ...
        resp = client.post("/api/chat", json={"message": "buy 1000000 AAPL"})
        assert resp.status_code == 200
        body = resp.json()

        assert body["trades"][0]["status"] == "failed"
        assert "Insufficient cash" in body["trades"][0]["error"]
```

**Setup note:** filling the watchlist to the cap inside this test should go through `client.post("/api/watchlist", ...)` (same `client` fixture, same DB) — reuse the letter-only filler tickers noted above.

---

### `backend/app/db_utils.py` + `backend/CLAUDE.md` (docs, no behavior change)

**Analog:** `backend/db/seed.py:28-37` — the docstring that correctly describes the *current* two-layer protection. Rewrite the stale prose to match its framing.

**Stale text to correct** (`app/db_utils.py:1-20`, lines 5-12 are the wrong part):
```python
"""Low-level DB connection helper for request-scoped and background-task use.

Deliberately does NOT call `db.get_connection()` for these connections.
`get_connection()` re-runs both schema creation *and* default-data seeding
(via `INSERT OR IGNORE`) on every single call. ... Once a
user deletes one of those tickers, that constraint no longer blocks the
insert -- so the very next `get_connection()` call would silently
resurrect it.
"""
```
Corrected framing should state: seeding is gated on `users_profile` existence (`db/seed.py:38-42`) so resurrection cannot occur today; `open_conn()` remains the right call post-startup because `get_connection()` re-runs `executescript(schema.sql)` + a `SELECT` on every call (wasteful per-request), and the call-site split is defense-in-depth if the seed gate is ever weakened.

**Keep intact** (lines 30-48): the `:memory:` rejection docstring and its `ValueError` — that rationale is still accurate and is referenced by `app/main.py:73-80` and `tests/api/conftest.py`.

`backend/CLAUDE.md` § "DB-connection convention -- important gotcha" (the paragraph beginning "**Why not just call `db.get_connection()` on every request**") needs the same correction. Precedent for this kind of edit: Phase 1's HYG-03.

---

### `backend/app/main.py` (OPTIONAL — RESEARCH Open Question 1)

**Analog:** itself, `_snapshot_loop` (lines 44-51), which already uses `open_conn`:
```python
        try:
            conn = open_conn(db_path)
            try:
                state = get_portfolio_state(conn, price_cache)
                with conn:
                    insert_portfolio_snapshot(conn, state["total_value"])
            finally:
                conn.close()
        except Exception:
            # A single failed snapshot shouldn't kill the background task.
            logger.exception("Portfolio snapshot loop iteration failed")
```

**Target** (lines 87-93) — the one sanctioned `get_connection` call site outside `db/`:
```python
        init_db(db_path)

        conn = get_connection(db_path)
        try:
            tickers = [row["ticker"] for row in get_watchlist(conn)]
        finally:
            conn.close()
```
If changed to `open_conn(db_path)`, also drop `get_connection` from the line-28 import and drop `Path("app/main.py")` from the guard's `ALLOWED_CALLERS`. If left as-is, `app/main.py` stays in the allowlist. Both are valid; D-01 sanctions the current form.

**Constraint C8:** the `app.mount("/", StaticFiles(...))` call at line 134 must remain the last registration — do not reorder anything in `create_app`.

---

## Shared Patterns

### Domain error → HTTP status translation
**Source:** `backend/app/api/portfolio.py:44-45`
**Apply to:** `app/api/watchlist.py::add_ticker_route`
```python
        except TradeError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
```
Rules: catch at the route boundary only; `str(exc)` as `detail`; `from exc`; services never import `fastapi` (C1).

### Module-level policy constant
**Source:** `backend/app/main.py:32`, `backend/app/services/portfolio.py:34`, `backend/db/seed.py:13`
**Apply to:** `DEFAULT_HISTORY_LIMIT` in `app/api/portfolio.py`, `MAX_WATCHLIST_SIZE` in `app/services/watchlist.py`
```python
SNAPSHOT_INTERVAL_SECONDS = 30.0
```
`UPPER_SNAKE`, placed immediately after imports and before the first `def`/`class`; public (no `_` prefix) when tests import it; preceded by a `#:` or `#` rationale comment citing the driving decision (C3).

### Request-scoped DB connection
**Source:** `backend/app/deps.py:26-33`
**Apply to:** every route body touched this phase — the `with db_conn(request) as conn:` wrapper must be preserved exactly; never call `db.get_connection()` in a route.
```python
@contextmanager
def db_conn(request: Request) -> Iterator[sqlite3.Connection]:
    """Open a request-scoped DB connection against the app's configured db_path."""
    conn = open_conn(request.app.state.db_path)
    try:
        yield conn
    finally:
        conn.close()
```

### Rationale docstrings citing PLAN.md / CLAUDE.md
**Source:** `backend/app/api/portfolio.py:1-12`, `backend/app/services/portfolio.py:1-17`, `backend/db/seed.py:28-37`
**Apply to:** every new constant, function, and test module this phase adds (C3)
```python
"""Portfolio, trade, and history routes.

Route handlers here are defined as plain `def` (not `async def`). FastAPI/
Starlette runs sync route functions in a threadpool automatically, which
is the simplest safe way to call blocking sqlite3 code ... -- see
`backend/CLAUDE.md` for the fuller rationale ...
"""
```

### Test module layout
**Source:** `backend/tests/db/test_connection.py:1-22`, `backend/tests/api/test_routes.py:1-11`
**Apply to:** all test edits + the new guard file
```python
"""Tests for schema creation, lazy initialization, and idempotency."""

import sqlite3

import pytest

from db import DEFAULT_DB_PATH, get_connection, init_db
```
Rules: one-line module docstring; grouping classes named `Test<Behavior>` with a one-line docstring; plain `def test_*` (sync) / bare `async def test_*` (asyncio auto mode, no decorator); fixtures come from the nearest `conftest.py`; `tmp_path`-based DBs only (C6); ruff lints `tests/` too (C5).

### Temp-file DB isolation
**Source:** `backend/tests/api/conftest.py:18-20`, `backend/tests/db/conftest.py:10-13`, `backend/tests/services/conftest.py:11-16`
**Apply to:** every new test that touches a DB
```python
@pytest.fixture
def db_path(tmp_path):
    return tmp_path / "finally.db"
```
Never `:memory:` (rejected by `open_conn`/`create_app`), never the real `db/finally.db`.

---

## No Analog Found

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `backend/tests/test_db_connection_guard.py` | test (architectural / static source analysis) | file-I/O + batch | No architecture/lint-style test exists anywhere in this repo. All 15 existing test modules exercise runtime behavior against a temp DB or `TestClient`; none reads source files, and `import ast` / `rglob` appear nowhere in `app/`, `db/`, or `tests/` (verified by grep). |

**Planner guidance for this file:** use RESEARCH.md's verified prototype (02-RESEARCH.md lines 572-694) as the implementation source — it was executed against this repo (31 files scanned, 1 hit at `app/main.py:89`, 0 false positives). Two partial patterns from the codebase still apply:

**1. Repo-root walk-up via `Path(__file__)`** — the established cwd-independent path idiom (`db/connection.py:22-25`, mirrored in `app/main.py:132`):
```python
_SCHEMA_PATH = Path(__file__).parent / "schema.sql"

# backend/db/connection.py -> backend/db -> backend -> <repo_root> -> db/finally.db
DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent.parent / "db" / "finally.db"
```
The guard's `BACKEND_DIR = Path(__file__).resolve().parent.parent` follows this exactly, and the walk-up comment style should be copied.

**2. Test-class grouping** — `tests/db/test_connection.py`'s four `Test*` classes with one-line docstrings map directly onto the guard's `TestGetConnectionCallSites` / `TestScannerItself` split.

**Must-have safeguards (RESEARCH Pitfall 2):** the non-trivial-scan assertion (`len(scanned) >= 25`, `Path("app/main.py") in scanned`) and the positive/negative control tests. Compare allowlist entries as `Path` objects derived from `path.relative_to(BACKEND_DIR)` — raw string comparison silently never matches on Windows (`app\main.py` vs `app/main.py`).

**Placement:** `backend/tests/` root (alongside `conftest.py`), not a subdirectory — it mirrors no single source package. Picked up automatically by `testpaths = ["tests"]` + `python_files = ["test_*.py"]`; no config change.

---

## Metadata

**Analog search scope:** `backend/app/` (api, services, market, llm, db_utils, deps, main, schemas), `backend/db/` (connection, crud, seed), `backend/tests/` (all 15 modules + 4 conftest files), `backend/CLAUDE.md`, root `CLAUDE.md`
**Files scanned:** 24 read (17 source/test files read in full, 3 targeted ranges, 4 conftest files) + 2 greps across 31 backend `.py` files
**Project skills checked:** `.claude/skills/cerebras/SKILL.md` — not applicable (this phase writes no LLM-calling code)
**Pattern extraction date:** 2026-07-29
