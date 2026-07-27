# Coding Conventions

**Analysis Date:** 2026-07-27

## Scope Note

Only the backend market-data subsystem (`backend/app/market/`) is implemented and committed as of this analysis. `backend/app/api/`, `backend/app/llm/`, `backend/app/services/`, `backend/app/db/`, top-level `db/`, and the entire `frontend/` directory are empty (per `planning/PLAN.md` and `CLAUDE.md`, "the market data component has been completed... The remainder of the platform is still to be developed"). The conventions below are extracted from the market-data code and its tests — treat them as the established baseline pattern to extend when building the remaining backend modules (`api`, `services`, `llm`) and the frontend.

## Naming Patterns

**Files:**
- Python modules: `snake_case.py` — `cache.py`, `factory.py`, `massive_client.py`, `seed_prices.py`, `simulator.py`, `stream.py` (`backend/app/market/`)
- Test files mirror source module names with `test_` prefix: `test_cache.py` tests `cache.py`, `test_factory.py` tests `factory.py` (`backend/tests/market/`)
- One additional test file per implementation for source-specific behavior beyond the interface, e.g. `test_simulator.py` (GBM math) vs `test_simulator_source.py` (async lifecycle) — both target `simulator.py`

**Functions:**
- `snake_case` throughout — `create_market_data_source`, `_generate_events`, `_rebuild_cholesky`
- Private/internal functions and methods prefixed with a single underscore — `_add_ticker_internal`, `_pairwise_correlation`, `_poll_once`, `_run_loop`, `_fetch_snapshots`
- Async functions use the same `snake_case` convention with no special suffix (no `_async` suffix); `async def` is the only marker

**Variables:**
- `snake_case` — `price_cache`, `update_interval`, `event_probability`
- Module-level constants are `UPPER_SNAKE_CASE` — `SEED_PRICES`, `TICKER_PARAMS`, `CORRELATION_GROUPS`, `TRADING_SECONDS_PER_YEAR`, `DEFAULT_DT` (`backend/app/market/simulator.py`, `backend/app/market/seed_prices.py`)
- Instance attributes storing internal/mutable state prefixed with underscore — `self._cache`, `self._prices`, `self._task`, `self._lock`

**Types/Classes:**
- `PascalCase` — `PriceUpdate`, `PriceCache`, `MarketDataSource`, `GBMSimulator`, `SimulatorDataSource`, `MassiveDataSource`
- Test classes named `Test<SubjectUnderTest>` — `TestPriceCache`, `TestPriceUpdate`, `TestFactory`, `TestSimulatorDataSource`, `TestMassiveDataSource` (`backend/tests/market/*.py`)
- Concrete implementations of an abstract base are named `<Source>DataSource` (`SimulatorDataSource`, `MassiveDataSource`) implementing `MarketDataSource`

## Code Style

**Formatting:**
- No dedicated formatter config found (no `.prettierrc`/`black` config); `ruff` is configured for linting only via `backend/pyproject.toml`
- Line length: 100 chars (`[tool.ruff] line-length = 100`), with `E501` (line too long) explicitly ignored — "handled by formatter" per comment, though no formatter is currently wired in
- 4-space indentation throughout

**Linting:**
- Tool: `ruff` (`backend/pyproject.toml`)
- Target: `py312`
- Selected rule sets: `E` (pycodestyle errors), `F` (pyflakes), `I` (isort/import sorting), `N` (pep8-naming), `W` (pycodestyle warnings)
- Run: `uv run --extra dev ruff check app/ tests/` (`backend/CLAUDE.md`)

**Type hints:**
- Full type annotations on all public functions/methods, including return types (`-> None`, `-> PriceUpdate | None`, `-> dict[str, float]`)
- `from __future__ import annotations` at the top of every module for forward-reference-friendly, lazy-evaluated annotations
- Modern union syntax (`str | None`) rather than `Optional[str]`
- `@dataclass(frozen=True, slots=True)` for immutable value objects (`backend/app/market/models.py`)

## Import Organization

**Order (isort-style, enforced by ruff `I` rule):**
1. `from __future__ import annotations` (always first, own line)
2. Standard library imports (`asyncio`, `logging`, `math`, `os`, `random`, `time`, `threading`)
3. Third-party imports (`numpy as np`, `fastapi`, `massive`)
4. Local/relative imports (`.cache`, `.interface`, `.models`, `.seed_prices`)

Example (`backend/app/market/simulator.py`):
```python
from __future__ import annotations

import asyncio
import logging
import math
import random

import numpy as np

from .cache import PriceCache
from .interface import MarketDataSource
from .seed_prices import (
    CORRELATION_GROUPS,
    CROSS_GROUP_CORR,
    DEFAULT_PARAMS,
    ...
)
```

**Path Aliases:**
- None — package is imported as `app.market.<module>` (installed via `hatchling`, `packages = ["app"]` in `pyproject.toml`). Tests import from `app.market.cache`, `app.market.factory`, etc.

**Package public API:**
- Each subpackage's `__init__.py` defines an explicit `__all__` and re-exports the public surface, with a module docstring listing "Public API" (`backend/app/market/__init__.py`). Internal modules (e.g., direct access to `GBMSimulator`) are not re-exported — only the classes/functions meant for external use.

## Error Handling

**Patterns:**
- Background async loops (`_run_loop` in `simulator.py`, `_poll_loop`/`_poll_once` in `massive_client.py`) wrap their work in broad `try/except Exception` blocks, log via `logger.exception(...)` or `logger.error(...)`, and continue the loop rather than crashing the task — resilience is prioritized over fail-fast for long-running background tasks.
- Narrow, specific exceptions are caught when parsing external data: `except (AttributeError, TypeError) as e` when reading fields off a Massive API snapshot (`backend/app/market/massive_client.py:110`), logged as a warning and the individual record is skipped rather than aborting the whole batch.
- `asyncio.CancelledError` is caught explicitly and swallowed when awaiting a cancelled task during shutdown (`stop()` methods in both `SimulatorDataSource` and `MassiveDataSource`).
- No custom exception hierarchy exists yet in the codebase — all error handling uses built-in exception types.
- Defensive `is None` / falsy guards are preferred over exceptions for expected "not found" conditions — e.g., `PriceCache.get()` returns `None` rather than raising, and callers check before use (`price = self._sim.get_price(ticker); if price is not None: ...`).

## Logging

**Framework:** Standard library `logging`, one `logger = logging.getLogger(__name__)` per module (top of file, after imports).

**Patterns:**
- `logger.info(...)` for lifecycle events (source started/stopped, ticker added/removed, SSE client connect/disconnect) — uses %-style lazy formatting, not f-strings: `logger.info("Simulator started with %d tickers", len(tickers))`
- `logger.debug(...)` for high-frequency/low-value diagnostic detail (random simulated events, per-poll success counts)
- `logger.warning(...)` for recoverable per-item failures (malformed snapshot skipped)
- `logger.exception(...)` inside `except` blocks when the full traceback is useful (unexpected simulator step failure); `logger.error(...)` when the exception is expected/anticipated (Massive API/network failures) and a traceback isn't necessary
- No print statements in library code (`market_data_demo.py` at `backend/` root is a standalone Rich-based terminal demo script and uses `rich` output there, not `logging` — it is explicitly a demo/dev tool, not part of `app/`)

## Comments

**When to Comment:**
- Every public class and method has a docstring — including one-line docstrings for simple accessors
- Non-obvious math/algorithms get inline comments explaining formulas and constants, e.g. the GBM formula and the trading-year-to-seconds conversion in `simulator.py:32-48`, or the "why" behind rate-limit intervals in `massive_client.py:23-26`
- Comments explain *why*, not *what*, when the code isn't self-evident — e.g. `# The Massive RESTClient is synchronous — run in a thread to avoid blocking the event loop.` (`backend/app/market/massive_client.py:95-96`)
- Section-dividing comments used to group related methods within a class: `# --- Public API ---` / `# --- Internals ---` (`backend/app/market/simulator.py:72,144`), `# --- Internal ---` (`backend/app/market/massive_client.py:81`)

**Docstrings:**
- Triple-quoted `"""..."""` docstrings on modules, classes, and all public methods
- Module docstrings are a single line describing the file's purpose: `"""Thread-safe in-memory price cache."""`
- Class docstrings often include a short "lifecycle" or usage example in a fenced/indented code block (`backend/app/market/interface.py:15-23`)
- Method docstrings: one-line summary, followed by an optional blank-line-separated paragraph of detail/caveats (e.g. `PriceCache.update` explains first-update behavior)
- No formal JSDoc/Sphinx-style `:param:`/`:returns:` tags used — plain prose docstrings only

## Function Design

**Size:** Small and single-purpose. The largest function (`GBMSimulator.step`, the documented "hot path") is ~45 lines; most methods are 5-15 lines.

**Parameters:**
- Constructors take explicit, named parameters with sensible defaults rather than config objects — e.g. `SimulatorDataSource(price_cache, update_interval=0.5, event_probability=0.001)`
- Optional parameters use `| None` unions with `None` defaults, resolved inside the function body (`timestamp: float | None = None`, then `ts = timestamp or time.time()`)

**Return Values:**
- Prefer returning `None` / empty collections over raising for "nothing found" cases (`PriceCache.get_price` returns `float | None`; `get_all()` returns `dict[str, PriceUpdate]`, empty when cache is empty)
- Methods that mutate and produce a result return the result (`PriceCache.update(...)` returns the created `PriceUpdate`) so callers don't need a follow-up lookup

## Module Design

**Exports:**
- Explicit `__all__` list per package `__init__.py`, matching exactly what's documented in the module docstring's "Public API" section (`backend/app/market/__init__.py`)

**Factory pattern:**
- External integrations are chosen via a factory function reading environment variables at call time, not at import time — `create_market_data_source(price_cache)` in `backend/app/market/factory.py` inspects `os.environ.get("MASSIVE_API_KEY", ...)` inside the function body, keeping the decision testable via `unittest.mock.patch.dict(os.environ, ...)`

**Dependency injection over globals:**
- Shared mutable state (`PriceCache`) is constructed once and passed explicitly into constructors/factories (`create_stream_router(price_cache)`, `SimulatorDataSource(price_cache=cache)`) rather than accessed as a module-level singleton — enables isolated, parallel test instances

**Abstract base classes:**
- `abc.ABC` + `@abstractmethod` used to define the `MarketDataSource` contract (`backend/app/market/interface.py`); concrete sources (`SimulatorDataSource`, `MassiveDataSource`) implement every abstract method, keeping downstream code (SSE streaming, factory) agnostic to which source is active

---

*Convention analysis: 2026-07-27*
