# Testing Patterns

**Analysis Date:** 2026-07-27

## Scope Note

Only the backend market-data subsystem has tests today (`backend/tests/market/`, 73 tests, mirroring `backend/app/market/`). There are no tests yet for API routes, services, LLM/chat integration, or the database layer — those modules don't exist as source yet either (see `CONVENTIONS.md` scope note). There is no frontend project yet (`frontend/` is empty), so no frontend testing framework is configured. The E2E strategy described in `planning/PLAN.md` §12 (Playwright + `docker-compose.test.yml` in `test/`) is not yet implemented — `test/` exists as an empty directory. The patterns below reflect the established backend unit/integration testing approach to replicate as the rest of the system is built.

## Test Framework

**Runner:**
- `pytest` >= 8.3.0, config in `backend/pyproject.toml` under `[tool.pytest.ini_options]`
- `testpaths = ["tests"]`, `python_files = ["test_*.py"]`, `python_classes = ["Test*"]`, `python_functions = ["test_*"]`
- `pytest-asyncio` >= 0.24.0, `asyncio_mode = "auto"` (no `@pytest.mark.asyncio` strictly required on individual functions when `asyncio_mode = auto`, though the codebase still marks async test classes explicitly — see below), `asyncio_default_fixture_loop_scope = "function"`
- `pytest-cov` >= 5.0.0 for coverage reporting

**Assertion Library:**
- Plain `assert` statements (pytest's assertion rewriting) — no separate assertion library (no `unittest.TestCase`, no `hamcrest`)

**Mocking:**
- `unittest.mock` — `MagicMock`, `patch`, `patch.object`, `patch.dict` (standard library, no `pytest-mock` dependency)

**Run Commands** (from `backend/CLAUDE.md`, run from `backend/`):
```bash
uv run --extra dev pytest -v              # All tests, verbose
uv run --extra dev pytest --cov=app       # With coverage
uv run --extra dev ruff check app/ tests/ # Lint (not tests, but run alongside)
```

Coverage with missing-line detail (used for this analysis):
```bash
uv run --extra dev pytest --cov=app --cov-report=term-missing -q
```

## Test File Organization

**Location:**
- Fully separate test tree, not co-located: `backend/tests/` mirrors `backend/app/` one level down — `backend/tests/market/test_cache.py` tests `backend/app/market/cache.py`
- Every test directory (and `tests/` itself) has an `__init__.py`, making tests regular importable packages
- One shared root fixture file: `backend/tests/conftest.py`

**Naming:**
- Test file: `test_<module_name>.py` matching the source module 1:1, e.g. `test_cache.py` ↔ `cache.py`, `test_massive.py` ↔ `massive_client.py` (shortened, not strictly 1:1 in this one case)
- Two test files may target the same source module when testing different concerns: `test_simulator.py` (pure GBM math on `GBMSimulator`, no asyncio) vs `test_simulator_source.py` (async lifecycle of `SimulatorDataSource`)
- Test class: `Test<ClassUnderTest>` wrapping all cases for that class, with a one-line docstring: `"""Unit tests for the PriceCache."""`
- Test function: `test_<behavior_description>`, snake_case, descriptive of the scenario — `test_first_update_is_flat`, `test_malformed_snapshot_skipped`, `test_creates_simulator_when_api_key_whitespace`

**Structure:**
```
backend/tests/
├── __init__.py
├── conftest.py              # shared fixtures (currently: event_loop_policy)
└── market/
    ├── __init__.py
    ├── test_cache.py            # PriceCache unit tests
    ├── test_models.py           # PriceUpdate dataclass unit tests
    ├── test_factory.py          # create_market_data_source() env-var branching
    ├── test_simulator.py        # GBMSimulator math (sync)
    ├── test_simulator_source.py # SimulatorDataSource async lifecycle
    └── test_massive.py          # MassiveDataSource with mocked REST client
```

## Test Structure

**Suite Organization** (one class per subject, methods grouped by behavior):
```python
"""Tests for PriceCache."""

from app.market.cache import PriceCache


class TestPriceCache:
    """Unit tests for the PriceCache."""

    def test_update_and_get(self):
        """Test updating and getting a price."""
        cache = PriceCache()
        update = cache.update("AAPL", 190.50)
        assert update.ticker == "AAPL"
        assert update.price == 190.50
        assert cache.get("AAPL") == update
```
(`backend/tests/market/test_cache.py`)

**Async suite pattern** — mark the whole class, not individual methods:
```python
@pytest.mark.asyncio
class TestSimulatorDataSource:
    """Integration tests for the SimulatorDataSource."""

    async def test_start_populates_cache(self):
        cache = PriceCache()
        source = SimulatorDataSource(price_cache=cache, update_interval=0.1)
        await source.start(["AAPL", "GOOGL"])
        assert cache.get("AAPL") is not None
        await source.stop()
```
(`backend/tests/market/test_simulator_source.py`)

**Patterns:**
- No shared `setUp`/fixtures for simple unit tests — each test method constructs its own fresh instance inline (`cache = PriceCache()`) at the top; this favors readability/isolation over DRY
- Async tests that start a background task always call `await source.stop()` explicitly at the end (manual teardown, no fixture/context-manager wrapper) to avoid leaking asyncio tasks between tests
- Timing-dependent tests use short, deliberately-tuned intervals (`update_interval=0.05`) and `await asyncio.sleep(0.3)` to observe multiple update cycles without slowing the suite meaningfully — see `test_prices_update_over_time`, `test_custom_update_interval`
- Idempotency is explicitly tested for lifecycle methods: `test_stop_is_idempotent` calls `await source.stop()` twice and asserts no exception
- Input normalization is tested directly and separately from business logic: `test_add_ticker_uppercase_normalization`, `test_add_ticker_strips_whitespace`

## Mocking

**Framework:** `unittest.mock` (`MagicMock`, `patch`, `patch.object`, `patch.dict`) — no `pytest-mock`, `responses`, or `httpx` mocking libraries.

**Patterns:**

Mocking environment variables (factory branching logic):
```python
def test_creates_massive_when_api_key_set(self):
    cache = PriceCache()
    with patch.dict(os.environ, {"MASSIVE_API_KEY": "test-key"}, clear=True):
        source = create_market_data_source(cache)
    assert isinstance(source, MassiveDataSource)
```
(`backend/tests/market/test_factory.py`) — always uses `clear=True` to guarantee a clean environment regardless of the host machine's actual env vars.

Mocking an external SDK response with a small factory helper:
```python
def _make_snapshot(ticker: str, price: float, timestamp_ms: int) -> MagicMock:
    """Create a mock Massive snapshot object."""
    snap = MagicMock()
    snap.ticker = ticker
    snap.last_trade = MagicMock()
    snap.last_trade.price = price
    snap.last_trade.timestamp = timestamp_ms
    return snap
```
Then patch the internal fetch method rather than the SDK client itself:
```python
with patch.object(source, "_fetch_snapshots", return_value=mock_snapshots):
    await source._poll_once()
```
(`backend/tests/market/test_massive.py`) — the convention is to isolate the network boundary (`_fetch_snapshots`) as its own private method specifically so tests can patch just that seam instead of mocking the whole third-party client.

Patching a class constructor used inside a method under test:
```python
with patch("app.market.massive_client.RESTClient"):
    with patch.object(source, "_fetch_snapshots", return_value=[]):
        await source.start(["AAPL"])
```
— patch target is the fully-qualified path *where the name is looked up* (`app.market.massive_client.RESTClient`), not where `RESTClient` is defined.

**What to Mock:**
- External network/SDK boundaries only (`RESTClient`, `_fetch_snapshots` for the Massive/Polygon.io API)
- Environment variables that drive branching logic (`os.environ` via `patch.dict`)

**What NOT to Mock:**
- Internal collaborators are used for real, not mocked — `PriceCache`, `GBMSimulator`, `SimulatorDataSource` are always instantiated as real objects in tests, even in "integration"-style async tests. There is no mocking of internal application classes.
- `numpy` random generation is not mocked/seeded in simulator tests — tests assert statistical/structural properties (e.g., "version incremented", "price is a float within a plausible range") rather than exact values, since GBM output is inherently random.

## Fixtures and Factories

**Test Data:**
- No dedicated fixture/factory library or `factory_boy`-style test data builders exist yet
- Ad-hoc local helper functions are used where object construction is repetitive, scoped to the file that needs them (`_make_snapshot` in `test_massive.py`)
- Most tests build inputs inline with literal values (`PriceUpdate(ticker="AAPL", price=190.50, previous_price=190.00, timestamp=1234567890.0)`) rather than via a fixture — favors explicitness per test over shared fixture indirection

**Location:**
- Shared fixtures belong in `backend/tests/conftest.py` (root) or a subdirectory-level `conftest.py` (none currently exist below root). Currently only one fixture is defined: `event_loop_policy` (overrides pytest-asyncio's event loop policy for Windows compatibility).

## Coverage

**Requirements:** No enforced minimum/threshold configured (no `--cov-fail-under` in CI or pyproject). Coverage is measured but not gated.

**Config** (`backend/pyproject.toml`):
```toml
[tool.coverage.run]
source = ["app"]
omit = ["tests/*"]

[tool.coverage.report]
exclude_lines = [
    "pragma: no cover",
    "def __repr__",
    "raise AssertionError",
    "raise NotImplementedError",
    "if __name__ == .__main__.:",
    "if TYPE_CHECKING:",
]
```

**View Coverage:**
```bash
uv run --extra dev pytest --cov=app --cov-report=term-missing
```

**Current state** (measured at analysis time): 91% overall on `app/market/`. Notably low: `stream.py` at 33% — the SSE generator (`_generate_events`) and route handler are not exercised by any test, since testing a FastAPI `StreamingResponse`/SSE endpoint requires an async HTTP test client (e.g. `httpx.AsyncClient` against the FastAPI app) that isn't set up yet. `massive_client.py` and `simulator.py` are at 94-98%, missing only rare edge-case branches (single-ticker Cholesky skip, exception-logging line).

## Test Types

**Unit Tests:**
- Pure logic, no I/O, no asyncio: `test_cache.py`, `test_models.py`, most of `test_simulator.py` (GBM math on `GBMSimulator` directly, synchronous)
- Scope: one class/function's behavior in isolation, real collaborators, no mocks needed since there's no external dependency

**Integration Tests:**
- Async tests exercising the full async lifecycle of a component with real background tasks running: `test_simulator_source.py` (`SimulatorDataSource.start/stop` with a real `asyncio.create_task` loop), `test_massive.py`'s `test_start_immediate_poll`/`test_stop_cancels_task` (real task lifecycle, mocked network layer only)
- Labeled "Integration tests for ..." in the module docstring even though they live in the same `tests/market/` directory as unit tests — no separate `tests/unit/` vs `tests/integration/` split exists

**E2E Tests:**
- Not yet implemented. `planning/PLAN.md` §12 specifies Playwright E2E tests in `test/` with a `docker-compose.test.yml`, `LLM_MOCK=true` for deterministic runs, and scenarios covering fresh start, watchlist CRUD, buy/sell trades, portfolio visualization, AI chat, and SSE reconnection resilience. The `test/` directory currently exists but is empty — build this out once the API/frontend layers exist.

## Common Patterns

**Async Testing:**
```python
@pytest.mark.asyncio
class TestSimulatorDataSource:
    async def test_prices_update_over_time(self):
        cache = PriceCache()
        source = SimulatorDataSource(price_cache=cache, update_interval=0.05)
        await source.start(["AAPL"])

        initial_version = cache.version
        await asyncio.sleep(0.3)  # Several update cycles

        assert cache.version > initial_version
        await source.stop()
```
(`backend/tests/market/test_simulator_source.py`) — poll a version/state counter after a real sleep interval rather than mocking time.

**Error/Resilience Testing:**
```python
async def test_api_error_does_not_crash(self):
    cache = PriceCache()
    source = MassiveDataSource(api_key="test-key", price_cache=cache, poll_interval=60.0)
    source._tickers = ["AAPL"]
    source._client = MagicMock()

    with patch.object(source, "_fetch_snapshots", side_effect=Exception("network error")):
        await source._poll_once()  # Should not raise

    assert cache.get_price("AAPL") is None  # No update happened
```
(`backend/tests/market/test_massive.py`) — the convention for testing resilience is to force an exception via `side_effect` and assert the call completes without raising, then assert the observable side effect (or lack thereof) rather than asserting on logged output.

**Immutability/Type Testing:**
```python
def test_immutability(self):
    update = PriceUpdate(ticker="AAPL", price=190.50, previous_price=190.00, timestamp=1234567890.0)
    with pytest.raises(AttributeError):
        update.price = 200.00
```
(`backend/tests/market/test_models.py`) — `pytest.raises` used to assert frozen-dataclass immutability.

---

*Testing analysis: 2026-07-27*
