<!-- refreshed: 2026-07-27 -->
# Architecture

**Analysis Date:** 2026-07-27

## System Overview

```text
┌───────────────────────────────────────────────────────────────────────┐
│  Docker container, single port 8000                                    │
│                                                                          │
│  ┌─────────────────────────────────────────────────────────────────┐  │
│  │  Next.js static export (build-time only)                        │  │
│  │  `frontend/src/app/page.tsx` -> browser bundle -> `frontend/out` │  │
│  └─────────────────────────────────────────────────────────────────┘  │
│                              served as static files at "/"             │
│  ┌─────────────────────────────────────────────────────────────────┐  │
│  │  FastAPI app  `backend/app/main.py` (create_app())               │  │
│  ├───────────────┬───────────────┬───────────────┬─────────────────┤  │
│  │ /api/portfolio│ /api/watchlist│  /api/chat     │ /api/stream/    │  │
│  │ `app/api/     │ `app/api/     │  `app/api/     │  prices (SSE)   │  │
│  │  portfolio.py`│  watchlist.py`│   chat.py`     │ `app/market/    │  │
│  │               │               │                │  stream.py`     │  │
│  └───────┬───────┴───────┬───────┴───────┬────────┴────────┬────────┘  │
│          │               │               │                 │           │
│          ▼               ▼               ▼                 │           │
│  ┌─────────────────────────────────────────────────┐       │           │
│  │  Service layer (business logic, no FastAPI dep)  │       │           │
│  │  `app/services/portfolio.py`  `app/services/     │       │           │
│  │   watchlist.py`                                  │       │           │
│  └───────┬───────────────────────────────┬──────────┘       │           │
│          │                               │                  │           │
│          ▼                               ▼                  ▼           │
│  ┌───────────────────────┐   ┌────────────────────────────────────┐   │
│  │  SQLite (db/finally.db)│   │  In-memory PriceCache              │   │
│  │  `backend/db/*`         │   │  `app/market/cache.py`, written by │   │
│  │  connection-per-request │   │  a background MarketDataSource     │   │
│  └───────────────────────┘   │  (Simulator or Massive poller)     │   │
│                                └────────────────────────────────────┘   │
│                                          ▲                              │
│  ┌───────────────────────────────────────┴──────────────────────────┐ │
│  │  LLM subsystem `app/llm/*` -- LiteLLM -> OpenRouter -> Cerebras   │ │
│  │  (or `app/llm/mock.py` when LLM_MOCK=true), called from           │ │
│  │  `app/api/chat.py`, which reuses the same service layer to        │ │
│  │  auto-execute trades/watchlist changes the model returns.         │ │
│  └────────────────────────────────────────────────────────────────┘ │
└───────────────────────────────────────────────────────────────────────┘
```

## Component Responsibilities

| Component | Responsibility | File |
|-----------|----------------|------|
| FastAPI app factory | Wires DB init, market source lifecycle, background snapshot loop, router registration, static mount | `backend/app/main.py` |
| Portfolio routes | HTTP contract for GET portfolio, POST trade, GET history | `backend/app/api/portfolio.py` |
| Watchlist routes | HTTP contract for GET/POST/DELETE watchlist tickers | `backend/app/api/watchlist.py` |
| Chat route | Orchestrates one `/api/chat` turn: persist, call LLM, auto-execute actions, persist, respond | `backend/app/api/chat.py` |
| SSE stream route | Long-lived `/api/stream/prices` connection, pushes cache snapshots on change | `backend/app/market/stream.py` |
| Portfolio service | Trade validation/execution (atomic), portfolio valuation with live P&L | `backend/app/services/portfolio.py` |
| Watchlist service | Add/remove ticker across DB + live `MarketDataSource` together | `backend/app/services/watchlist.py` |
| Market data abstraction | `MarketDataSource` ABC + `PriceUpdate`/`PriceCache` models | `backend/app/market/interface.py`, `models.py`, `cache.py` |
| Simulator | GBM-based price generator, default data source | `backend/app/market/simulator.py` |
| Massive client | Real market data via Massive/Polygon REST polling | `backend/app/market/massive_client.py` |
| Market source factory | Chooses Simulator vs Massive based on `MASSIVE_API_KEY` | `backend/app/market/factory.py` |
| DB connection helpers | Request-scoped connection open/close, distinct from the lazy-init/seed path | `backend/app/db_utils.py`, `backend/app/deps.py` |
| DB persistence layer | Schema, lazy init/seed, CRUD helpers (no business logic) | `backend/db/connection.py`, `backend/db/schema.sql`, `backend/db/seed.py`, `backend/db/crud.py` |
| LLM client (real) | LiteLLM -> OpenRouter -> Cerebras call with structured output | `backend/app/llm/client.py` |
| LLM mock | Deterministic `LLM_MOCK=true` responder for tests/dev | `backend/app/llm/mock.py` |
| LLM prompts | System prompt + context/history assembly | `backend/app/llm/prompts.py` |
| LLM schemas | Structured-output contract the model must produce | `backend/app/llm/schemas.py` |
| HTTP request/response schemas | Pydantic models, ticker normalization | `backend/app/schemas.py` |
| Next.js page | Single-page workstation layout, composes all panels | `frontend/src/app/page.tsx` |
| Price stream context | Owns the `EventSource` connection, price map, connection status, client-accumulated chart history | `frontend/src/context/PriceStreamContext.tsx` |
| Feature hooks | Portfolio/watchlist/history polling + mutation hooks | `frontend/src/hooks/usePortfolio.ts`, `useWatchlist.ts`, `usePortfolioHistory.ts` |
| Feature components | Watchlist, chart, trade bar, portfolio views, chat panel | `frontend/src/components/**` |
| API client (missing) | Thin `fetch` wrapper expected at `frontend/src/lib/api.ts` — see Architectural Constraints | not present on disk |

## Pattern Overview

**Overall:** Layered monolith, single FastAPI process serving both a REST/SSE API and a pre-built static SPA, backed by SQLite. Backend internally follows a thin-route / fat-service split; frontend follows a hooks-fetch-data / dumb-components split with one shared streaming context.

**Key Characteristics:**
- Two independently developed halves (Next.js frontend, FastAPI backend + market-data engine) merged into one deployable unit at build time, not at runtime — the frontend build output (`frontend/out`) is what the backend actually serves; there is no server-side rendering or API proxy in production.
- Market data flows one-way, push-based: a single background asyncio task (`MarketDataSource`) is the only writer to `PriceCache`; every reader (SSE stream, trade execution, portfolio valuation, watchlist enrichment) only reads from it. No component polls the market data source directly.
- Trades and watchlist changes have exactly one code path each (`app/services/portfolio.execute_trade`, `app/services/watchlist.add_ticker_to_watchlist`/`remove_ticker_from_watchlist`), reused identically by the manual REST routes and by the LLM chat route — the LLM never bypasses validation.
- Single-user, single-tenant: every DB row carries `user_id` defaulting to `"default"`, and there is no auth layer; multi-user support would require passing a real `user_id` through instead of adding new tables.

## Layers

**Route layer (`backend/app/api/*.py`):**
- Purpose: HTTP contract only — parse/validate request via Pydantic (`app/schemas.py`), open a request-scoped DB connection, call into services, shape the response, translate domain errors (`TradeError`) to HTTP status codes.
- Location: `backend/app/api/`
- Contains: FastAPI `APIRouter`s (`portfolio.py`, `watchlist.py`, `chat.py`, `health.py`)
- Depends on: `app/deps.py` (connection context manager), `app/services/*`, `app/schemas.py`, `app/llm/*` (chat only)
- Used by: `app/main.py` (registers routers)

**Service layer (`backend/app/services/*.py`):**
- Purpose: business logic — trade validation/execution, portfolio valuation with live P&L, watchlist add/remove that must touch both DB and the live market source together.
- Location: `backend/app/services/`
- Contains: plain functions taking a `sqlite3.Connection` + `PriceCache` (no FastAPI import), so they're directly callable from the chat route without going through HTTP.
- Depends on: `db` package (CRUD helpers), `app/market` (`PriceCache`, `MarketDataSource`)
- Used by: `app/api/portfolio.py`, `app/api/watchlist.py`, `app/api/chat.py`

**Market data layer (`backend/app/market/*.py`):**
- Purpose: produce and cache live prices, independent of any specific source; expose them over SSE.
- Location: `backend/app/market/`
- Contains: `interface.py` (ABC), `models.py` (`PriceUpdate`), `cache.py` (`PriceCache`, thread-safe), `simulator.py` (GBM), `massive_client.py` (REST polling), `factory.py` (env-based selection), `stream.py` (SSE router), `seed_prices.py` (default tickers/params)
- Depends on: nothing else in the app (self-contained, reusable subsystem — also used standalone by `backend/market_data_demo.py`)
- Used by: `app/main.py` (lifecycle), `app/services/*`, `app/api/chat.py` (context for the LLM)

**Persistence layer (`backend/db/*.py`):**
- Purpose: SQLite schema, lazy initialization + seeding, and thin CRUD helpers with zero business logic.
- Location: `backend/db/`
- Contains: `connection.py` (`get_connection`, `init_db`, `DEFAULT_DB_PATH`), `schema.sql` (6 tables, all idempotent `CREATE TABLE IF NOT EXISTS`), `seed.py` (default profile + 10-ticker watchlist), `crud.py` (per-table read/write functions)
- Depends on: nothing above it
- Used by: `app/services/*` (via re-exports in `db/__init__.py`), `app/main.py` (startup init + snapshot loop), `app/db_utils.py`

**LLM layer (`backend/app/llm/*.py`):**
- Purpose: turn a user chat message + portfolio/watchlist context into a structured `{message, trades, watchlist_changes}` reply, either via a real Cerebras/OpenRouter call or a deterministic mock.
- Location: `backend/app/llm/`
- Contains: `client.py` (real call via LiteLLM structured output), `mock.py` (rule-based mock responder), `prompts.py` (system prompt + message assembly), `schemas.py` (`ChatLLMResponse` the model must produce)
- Depends on: `litellm` (external), portfolio/watchlist context dicts passed in by the caller (no direct DB/cache access)
- Used by: `app/api/chat.py` only

**Frontend app layer (`frontend/src/app/*`):**
- Purpose: Next.js App Router entry (`layout.tsx`, `page.tsx`), global styles.
- Location: `frontend/src/app/`
- Contains: `page.tsx` (the entire single-page workstation composition, client component), `layout.tsx`, `globals.css`
- Depends on: `frontend/src/context`, `frontend/src/hooks`, `frontend/src/components`

**Frontend state/context layer:**
- Purpose: own the one long-lived side effect (SSE connection) and expose it via React context; feature hooks own REST data fetching/mutation per domain.
- Location: `frontend/src/context/PriceStreamContext.tsx`, `frontend/src/hooks/*.ts`
- Contains: `PriceStreamProvider`/`usePriceStream` (SSE, connection status, in-memory chart history buffer), `usePortfolio` (poll + trade), `useWatchlist` (poll + add/remove), `usePortfolioHistory` (snapshots for P&L chart), `usePriceFlash` (per-ticker flash animation state)
- Depends on: `frontend/src/types/api.ts` (shared TS types mirroring the backend contract), an API client expected at `frontend/src/lib/api.ts` (see Architectural Constraints)
- Used by: `frontend/src/components/**`

**Frontend components layer:**
- Purpose: presentation, one directory per feature area.
- Location: `frontend/src/components/`
- Contains: `watchlist/` (panel, row, sparkline), `chart/` (main chart), `portfolio/` (positions table, heatmap, P&L chart), `trade/` (trade bar), `chat/` (chat panel, message bubble), plus top-level `Header.tsx`, `ConnectionDot.tsx`, `TickerTape.tsx`
- Depends on: hooks/context above, `frontend/src/types/api.ts`, `frontend/src/lib/format.ts` and `frontend/src/lib/colors.ts` (formatting/color helpers — see Architectural Constraints)

## Data Flow

### Live price stream (server push)

1. On app startup, `create_app()`'s lifespan starts exactly one `MarketDataSource` (`SimulatorDataSource` or `MassiveDataSource`, chosen by `create_market_data_source()`) seeded with the current watchlist tickers (`backend/app/main.py:83-95`).
2. The source's background task writes into the shared `PriceCache`, bumping its `version` counter on every update (`backend/app/market/cache.py`).
3. `GET /api/stream/prices` polls `price_cache.version` every 0.5s; on change, it serializes `get_all()` and yields one SSE `data:` event containing every tracked ticker (`backend/app/market/stream.py`).
4. The browser's `EventSource` (opened once, in `PriceStreamProvider`'s effect) parses each event into `prices` state and appends a point per ticker to an in-memory history buffer capped at 480 points (~4 min at 500ms cadence) (`frontend/src/context/PriceStreamContext.tsx:43-84`).
5. Components read `prices`/`getHistory()`/`status` via `usePriceStream()` — watchlist rows flash on change (`usePriceFlash`), sparklines and the main chart render directly from the client-side buffer; there is no historical-prices REST endpoint by design.

### Manual trade (buy/sell)

1. `TradeBar` (frontend) collects ticker/quantity/side and calls `usePortfolio().executeTrade`, which POSTs to `/api/portfolio/trade`.
2. `app/api/portfolio.py:trade` opens a request-scoped connection and calls `app/services/portfolio.execute_trade()`.
3. `execute_trade` reads the current price from `PriceCache`, validates cash/shares, computes weighted-average cost, then atomically (`with conn:`) upserts the position, updates cash balance, inserts a trade row, and inserts a portfolio snapshot (`backend/app/services/portfolio.py:95-184`).
4. On `TradeError`, the route returns HTTP 400 with the message; on success it returns the trade + fresh portfolio state, which the frontend uses to update `portfolio` state directly (no refetch).

### AI chat turn

1. `ChatPanel` POSTs the user's message to `/api/chat`.
2. `app/api/chat.py` loads portfolio state + watchlist-with-prices + recent chat history, persists the user's message, then either calls `build_mock_response()` (`LLM_MOCK=true`) or `call_llm()` (real LiteLLM/OpenRouter/Cerebras call, run in a threadpool) to get a `ChatLLMResponse`.
3. Every `trades[]` entry is executed through the same `execute_trade()` used by manual trades; every `watchlist_changes[]` entry goes through the same `add_ticker_to_watchlist()`/`remove_ticker_from_watchlist()` used by the manual watchlist routes. Failures are captured per-action, never abort the whole request.
4. The assistant's reply + a structured `actions` summary are persisted to `chat_messages`, and the full result (`message`, `trades`, `watchlist_changes`) is returned as one JSON response — no token streaming (`backend/app/api/chat.py:65-183`).
5. If the LLM call fails or returns unparseable output, the route still returns HTTP 200 with a canned fallback message (never 500s), and both chat turns are still persisted.

**State Management:**
- Backend: no shared mutable state beyond `app.state.price_cache`/`app.state.market_source`/`app.state.db_path`, set once at startup. All persistent state lives in SQLite; DB connections are opened and closed per request (see Architectural Constraints).
- Frontend: no global store/reducer — `PriceStreamContext` is the only cross-cutting client state; everything else (portfolio, watchlist, chat) is local `useState` inside per-feature hooks, refreshed by polling or by explicit `refresh()` calls chained after mutations (e.g. a trade bumps both `portfolio` and `portfolio/history`).

## Key Abstractions

**`MarketDataSource` (ABC):**
- Purpose: uniform lifecycle (`start`/`stop`/`add_ticker`/`remove_ticker`/`get_tickers`) so the rest of the app never knows whether prices come from the simulator or Massive.
- Examples: `backend/app/market/simulator.py` (`SimulatorDataSource`), `backend/app/market/massive_client.py` (`MassiveDataSource`)
- Pattern: Strategy pattern, selected once at startup by `backend/app/market/factory.py:create_market_data_source()` based on `MASSIVE_API_KEY`.

**`PriceCache`:**
- Purpose: single source of truth for "the current price of ticker X", decoupled from whichever source is writing it.
- Location: `backend/app/market/cache.py`
- Pattern: thread-safe (`Lock`-guarded) in-memory dict keyed by ticker, with a monotonic `version` counter used for cheap change detection by the SSE loop.

**`TradeError`:**
- Purpose: the one domain exception for invalid trades, written to be human-readable as-is so it can be surfaced directly in both the REST 400 response and the chat `error` field.
- Location: `backend/app/services/portfolio.py`

**Request-scoped DB connection (`db_conn`):**
- Purpose: every HTTP request (and the periodic snapshot task) opens and closes its own `sqlite3.Connection` rather than sharing one; see Architectural Constraints for why this is split from the lazy-init/seed path.
- Location: `backend/app/deps.py` (`db_conn` context manager), `backend/app/db_utils.py` (`open_conn`)

**`PriceStreamContext` / `usePriceStream`:**
- Purpose: the frontend's single source of truth for live prices, connection status, and client-accumulated chart history; every price-dependent component reads from here instead of managing its own `EventSource`.
- Location: `frontend/src/context/PriceStreamContext.tsx`

## Entry Points

**Backend process:**
- Location: `backend/app/main.py` (`app = create_app()`)
- Triggers: `uv run uvicorn app.main:app --port 8000` (local dev) or the Dockerfile's `CMD` (production)
- Responsibilities: builds the FastAPI app, starts the market data source and the 30s portfolio-snapshot background task in its lifespan, registers all routers, mounts the static frontend export at `/` last (so it never shadows `/api/*`)

**Standalone market-data demo:**
- Location: `backend/market_data_demo.py`
- Triggers: `uv run market_data_demo.py`
- Responsibilities: rich-terminal live dashboard exercising `app/market/*` directly, independent of FastAPI/DB — useful for verifying the market data subsystem in isolation

**Frontend page:**
- Location: `frontend/src/app/page.tsx`
- Triggers: browser loads `/` (served by FastAPI's `StaticFiles` mount of `frontend/out`)
- Responsibilities: composes the whole workstation UI inside a single `PriceStreamProvider`

## Architectural Constraints

- **Threading:** FastAPI/Starlette event loop for all async routes (`watchlist.py`, `chat.py`, the SSE stream); plain `def` routes (`portfolio.py`, `health.py`) are auto-dispatched to Starlette's threadpool since they do purely synchronous sqlite3 work. The market data background task and the snapshot loop are asyncio tasks on the same event loop.
- **Global state:** `app.state.price_cache`, `app.state.market_source`, `app.state.db_path` are the only process-wide mutable state, set once in `create_app()`'s lifespan (`backend/app/main.py:97-99`). `PriceCache` itself is internally lock-guarded for cross-thread/task safety.
- **Two distinct DB-connection code paths (deliberate, easy to get wrong):** `db.get_connection()` (in `backend/db/connection.py`) lazily creates schema *and* re-seeds default data on every call — safe only for the one-time startup call in `app.main`'s lifespan (`init_db()`). Every other connection (per-request via `app/deps.py:db_conn`, and the periodic snapshot task) must instead use `app.db_utils.open_conn()`, a plain `sqlite3.connect()` wrapper with no seeding. Calling `get_connection()` per-request would silently resurrect a default watchlist ticker the user had deleted, because the reseed relies on a `UNIQUE(user_id, ticker)` constraint that a deletion removes. See `backend/CLAUDE.md` "DB-connection convention" and both modules' docstrings.
- **`:memory:` SQLite is unsupported for `open_conn()`/`create_app()`:** an in-memory DB only exists for the connection that created it, so per-request `open_conn()` calls against `:memory:` would each see a distinct, empty database. Tests use a real temp-file path instead (`tests/api/conftest.py`).
- **Missing `frontend/src/lib/` directory (build-breaking):** `.gitignore` line 17 (`lib/`, inherited from a generic Python template used for the backend) unintentionally also matches `frontend/src/lib/`, so that directory — containing `api.ts` (the fetch wrapper `usePortfolio`, `useWatchlist`, `usePortfolioHistory`, and `ChatPanel` all import as `api`/`ApiError`), `format.ts` (`formatPrice`, `formatPercent`, `formatCurrencyPrecise`, `formatSignedCurrency`, `formatQuantity`, `formatTime`), and `colors.ts` (`pnlToFill`) — is absent from the current working tree even though ~10 frontend files import from it. `frontend/` will not currently build (`npm run build`/`next dev`) until either this directory is restored (it exists in git history at commit `ee495c0`, reintroduced by the `agent-teams` merge's `.gitignore`) or the `lib/` line is scoped (e.g. `/backend/**/lib/`) or removed from `.gitignore`.
- **No auth / multi-tenancy:** every table has `user_id` defaulting to `"default"`; there is no session, token, or user-switching mechanism anywhere in the request path.

## Anti-Patterns

### Calling `db.get_connection()` outside startup

**What happens:** Any code that imports `db.get_connection()` directly for a per-request or per-task connection, instead of `app.db_utils.open_conn()`.
**Why it's wrong:** `get_connection()` re-runs seeding on every call, which silently re-inserts default watchlist tickers a user has explicitly deleted.
**Do this instead:** Use `app.deps.db_conn(request)` inside route handlers, or `app.db_utils.open_conn(db_path)` inside background tasks, exactly as `backend/app/main.py`'s `_snapshot_loop` and all `backend/app/api/*.py` routes already do.

### Bypassing `app/services/*` from a route or the chat handler

**What happens:** A route or the LLM chat path re-implementing trade or watchlist logic inline instead of calling `execute_trade()` / `add_ticker_to_watchlist()` / `remove_ticker_from_watchlist()`.
**Why it's wrong:** These functions are the single place cash/share validation, weighted-average cost, atomic commits, and market-source synchronization happen; duplicating logic risks trades that don't match the manual-trade validation rules or leave the DB and `PriceCache`/`MarketDataSource` out of sync.
**Do this instead:** Import and call the existing service function, as `backend/app/api/chat.py` already does for both trades and watchlist changes.

## Error Handling

**Strategy:** Domain errors are typed exceptions raised deep (`TradeError` in `app/services/portfolio.py`) and translated to HTTP status codes at the route boundary (`HTTPException(400, ...)` in `app/api/portfolio.py`, `app/api/watchlist.py`). The chat route never lets an LLM or trade failure become a 5xx — every failure mode (malformed LLM output, `LLMResponseError`, per-action `TradeError`) is caught and folded into a normal 200 response with a `status: "failed"`/`error` field or a canned fallback message.

**Patterns:**
- Ticker normalization/validation (`app/schemas.normalize_ticker`) raises `ValueError`, caught at each chat-loop iteration so one bad ticker from the LLM doesn't invalidate the rest of the response.
- SSE stream: no explicit error handling needed — `asyncio.CancelledError` on client disconnect is allowed to propagate and end the generator; the browser's native `EventSource` retry (`retry: 1000` directive) handles reconnection.
- Frontend: `ApiError` (expected in the missing `frontend/src/lib/api.ts`) is the typed error hooks check for (`err instanceof ApiError`) to show a specific message vs. a generic fallback.

## Cross-Cutting Concerns

**Logging:** Standard library `logging`, module-level `logger = logging.getLogger(__name__)` in each backend module that logs (`app/main.py`, `app/market/stream.py`, `app/market/factory.py`, `app/api/chat.py`). No structured/centralized logging framework.
**Validation:** Pydantic v2 models (`app/schemas.py`, `app/llm/schemas.py`) validate all HTTP request bodies and the LLM structured output at the boundary; business-rule validation (cash/shares sufficiency) happens in `app/services/portfolio.py`, not in Pydantic.
**Authentication:** None. Single implicit user (`user_id="default"` everywhere).

---

*Architecture analysis: 2026-07-27*
