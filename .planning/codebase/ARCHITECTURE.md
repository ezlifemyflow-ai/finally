<!-- refreshed: 2026-07-27 -->
# Architecture

**Analysis Date:** 2026-07-27

## Implementation Status

This codebase is a **partial implementation** of the FinAlly plan (`planning/PLAN.md`). Only the **market data subsystem** is built. Everything else described below for the backend (API routes, database layer, portfolio service, watchlist service, LLM integration) and the entire frontend are **not yet implemented** — their directories exist as empty scaffolding (`backend/app/api/`, `backend/app/llm/`, `backend/app/services/`, `backend/db/`, `frontend/`) or don't exist at all.

Evidence of prior, since-reverted work: `backend/tests/api/`, `backend/tests/db/`, `backend/tests/llm/`, and `backend/tests/services/` contain only stale `__pycache__/*.pyc` files (e.g. `test_chat.cpython-314-pytest-9.0.2.pyc`, `test_crud.cpython-314-pytest-9.0.2.pyc`) with no corresponding `.py` source — these modules were written and tested at some point but the source is currently absent from the working tree. Do not treat these `.pyc` names as a reliable spec; treat `planning/PLAN.md` as the spec.

A runtime SQLite file already exists at `db/finally.db` (81KB) even though no schema/init code is present in the repo — likely left over from a prior run of the (currently missing) db-init code.

This document describes:
1. The **actual, working architecture of the market data subsystem** (fully implemented, tested, in production-quality shape).
2. The **planned architecture** for the rest of the system, as specified in `planning/PLAN.md`, so future work has a target shape to build toward.

## System Overview (Target — per PLAN.md)

```text
┌─────────────────────────────────────────────────────────────┐
│              Docker Container (port 8000)                    │
├─────────────────────────────────────────────────────────────┤
│  FastAPI app (NOT YET CREATED — no main.py / app factory)    │
│  ├── /api/*          REST endpoints        (NOT IMPLEMENTED) │
│  │     `backend/app/api/`  (empty)                            │
│  ├── /api/stream/prices   SSE streaming     (IMPLEMENTED)    │
│  │     `backend/app/market/stream.py`                        │
│  └── /*              Static file serving    (NOT IMPLEMENTED)│
│                       (Next.js export; `frontend/` empty)     │
├─────────────────────────────────────────────────────────────┤
│  Market Data Subsystem (IMPLEMENTED, in-process background)  │
│     `backend/app/market/`                                    │
│  ┌───────────────┐   ┌──────────────────┐                    │
│  │ SimulatorData  │   │ MassiveData      │  implement         │
│  │ Source (GBM)   │   │ Source (REST)    │  MarketDataSource  │
│  │ `simulator.py` │   │ `massive_client  │  `interface.py`    │
│  │                │   │  .py`            │                    │
│  └───────┬────────┘   └────────┬─────────┘                    │
│          └──────────┬──────────┘                              │
│                      ▼                                        │
│            ┌───────────────────┐                              │
│            │   PriceCache       │  thread-safe in-memory       │
│            │   `cache.py`       │  latest price per ticker     │
│            └─────────┬──────────┘                              │
│                      ▼                                        │
│            ┌───────────────────┐                              │
│            │  SSE stream router │  `stream.py`                 │
│            │  GET /api/stream/  │  polls cache.version, pushes  │
│            │  prices            │  events every ~500ms          │
│            └───────────────────┘                              │
├─────────────────────────────────────────────────────────────┤
│  SQLite database (NOT YET WIRED — `db/` empty, no schema code)│
│  Planned: users_profile, watchlist, positions, trades,        │
│  portfolio_snapshots, chat_messages                            │
└─────────────────────────────────────────────────────────────┘
```

## Component Responsibilities

| Component | Responsibility | File | Status |
|-----------|----------------|------|--------|
| `MarketDataSource` (ABC) | Contract all price sources implement: `start`, `stop`, `add_ticker`, `remove_ticker`, `get_tickers` | `backend/app/market/interface.py` | Implemented |
| `SimulatorDataSource` | GBM-based synthetic price generator, correlated across sector groups | `backend/app/market/simulator.py` | Implemented |
| `GBMSimulator` | Pure math/state class doing the actual Cholesky-correlated GBM stepping | `backend/app/market/simulator.py` | Implemented |
| `MassiveDataSource` | REST polling client wrapping the Massive (Polygon.io) SDK | `backend/app/market/massive_client.py` | Implemented |
| `create_market_data_source` | Factory selecting Simulator vs Massive based on `MASSIVE_API_KEY` env var | `backend/app/market/factory.py` | Implemented |
| `PriceCache` | Thread-safe in-memory store of latest `PriceUpdate` per ticker, with a monotonic `version` counter | `backend/app/market/cache.py` | Implemented |
| `PriceUpdate` | Immutable dataclass (frozen, slots) representing one ticker's price snapshot with derived `change`/`change_percent`/`direction` | `backend/app/market/models.py` | Implemented |
| `create_stream_router` | FastAPI `APIRouter` factory exposing `GET /api/stream/prices` as SSE | `backend/app/market/stream.py` | Implemented |
| `seed_prices` | Static seed prices, per-ticker GBM params (`sigma`, `mu`), and sector correlation groups | `backend/app/market/seed_prices.py` | Implemented (data only) |
| FastAPI app entry point | Wires market data source + PriceCache + stream router + REST routes + static file serving into one app | Not present (no `main.py` / `app.py`) | **Missing** |
| REST API routes (portfolio, watchlist, chat, health) | Business endpoints from PLAN.md §8 | `backend/app/api/` (empty dir) | **Missing** |
| Database layer | SQLite schema, lazy init, seed data, CRUD | `backend/db/` (empty dir) | **Missing** |
| Portfolio/Watchlist services | Trade execution, P&L calc, watchlist CRUD business logic | `backend/app/services/` (empty dir) | **Missing** |
| LLM integration | LiteLLM→OpenRouter chat, structured-output trade execution | `backend/app/llm/` (empty dir) | **Missing** |
| Frontend | Next.js static-export SPA (watchlist, charts, chat, trade bar) | `frontend/` (does not exist) | **Missing** |
| Docker packaging | Multi-stage Dockerfile, start/stop scripts | Not present at repo root | **Missing** |

## Pattern Overview

**Overall (implemented portion):** Strategy pattern + shared-state pub/sub. `MarketDataSource` is an abstract strategy interface with two interchangeable implementations (`SimulatorDataSource`, `MassiveDataSource`) selected at runtime by a factory function reading an environment variable. Both implementations write into a single shared, thread-safe `PriceCache`, decoupling data production from data consumption. Consumers (currently only the SSE router) never talk to the data source directly — they poll the cache.

**Overall (planned, full system):** Layered monolith inside a single FastAPI process — API layer (routes) → service layer (portfolio/watchlist/LLM business logic) → data layer (SQLite + in-memory PriceCache) — with a background asyncio task feeding the price cache continuously, and a static Next.js export served from the same origin/port to avoid CORS.

**Key Characteristics:**
- Dependency injection via factory functions/closures rather than a DI framework (`create_market_data_source(cache)`, `create_stream_router(cache)` both close over the cache instance and return ready-to-use objects/routers — no global singletons in the market module).
- Single-writer-per-resource concurrency model: exactly one background asyncio task (simulator loop or Massive poller) writes to `PriceCache` at a time; readers use a `threading.Lock` for safe concurrent reads from the (potentially separate-thread) SSE generators.
- Change detection via monotonic version counter (`PriceCache.version`) rather than diffing, so the SSE loop can cheaply skip redundant pushes.
- Environment-variable-driven strategy selection (`MASSIVE_API_KEY` present ⇒ real data; absent ⇒ simulator) — same pattern PLAN.md specifies for `LLM_MOCK`.

## Layers

**Market Data Layer (implemented):**
- Purpose: Produce and cache live/simulated ticker prices.
- Location: `backend/app/market/`
- Contains: Abstract interface, two concrete data sources, in-memory cache, dataclasses, SSE router factory, static seed data.
- Depends on: `numpy` (Cholesky/GBM math), `massive` SDK (Polygon.io REST client), `fastapi` (StreamingResponse).
- Used by: Nothing yet within this repo besides its own tests and the standalone `backend/market_data_demo.py` terminal demo — no FastAPI app currently mounts `create_stream_router`.

**API Layer (planned, not present):**
- Purpose: REST endpoints per PLAN.md §8 (`/api/portfolio`, `/api/watchlist`, `/api/chat`, `/api/health`).
- Location: `backend/app/api/` (currently empty except `__pycache__`).

**Service Layer (planned, not present):**
- Purpose: Trade execution/validation, P&L math, watchlist mutation, portfolio valuation.
- Location: `backend/app/services/` (currently empty except `__pycache__`; stale test bytecode references `test_portfolio_service` and `test_watchlist_service`, implying this was the intended module split).

**LLM Layer (planned, not present):**
- Purpose: Build prompt from portfolio context + chat history, call LiteLLM→OpenRouter (Cerebras), parse structured output, auto-execute trades/watchlist changes.
- Location: `backend/app/llm/` (currently empty except `__pycache__`; stale test bytecode references `test_client` and `test_mock`, implying an LLM client module plus a mock-mode module were planned).

**Database Layer (planned, not present):**
- Purpose: SQLite schema definitions, lazy init-on-first-request, seed data, CRUD.
- Location: `backend/db/` (currently empty except `__pycache__`; stale test bytecode references `test_connection` and `test_crud`).

**Frontend Layer (planned, not present):**
- Purpose: Next.js static-export SPA — watchlist grid, sparklines, main chart, heatmap, P&L chart, positions table, trade bar, AI chat panel.
- Location: `frontend/` directory exists but is completely empty (no `package.json`, no source).

## Data Flow

### Live Price Streaming (implemented, end-to-end within the market module)

1. App startup would call `create_market_data_source(price_cache)` (`backend/app/market/factory.py:16`) to get either a `SimulatorDataSource` or `MassiveDataSource`.
2. Caller invokes `await source.start(tickers)` — for the simulator this seeds `GBMSimulator` state and spawns an `asyncio` background task (`backend/app/market/simulator.py:219-230`); for Massive it does an immediate REST poll then spawns a polling task (`backend/app/market/massive_client.py:41-53`).
3. Background task loop steps prices (`GBMSimulator.step()`, `backend/app/market/simulator.py:74-118`, using Cholesky-correlated GBM) or polls Massive's snapshot endpoint (`backend/app/market/massive_client.py:89-121`), then calls `PriceCache.update(ticker, price)` (`backend/app/market/cache.py:23-42`) for each ticker — this recomputes `previous_price`/`direction` and bumps `PriceCache._version`.
4. `create_stream_router(price_cache)` (`backend/app/market/stream.py:20-48`) exposes `GET /api/stream/prices`; `_generate_events` (`backend/app/market/stream.py:51-88`) polls `price_cache.version` every 0.5s, and whenever it changes, serializes `PriceCache.get_all()` into one SSE `data:` frame containing all tickers' `PriceUpdate.to_dict()` output.
5. Stream loop detects client disconnect via `request.is_disconnected()` and exits cleanly; a `retry: 1000` directive is sent first so `EventSource` auto-reconnects.

**Not yet connected:** No FastAPI app instantiates `FastAPI()`, mounts this router, or calls `source.start()` — this wiring is the first missing piece for a running server.

### Planned Trade Execution Flow (per PLAN.md, not implemented)

1. Client `POST /api/portfolio/trade` with `{ticker, quantity, side}`.
2. Service layer validates against `PriceCache` (current price) and `positions`/`users_profile` tables (sufficient cash/shares).
3. On success: writes `trades` row, updates/creates `positions` row, updates `users_profile.cash_balance`, writes a `portfolio_snapshots` row.
4. Same validation/execution path is meant to be reused by the LLM chat flow's auto-executed trades (PLAN.md §9), so a single `execute_trade`-style service function is the intended shared entry point — not yet written.

**State Management:**
- Market data: single shared mutable `PriceCache` instance, no persistence — recreated fresh on every process start.
- Planned portfolio/watchlist/chat state: persisted in SQLite (`db/finally.db`), lazily initialized on first request per PLAN.md §7.

## Key Abstractions

**`MarketDataSource` (ABC):**
- Purpose: Uniform lifecycle (`start`/`stop`/`add_ticker`/`remove_ticker`/`get_tickers`) so callers (SSE stream, future watchlist service) never care whether prices come from simulation or a real feed.
- Examples: `backend/app/market/simulator.py:200` (`SimulatorDataSource`), `backend/app/market/massive_client.py:17` (`MassiveDataSource`).
- Pattern: Strategy pattern, selected via `backend/app/market/factory.py`.

**`PriceCache`:**
- Purpose: Single source of truth for "latest known price" shared between one writer (data source) and many readers (SSE connections, eventually trade execution/valuation).
- Location: `backend/app/market/cache.py`.
- Pattern: Thread-safe mutable singleton-per-app (constructed once, injected everywhere via closures) with `threading.Lock` guarding a plain dict, plus a monotonic version counter for cheap change detection.

**`PriceUpdate` (frozen dataclass):**
- Purpose: Immutable value object for one price observation; computed properties (`change`, `change_percent`, `direction`) keep derived math out of callers.
- Location: `backend/app/market/models.py`.

## Entry Points

**Market data terminal demo:**
- Location: `backend/market_data_demo.py`
- Triggers: `uv run market_data_demo.py` (manual, documented in `backend/CLAUDE.md`)
- Responsibilities: Standalone Rich-based terminal dashboard exercising `SimulatorDataSource` + `PriceCache` directly, without any FastAPI/HTTP layer. Useful reference for how the market module is consumed, but not the production entry point.

**Production FastAPI app:**
- Location: Not present. PLAN.md implies a `backend/app/main.py` (or similar) that constructs `FastAPI()`, creates the shared `PriceCache`, calls `create_market_data_source`, mounts `create_stream_router` plus REST routers, serves `frontend`'s static export, and starts the DB lazy-init + snapshot background tasks.
- This is the highest-priority missing piece to make the app runnable end-to-end.

## Architectural Constraints

- **Threading:** Market data module mixes `asyncio` (background tasks for simulator loop / Massive poll loop, SSE generator) with a `threading.Lock` inside `PriceCache` — this is intentional because `MassiveDataSource._poll_once` offloads the synchronous Massive SDK call via `asyncio.to_thread` (`backend/app/market/massive_client.py:97`), so cache writes can originate from a worker thread, not just the event loop.
- **Global state:** None in the market module — `PriceCache` and data sources are constructed explicitly and passed in (no module-level singletons). Future API/service code should preserve this pattern (construct once in the app factory, inject via FastAPI dependency or closure) rather than introducing module-level globals.
- **Single active data source:** Only one `MarketDataSource` implementation is meant to run at a time per process (chosen once at startup by the factory); there's no code path for hot-swapping sources without an app restart.
- **Fixed cadence coupling:** The SSE generator's poll interval (0.5s, `backend/app/market/stream.py:54`) and the simulator's update interval (0.5s default, `backend/app/market/simulator.py:210`) are independently configurable defaults that happen to match PLAN.md's "~500ms" requirement — changing one without the other is safe (decoupled via the cache/version mechanism) but should stay roughly aligned for a smooth UX.

## Anti-Patterns

### Building API/service code directly against `PriceCache` internals

**What happens:** None yet observed — but PLAN.md's API surface (`/api/portfolio`, `/api/portfolio/trade`) will need to read prices for valuation.
**Why it's wrong:** Reaching into `PriceCache._prices` or bypassing the public `get`/`get_all`/`get_price` methods would break the thread-safety guarantee provided by the internal lock.
**Do this instead:** Always use `PriceCache.get(ticker)` / `get_all()` / `get_price(ticker)` (`backend/app/market/cache.py:44-57`) — never touch `_prices` or `_lock` directly, even from same-module code.

### Reintroducing orphaned/stale test modules without their source

**What happens:** `backend/tests/api/`, `backend/tests/db/`, `backend/tests/llm/`, `backend/tests/services/` contain compiled `.pyc` files (e.g. `test_routes`, `test_crud`, `test_client`) with no matching `.py` source in the working tree.
**Why it's wrong:** These bytecode artifacts can mislead future exploration (e.g. `find` for `*.py` won't show them, but a naive `__pycache__` glance suggests tested code exists that doesn't). They are stale build artifacts, not currently part of the codebase.
**Do this instead:** Treat `planning/PLAN.md` as the spec for what these modules should contain when (re)implemented; delete or `.gitignore` stale `__pycache__` directories rather than relying on their presence as a signal.

## Error Handling

**Strategy (market module):** Fail-soft, log-and-continue for background tasks; loops catch broad `Exception` around each step/poll and log via `logging.exception`/`logging.error` rather than crashing the background task (`backend/app/market/simulator.py:263-269`, `backend/app/market/massive_client.py:118-121`). `asyncio.CancelledError` is allowed to propagate/is caught explicitly during `stop()` to allow clean shutdown (`backend/app/market/simulator.py:232-239`, `backend/app/market/stream.py:86-87`).

**Patterns:**
- Background loops never raise out of their `while True` body on a single bad iteration — they log and retry on the next tick/interval.
- Malformed individual Massive snapshot entries are skipped per-item (`AttributeError`/`TypeError` caught) rather than failing the whole poll (`backend/app/market/massive_client.py:110-115`).
- SSE endpoint relies on `request.is_disconnected()` polling rather than exception-driven disconnect handling.

## Cross-Cutting Concerns

**Logging:** Standard library `logging`, module-level `logger = logging.getLogger(__name__)` in every market module file; no centralized logging config observed yet (would need to be set up in the future app entry point).

**Validation:** Not yet applicable — no request/response validation exists outside the market module (which has none, since it has no user-facing input besides ticker strings passed programmatically).

**Authentication:** None — per PLAN.md, this is an intentionally single-user, no-auth system (`user_id` hardcoded to `"default"` throughout the planned schema).

---

*Architecture analysis: 2026-07-27*
