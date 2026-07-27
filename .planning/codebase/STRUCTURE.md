# Codebase Structure

**Analysis Date:** 2026-07-27

## Directory Layout

```
finally/
├── backend/                        # FastAPI uv project (Python 3.12)
│   ├── app/
│   │   ├── main.py                 # create_app() factory, lifespan, router registration, static mount
│   │   ├── deps.py                 # Request-scoped DB connection context manager
│   │   ├── db_utils.py             # Plain sqlite3 connection opener (no reseeding)
│   │   ├── schemas.py              # Pydantic request/response models, ticker normalization
│   │   ├── api/                    # Thin FastAPI route handlers, one file per resource
│   │   │   ├── portfolio.py        # GET /api/portfolio, POST /api/portfolio/trade, GET /api/portfolio/history
│   │   │   ├── watchlist.py        # GET/POST /api/watchlist, DELETE /api/watchlist/{ticker}
│   │   │   ├── chat.py             # POST /api/chat
│   │   │   └── health.py           # GET /api/health
│   │   ├── services/                # Business logic, no FastAPI import
│   │   │   ├── portfolio.py        # execute_trade(), get_portfolio_state(), TradeError
│   │   │   └── watchlist.py        # add/remove_ticker_to/from_watchlist(), get_watchlist_with_prices()
│   │   ├── market/                  # Self-contained market data subsystem
│   │   │   ├── interface.py        # MarketDataSource ABC
│   │   │   ├── models.py           # PriceUpdate dataclass
│   │   │   ├── cache.py            # PriceCache (thread-safe, versioned)
│   │   │   ├── simulator.py        # SimulatorDataSource (GBM)
│   │   │   ├── massive_client.py   # MassiveDataSource (REST polling)
│   │   │   ├── factory.py          # create_market_data_source() env-based selection
│   │   │   ├── stream.py           # SSE router factory (create_stream_router)
│   │   │   └── seed_prices.py      # Default tickers + per-ticker GBM params
│   │   └── llm/                     # LLM chat subsystem
│   │       ├── client.py           # call_llm() -- real LiteLLM/OpenRouter/Cerebras call
│   │       ├── mock.py             # build_mock_response() -- LLM_MOCK=true responder
│   │       ├── prompts.py          # SYSTEM_PROMPT + build_messages()
│   │       └── schemas.py          # ChatLLMResponse / TradeAction / WatchlistAction
│   ├── db/                          # SQLite persistence layer (separate top-level package from app/)
│   │   ├── connection.py           # get_connection(), init_db(), DEFAULT_DB_PATH
│   │   ├── schema.sql               # 6 idempotent CREATE TABLE statements
│   │   ├── seed.py                 # seed_default_data(): default profile + 10-ticker watchlist
│   │   └── crud.py                 # Per-table read/write helpers, re-exported via db/__init__.py
│   ├── tests/                       # pytest, mirrors app/ + db/ structure
│   │   ├── api/                    # Route-level tests via FastAPI TestClient
│   │   ├── services/                # Service-layer unit tests (no FastAPI)
│   │   ├── market/                  # Market data subsystem tests
│   │   ├── llm/                    # LLM client/mock tests
│   │   └── db/                     # DB connection/CRUD tests
│   ├── market_data_demo.py         # Standalone rich-terminal demo of app/market/*
│   ├── pyproject.toml               # uv project config, dependencies, ruff/pytest config
│   ├── uv.lock
│   └── CLAUDE.md                    # Backend developer guide (conventions, module layout, gotchas)
├── frontend/                        # Next.js TypeScript project (static export)
│   └── src/
│       ├── app/                     # Next.js App Router entry
│       │   ├── layout.tsx
│       │   ├── page.tsx            # Entire workstation composition (client component)
│       │   └── globals.css
│       ├── components/              # One directory per feature area
│       │   ├── watchlist/          # WatchlistPanel, WatchlistRow, Sparkline
│       │   ├── chart/              # MainChart
│       │   ├── portfolio/          # PositionsTable, PortfolioHeatmap, PnlChart
│       │   ├── trade/              # TradeBar
│       │   ├── chat/               # ChatPanel, ChatMessageBubble, types.ts
│       │   ├── Header.tsx
│       │   ├── ConnectionDot.tsx
│       │   └── TickerTape.tsx
│       ├── context/
│       │   └── PriceStreamContext.tsx  # SSE connection, price map, chart history buffer
│       ├── hooks/                   # Per-domain data fetching/mutation
│       │   ├── usePortfolio.ts
│       │   ├── useWatchlist.ts
│       │   ├── usePortfolioHistory.ts
│       │   └── usePriceFlash.ts
│       ├── types/
│       │   └── api.ts              # TS types mirroring the backend API contract exactly
│       ├── lib/                     # EXPECTED but MISSING from the working tree -- see note below
│       │   ├── api.ts               # (missing) fetch wrapper: api.getPortfolio/trade/getWatchlist/chat/...
│       │   ├── format.ts            # (missing) formatPrice/formatPercent/formatCurrencyPrecise/...
│       │   └── colors.ts            # (missing) pnlToFill()
│       └── test/                    # Vitest setup + EventSource mock
│           ├── setup.ts
│           └── mockEventSource.ts
│       (*.test.tsx / *.test.ts files are co-located with the component/hook they test)
├── db/                               # Runtime volume mount point (SQLite file lives here)
│   └── .gitkeep                     # finally.db itself is gitignored
├── planning/                         # Project-wide agent documentation
│   ├── PLAN.md                      # The project specification (source of truth)
│   ├── MARKET_DATA_SUMMARY.md
│   └── archive/                     # Superseded planning docs
├── .planning/                        # GSD tool-managed planning artifacts (this codebase map lives here)
│   └── codebase/
├── scripts/                          # Docker start/stop wrappers
│   ├── start_mac.sh / stop_mac.sh
│   └── start_windows.ps1 / stop_windows.ps1
├── test/                             # Playwright E2E tests (separate from unit tests)
│   ├── docker-compose.test.yml     # App container + Playwright container
│   ├── playwright.config.ts
│   └── tests/
│       ├── 01-fresh-start.spec.ts
│       ├── 02-watchlist.spec.ts
│       ├── 03-buy.spec.ts
│       ├── 04-sell.spec.ts
│       ├── 05-visualization.spec.ts
│       ├── 06-chat.spec.ts
│       ├── 07-sse-resilience.spec.ts
│       └── helpers.ts
├── .github/workflows/                # Claude Code GitHub Actions (claude.yml, claude-code-review.yml)
├── Dockerfile                        # Multi-stage: node:20-slim (frontend build) -> python:3.12-slim (backend + static export)
├── docker-compose.yml                # Convenience wrapper around `docker build`/`docker run`
├── .env / .env.example               # OPENROUTER_API_KEY, MASSIVE_API_KEY, LLM_MOCK
├── CLAUDE.md                         # Root project instructions, pulls in planning/PLAN.md
└── README.md
```

## Directory Purposes

**`backend/app/api/`:**
- Purpose: HTTP boundary only — one `APIRouter` per resource
- Contains: Route handler functions, no business logic
- Key files: `chat.py` is the largest and most complex (auto-executes LLM-decided actions)

**`backend/app/services/`:**
- Purpose: framework-agnostic business logic, reused by both REST routes and the chat route
- Contains: `portfolio.py` (trade execution + valuation), `watchlist.py` (add/remove that syncs DB + live market source)
- Key files: `portfolio.py`'s `execute_trade()` is the single trade-execution code path in the whole app

**`backend/app/market/`:**
- Purpose: self-contained, reusable market-data subsystem (also driven standalone by `backend/market_data_demo.py`)
- Contains: abstract interface + two implementations (simulator, Massive) + shared cache + SSE router
- Key files: `interface.py` (contract), `factory.py` (source selection), `cache.py` (shared state)

**`backend/app/llm/`:**
- Purpose: everything related to turning a chat message into a structured, auto-executable response
- Contains: real client, mock responder, prompt assembly, structured-output schema
- Key files: `mock.py`'s docstring documents the exact deterministic rules used under `LLM_MOCK=true`

**`backend/db/`:**
- Purpose: pure persistence — schema, lazy init/seed, CRUD; no validation or business rules
- Contains: `schema.sql` (6 tables), `seed.py`, `crud.py`, `connection.py`
- Key files: `connection.py`'s `DEFAULT_DB_PATH` resolves `<repo_root>/db/finally.db` by walking up from `backend/db/connection.py`, so it works identically regardless of process cwd (local dev vs. container)

**`backend/tests/`:**
- Purpose: pytest suite, directory structure mirrors `app/` (`api/`, `services/`, `market/`, `llm/`) plus `db/`
- Contains: fixtures in `conftest.py` at each level; `tests/conftest.py` (root) defines `FakeMarketDataSource` shared by API and service tests

**`frontend/src/app/`:**
- Purpose: Next.js App Router entry point; the whole workstation is one client component tree
- Contains: `page.tsx` (composition + top-level state: selected ticker, chat collapsed, history refresh key)

**`frontend/src/components/`:**
- Purpose: presentation, grouped by feature area (one subdirectory per panel)
- Contains: `watchlist/`, `chart/`, `portfolio/`, `trade/`, `chat/` subdirectories; a few cross-cutting components (`Header.tsx`, `ConnectionDot.tsx`, `TickerTape.tsx`) at the top level

**`frontend/src/context/`:**
- Purpose: the one piece of app-wide client state (the SSE price stream)
- Contains: `PriceStreamContext.tsx` only

**`frontend/src/hooks/`:**
- Purpose: per-domain REST data fetching + mutation, each hook owns its own polling/loading/error state
- Contains: `usePortfolio.ts`, `useWatchlist.ts`, `usePortfolioHistory.ts`, `usePriceFlash.ts`

**`frontend/src/lib/` (MISSING FROM WORKING TREE):**
- Purpose (expected): `api.ts` — a shared `fetch`-based client (`api.getPortfolio`, `api.trade`, `api.getWatchlist`, `api.addWatchlistTicker`, `api.removeWatchlistTicker`, `api.getPortfolioHistory`, `api.chat`) plus an `ApiError` class; `format.ts` — shared number/currency/time formatters (`formatPrice`, `formatPercent`, `formatCurrencyPrecise`, `formatSignedCurrency`, `formatQuantity`, `formatTime`); `colors.ts` — `pnlToFill()` for the heatmap.
- Status: absent on disk. `.gitignore`'s line-17 `lib/` rule (a leftover from the Python-oriented root `.gitignore` template, which is not path-scoped) unintentionally also matches `frontend/src/lib/`, so the directory that ~10 frontend files import from (`@/lib/api`, `@/lib/format`, `@/lib/colors`) is not tracked in git and not present in this working tree. It exists in project git history (commit `ee495c0`, "Added short sell protection and toast"). **The frontend cannot currently build or run** (`npm run build` / `next dev`) until this is fixed — either restore the directory or fix `.gitignore` (scope the `lib/` rule, e.g. to `backend/**/lib/`, or remove it since Python venvs are already excluded via `.venv/`).

**`frontend/src/test/`:**
- Purpose: Vitest test infrastructure shared across component/hook tests
- Contains: `setup.ts` (Vitest/RTL setup), `mockEventSource.ts` (fake `EventSource` for SSE-dependent tests)

**`db/` (repo root):**
- Purpose: Docker volume mount target; `finally.db` is created here at runtime by the backend
- Generated: Yes (`finally.db` itself)
- Committed: Only `.gitkeep`; the `.db` file is gitignored

**`planning/`:**
- Purpose: project-wide specification and completed-work summaries, read by both humans and agents
- Contains: `PLAN.md` (the spec), `MARKET_DATA_SUMMARY.md`, `archive/` (superseded docs)

**`test/` (repo root, distinct from `frontend/src/test/`):**
- Purpose: Playwright E2E tests against the full built container, plus the docker-compose file that spins up app + Playwright containers together (kept out of the production image)
- Contains: numbered spec files run roughly in scenario order (`01-fresh-start` through `07-sse-resilience`), `helpers.ts` for shared setup

**`scripts/`:**
- Purpose: idempotent Docker build/run/stop wrappers for macOS/Linux (`.sh`) and Windows (`.ps1`)

## Key File Locations

**Entry Points:**
- `backend/app/main.py`: FastAPI app factory + startup wiring; run via `uv run uvicorn app.main:app --port 8000`
- `frontend/src/app/page.tsx`: the entire frontend UI composition
- `backend/market_data_demo.py`: standalone terminal demo of the market data subsystem

**Configuration:**
- `.env` / `.env.example` (repo root): `OPENROUTER_API_KEY`, `MASSIVE_API_KEY`, `LLM_MOCK`
- `backend/pyproject.toml`: Python deps, ruff config, pytest config
- `frontend/next.config.js`: static export config, dev-only `/api/*` rewrite proxy to `localhost:8000`
- `frontend/tailwind.config.js`: dark-theme color tokens (`base`, `ink`, `accent`, `signal`)
- `Dockerfile` / `docker-compose.yml` (repo root): single-container multi-stage build

**Core Logic:**
- `backend/app/services/portfolio.py`: trade execution + valuation (the most important single file in the backend)
- `backend/app/market/cache.py` + `backend/app/market/stream.py`: live price plumbing
- `backend/app/api/chat.py`: LLM-driven auto-execution orchestration
- `frontend/src/context/PriceStreamContext.tsx`: SSE consumption + client-side chart history

**Testing:**
- `backend/tests/`: pytest, run via `uv run --extra dev pytest -v` (from `backend/`)
- `frontend/src/**/*.test.{ts,tsx}`: Vitest, co-located with source, run via `npm run test` (from `frontend/`)
- `test/tests/*.spec.ts`: Playwright E2E, run via the `test/docker-compose.test.yml` stack

## Naming Conventions

**Backend (Python) files:**
- `snake_case.py` throughout; one module per resource/concern (`portfolio.py`, `watchlist.py`, `chat.py` repeated identically across `api/`, `services/`, and — for market data — `market/`/`llm/`)
- Test files: `test_<module>.py`, mirroring the source module name one directory level down (`tests/api/test_routes.py`, `tests/services/test_portfolio_service.py`)

**Backend (Python) identifiers:**
- Functions/variables: `snake_case` (`execute_trade`, `get_portfolio_state`)
- Classes: `PascalCase` (`PriceCache`, `TradeError`, `SimulatorDataSource`)
- Constants: `UPPER_SNAKE_CASE` (`DEFAULT_DB_PATH`, `SNAPSHOT_INTERVAL_SECONDS`, `SEED_WATCHLIST_TICKERS`)

**Frontend (TypeScript/React) files:**
- Components: `PascalCase.tsx` (`WatchlistPanel.tsx`, `PortfolioHeatmap.tsx`)
- Hooks: `camelCase.ts` prefixed `use` (`usePortfolio.ts`, `usePriceFlash.ts`)
- Non-component modules: `camelCase.ts` (`api.ts`, `format.ts`, `colors.ts` — see missing-`lib/` note)
- Tests: `<SourceName>.test.{ts,tsx}`, co-located in the same directory as the source file (not a separate `__tests__/` tree)

**Frontend identifiers:**
- Components/types/interfaces: `PascalCase` (`WatchlistPanel`, `PriceUpdate`, `ChatResponse`)
- Functions/variables/hooks: `camelCase` (`executeTrade`, `usePriceStream`)
- Path alias `@/*` maps to `frontend/src/*` (configured in `frontend/tsconfig.json`)

## Where to Add New Code

**New backend REST endpoint:**
- Route handler: `backend/app/api/<resource>.py` (new file, or add to an existing router)
- Business logic (if any): `backend/app/services/<resource>.py`
- Request/response schema: `backend/app/schemas.py`
- Register the router: `backend/app/main.py` (`app.include_router(...)`, before the static mount)
- Tests: `backend/tests/api/test_<resource>.py` (route-level, `TestClient`) and `backend/tests/services/test_<resource>_service.py` (logic-level, no FastAPI)

**New market data source:**
- Implementation: `backend/app/market/<name>_client.py`, implementing `MarketDataSource` from `app/market/interface.py`
- Wire into selection: `backend/app/market/factory.py`
- Tests: `backend/tests/market/test_<name>.py`

**New DB table/column:**
- Schema: `backend/db/schema.sql` (idempotent `CREATE TABLE IF NOT EXISTS`)
- CRUD helpers: `backend/db/crud.py`, re-exported from `backend/db/__init__.py`
- Seed data (if needed): `backend/db/seed.py`

**New frontend panel/feature:**
- Component(s): `frontend/src/components/<feature>/` (new subdirectory, matching the existing per-feature grouping)
- Data hook: `frontend/src/hooks/use<Feature>.ts`
- Shared types: extend `frontend/src/types/api.ts` to match the backend contract exactly
- API calls: add a method to the `api` client in `frontend/src/lib/api.ts` (restore this file first — see missing-`lib/` note)
- Wire into the page: `frontend/src/app/page.tsx`
- Tests: co-located `<Component>.test.tsx` / `<hook>.test.ts`

**New E2E scenario:**
- Add a numbered spec file to `test/tests/` (e.g. `08-<scenario>.spec.ts`), following the existing fresh-start/watchlist/buy/sell/visualization/chat/sse ordering

## Special Directories

**`backend/.venv/`, `backend/.pytest_cache/`, `backend/.ruff_cache/`, `**/__pycache__/`:**
- Purpose: local Python tooling caches
- Generated: Yes
- Committed: No

**`frontend/out/` (not present until built):**
- Purpose: Next.js static export output, produced by `npm run build`, is what `backend/app/main.py` mounts at `/`
- Generated: Yes
- Committed: No

**`frontend/node_modules/`, `test/node_modules/`:**
- Purpose: npm dependency trees for the frontend app and the Playwright E2E harness respectively (separate `package.json`s)
- Generated: Yes
- Committed: No

**`db/` (repo root):**
- Purpose: Docker volume mount target for the runtime SQLite file
- Generated: `finally.db` is created lazily on first backend startup
- Committed: Only `.gitkeep`

**`.claude/`, `.github/workflows/`:**
- Purpose: Claude Code / GSD tooling configuration and GitHub Actions workflows for AI-assisted development
- Generated: Partially (some subdirectories are installed tooling)
- Committed: Yes (tooling config), though `.claude/gsd-*` state files may be environment-specific

---

*Structure analysis: 2026-07-27*
