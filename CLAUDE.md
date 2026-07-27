# FinAlly Project - the Finance Ally

All project documentation is in the `planning` directory.

The key document is PLAN.md included in full below; the market data component has been completed and is summarized in the file `planning/MARKET_DATA_SUMMARY.md` with more details in the `planning/archive` folder. Consult these docs only when required. The remainder of the platform is still to be developed.

@planning/PLAN.md

<!-- GSD:project-start source:PROJECT.md -->
## Project

**FinAlly Hardening**

FinAlly is an AI-powered trading workstation — a Bloomberg-terminal-style app with live simulated market data, a virtual portfolio, and an AI chat assistant that can analyze positions and execute trades on the user's behalf. It's the capstone project for an agentic AI coding course, built entirely by coding agents (Next.js static export + FastAPI + SQLite, single Docker container). The full v1 feature set from `planning/PLAN.md` is already implemented and merged into this branch. This milestone is not about building new features — it's about verifying and hardening what's already built before calling it done.

**Core Value:** The app already runs end-to-end locally (live prices, trading, AI chat, visualizations). The one thing that must be true at the end of this milestone: it's demonstrably solid — tests green, repo clean, no known data-correctness footguns left unaddressed — not "mostly working."

### Constraints

- **Tech stack**: Locked — Next.js static export + FastAPI (uv) + SQLite, single Docker container on port 8000. Already built; this milestone works within it, not around it.
- **Scope**: Single-user, localhost-only — no auth, no multi-tenancy. Deliberate per PLAN.md and confirmed by the user for this milestone.
- **Testing**: `LLM_MOCK=true` for deterministic E2E/chat tests; the real LLM network path is intentionally excluded from the automated suite (hand-verified instead) due to cost/nondeterminism.
<!-- GSD:project-end -->

<!-- GSD:stack-start source:codebase/STACK.md -->
## Technology Stack

## Languages
- Python 3.12+ (`backend/pyproject.toml` — `requires-python = ">=3.12"`) — FastAPI backend, market data simulation, LLM integration, SQLite persistence
- TypeScript 5.7 (`frontend/tsconfig.json`, strict mode) — Next.js frontend, all React components and hooks
- SQL (SQLite dialect) — `backend/db/schema.sql`, embedded query strings in `backend/db/crud.py`
- Bash / PowerShell — `scripts/start_mac.sh`, `scripts/stop_mac.sh`, `scripts/start_windows.ps1`, `scripts/stop_windows.ps1`
- Dockerfile syntax (`# syntax=docker/dockerfile:1`) — `Dockerfile`
## Runtime
- Python 3.12 (container base image: `python:3.12-slim`, see `Dockerfile`)
- Node.js 20 (container build stage only: `node:20-slim`, see `Dockerfile`) — frontend is built to a static export and Node is not present in the runtime image
- No `.nvmrc` or `.python-version` file present; version pinning is via `pyproject.toml` (`requires-python`) and the Dockerfile base images only
- Backend: `uv` (Python project manager) — `backend/pyproject.toml` + `backend/uv.lock` (lockfile present, committed)
- Frontend: `npm` — `frontend/package.json` + `frontend/package-lock.json` (lockfile present, committed)
- E2E tests: `npm` — `test/package.json` + `test/package-lock.json` (separate Node project, not part of the Docker image)
## Frameworks
- FastAPI `>=0.115.0` (`backend/pyproject.toml`) — REST API + SSE streaming, entry point `backend/app/main.py` (`create_app()` factory, `app = create_app()`)
- Uvicorn `>=0.32.0` (`[standard]` extras) — ASGI server, `CMD ["uv", "run", "uvicorn", "app.main:app", ...]` in `Dockerfile`
- Next.js `15.5.21` (App Router) — `frontend/src/app/layout.tsx`, `frontend/src/app/page.tsx`; configured for **static export** (`output: "export"` in `frontend/next.config.js`) so FastAPI can serve it as static files
- React `^19.2.0` / React DOM `^19.2.0`
- Backend: pytest `>=8.3.0`, pytest-asyncio `>=0.24.0` (auto mode, function-scoped event loop), pytest-cov `>=5.0.0` — configured in `backend/pyproject.toml` (`[tool.pytest.ini_options]`, `[tool.coverage.*]`); tests in `backend/tests/`
- Frontend: Vitest `^2.1.8` with jsdom environment (`frontend/vitest.config.ts`), `@testing-library/react` `^16.1.0`, `@testing-library/jest-dom` `^6.6.3`, `@testing-library/user-event` `^14.5.2`; component/hook tests co-located as `*.test.tsx`/`*.test.ts` under `frontend/src/`
- E2E: Playwright (`@playwright/test`, `mcr.microsoft.com/playwright:v1.48.0-jammy` image) — `test/playwright.config.ts`, specs in `test/tests/*.spec.ts`, driven by `test/docker-compose.test.yml`
- Ruff `>=0.7.0` — Python lint (`backend/pyproject.toml` `[tool.ruff]`: line-length 100, target py312, rule set `E,F,I,N,W`, `E501` ignored)
- Next.js CLI (`next dev` / `next build` / `next lint`) — `frontend/package.json` scripts
- Tailwind CSS `^3.4.19` + PostCSS `^8.4.49` + Autoprefixer `^10.4.20` — `frontend/tailwind.config.js`, `frontend/postcss.config.js`, custom dark theme colors (`#0d1117` background family, accent yellow `#ecad0a`, blue `#209dd7`, purple `#753991`)
- Hatchling — Python build backend (`backend/pyproject.toml` `[build-system]`)
## Key Dependencies
- `litellm` `>=1.55.0,<1.92` (`backend/pyproject.toml`) — LLM call abstraction, routes to OpenRouter/Cerebras; pinned below 1.92 because 1.92+ ships a Rust extension with no prebuilt Windows wheel (comment in `pyproject.toml`)
- `massive` `>=1.0.0` — Polygon.io "Massive" REST client SDK, used by `backend/app/market/massive_client.py` for optional real market data
- `numpy` `>=2.0.0` — used by the GBM price simulator (`backend/app/market/simulator.py`)
- `recharts` `^3.10.0` — canvas/SVG charting library for the P&L chart, main chart, sparklines, and portfolio heatmap (`frontend/src/components/chart/MainChart.tsx`, `frontend/src/components/portfolio/PnlChart.tsx`, `frontend/src/components/portfolio/PortfolioHeatmap.tsx`, `frontend/src/components/watchlist/Sparkline.tsx`)
- `rich` `>=13.0.0` — terminal dashboard rendering for the standalone demo script (`backend/market_data_demo.py`), not used by the API server
- `httpx` `>=0.27.0` (dev extra) — used by FastAPI's `TestClient` in backend tests
## Configuration
- `.env` at repo root (gitignored; `.env.example` committed) — read via Docker `--env-file .env` or `env_file: .env` in `docker-compose.yml`
- Variables: `OPENROUTER_API_KEY` (required for real LLM calls), `MASSIVE_API_KEY` (optional — presence switches market data source), `LLM_MOCK` (optional, `"true"` enables deterministic mock chat responses)
- Backend code reads env vars directly via `os.environ` (e.g., `backend/app/market/factory.py`, `backend/app/api/chat.py::_llm_mock_enabled()`) — no `.env`-loading library (e.g. `python-dotenv`) is used in-process; the process environment is expected to already be populated by Docker/shell
- `backend/pyproject.toml` — Python project + dependency manifest, ruff/pytest/coverage config
- `frontend/next.config.js` — static export config, dev-only `/api/*` rewrite proxy to `http://localhost:8000`
- `frontend/tsconfig.json` — strict TypeScript, `@/*` path alias to `frontend/src/*`
- `frontend/tailwind.config.js`, `frontend/postcss.config.js` — styling pipeline
- `frontend/vitest.config.ts` — unit test runner config (jsdom, setup file `frontend/src/test/setup.ts`)
- `test/playwright.config.ts` — E2E runner config
## Platform Requirements
- Python 3.12+ with `uv` installed (`cd backend && uv sync --extra dev`)
- Node.js (version compatible with Next.js 15 / React 19; no explicit `.nvmrc` pin) with `npm` for the frontend and for `test/`
- Docker + Docker Compose for full-stack local runs and E2E tests
- Single Docker container, multi-stage build (`Dockerfile`): Stage 1 `node:20-slim` builds the Next.js static export; Stage 2 `python:3.12-slim` installs backend deps via `uv sync --frozen --no-editable` and serves both the API and the static frontend on port 8000
- Runs as a non-root user (`finally`) inside the container
- Persistent state via a named Docker volume `finally-data` mounted at `/app/db` (SQLite file `finally.db`)
- Designed for deployment to any container platform (AWS App Runner, Render, etc. per `planning/PLAN.md`); no cloud-specific IaC is present in the repo beyond the Dockerfile/compose files
<!-- GSD:stack-end -->

<!-- GSD:conventions-start source:CONVENTIONS.md -->
## Conventions

## Naming Patterns
- `snake_case.py` throughout: `app/services/portfolio.py`, `app/market/massive_client.py`, `db/connection.py`.
- One responsibility per module; module name matches its primary export's domain (`app/llm/client.py` → `call_llm`, `app/llm/mock.py` → `build_mock_response`).
- Test files mirror the module under test 1:1: `app/llm/client.py` → `tests/llm/test_client.py`.
- `snake_case` for functions and variables: `execute_trade`, `get_portfolio_state`, `existing_qty`.
- Private/internal helpers prefixed with a single underscore: `_snapshot_loop`, `_EPSILON`, `_TICKER_RE`, `_validate_ticker`.
- Boolean-returning or boolean state uses `has_`/`is_` prefixes: `has_live_price`, `is_first_observation` (frontend equivalent).
- Pydantic models: `PascalCase` nouns ending in `Out`/`Request`/`Response` by direction — `PositionOut`, `TradeRequest`, `ChatResponse`. Enums: `PascalCase` class, lowercase member values (`TradeSide.buy = "buy"`).
- Custom exceptions subclass the closest stdlib type and end in `Error`: `class TradeError(ValueError)`, `class LLMResponseError(...)`.
- Components: `PascalCase.tsx` matching the exported component name — `WatchlistPanel.tsx`, `ChatMessageBubble.tsx`, `PnlChart.tsx`.
- Hooks: `camelCase.ts` prefixed `use` — `usePriceFlash.ts`, `usePortfolioHistory.ts`, `useWatchlist.ts`.
- Test files are co-located, same name + `.test.ts`/`.test.tsx` suffix — `usePriceFlash.ts` → `usePriceFlash.test.ts`, `WatchlistPanel.tsx` → `WatchlistPanel.test.tsx`.
- Directories group by feature/domain, not by type: `components/watchlist/`, `components/chat/`, `components/portfolio/`, `components/trade/`, `components/chart/`.
- `camelCase` throughout: `addTicker`, `getHistory`, `lastPriceRef`.
- React hooks/components: exported as named exports (not default exports) — `export function usePriceFlash(...)`, `export function WatchlistPanel(...)`.
- Types/interfaces: `PascalCase` — `PriceUpdate`, `HistoryPoint`, `UseWatchlistResult`. Prop-bag interfaces named `<Component>Props` (`ChatPanelProps`).
## Code Style
- Tool: `ruff` (`backend/pyproject.toml`, `[tool.ruff]`). `line-length = 100`, `target-version = "py312"`.
- Lint rule sets: `E`, `F`, `I` (isort-style import sorting), `N` (naming), `W`. `E501` (line-too-long) explicitly ignored — deferred to the formatter.
- Run: `uv run --extra dev ruff check app/ db/ tests/`.
- Every module has `from __future__ import annotations` at the top when it uses modern type-hint syntax (`str | None`, `list[str]`) — see `app/services/portfolio.py`, `app/schemas.py`, `app/api/watchlist.py`.
- Every module and every public function/class carries a docstring explaining *why*, not just *what* — this codebase leans heavily on docstrings-as-design-rationale (see `app/services/portfolio.py`'s module docstring on epsilon tolerance and atomic transactions, or `app/main.py`'s comment on router mount order). Match this style for new modules: explain non-obvious decisions inline, not just parameter shapes.
- TypeScript `strict: true` plus `noUncheckedIndexedAccess: true` (`frontend/tsconfig.json`) — index access on arrays/records returns `T | undefined`; code must guard accordingly (see `MockEventSource.instances[...]` null-checks).
- Path alias `@/*` → `./src/*` (used everywhere: `@/types/api`, `@/hooks/useWatchlist`, `@/test/mockEventSource`). Always use the `@/` alias for cross-directory imports; use relative `./` imports only for same-directory siblings.
- No dedicated ESLint config file was found in `frontend/` (`next lint` is defined as an npm script but no `eslint.config.mjs`/`.eslintrc*` exists) — do not assume custom lint rules are enforced beyond `next lint`'s defaults; TypeScript's `strict` compiler settings are the primary static-analysis guardrail.
- Tailwind CSS for all styling (`frontend/tailwind.config.js`); no CSS modules or styled-components. Custom theme tokens (colors like `bg-base-800`, `text-ink-dim`, `border-border`) are defined in the Tailwind config — reuse these tokens rather than raw hex/arbitrary values in new components.
- `"use client"` directive at the top of every interactive component/hook file that uses React state or browser APIs (`PriceStreamContext.tsx`, `useWatchlist.ts`, `ChatPanel.tsx`).
## Import Organization
## Error Handling
- Business-rule violations raise a domain-specific exception (`TradeError(ValueError)` in `app/services/portfolio.py`), carrying a human-readable message meant to be surfaced verbatim to the end user/chat UI — not a generic message plus a separate error code.
- Route handlers translate domain exceptions to HTTP status codes at the boundary (e.g. `TradeError` → `HTTPException(400, ...)`); business-logic modules (`app/services/*`) never import FastAPI or raise `HTTPException` directly, keeping them importable/testable without a running app (see `backend/CLAUDE.md`'s note that `execute_trade` must be directly callable by the LLM chat engine).
- External/network failures (LLM calls) are wrapped in a custom error type (`LLMResponseError`) at the client boundary (`app/llm/client.py`) rather than letting raw provider exceptions propagate; callers (`app/api/chat.py`) catch this one type and degrade gracefully — the `/api/chat` endpoint **never returns 5xx** for an LLM failure, it returns 200 with a canned fallback message (see `backend/CLAUDE.md` "Request / response shape").
- Background tasks (`_snapshot_loop` in `app/main.py`) catch broad `Exception`, log via `logger.exception(...)`, and continue the loop — a single failed iteration must not kill a long-running background task.
- Multi-step DB writes that must be atomic are wrapped in `with conn:` (sqlite3's transaction context manager) so they commit or roll back as a unit — see `execute_trade`'s single `with conn:` block covering position, cash, trade log, and snapshot.
- All API-calling hooks (`useWatchlist`, presumably the missing `@/lib/api` module too) wrap calls in `try/catch`, distinguish a typed `ApiError` from generic failures via `instanceof`, and store a separate `error`/`actionError` string in state rather than throwing across component boundaries. Pattern:
- Components never crash on unexpected/malformed API response shapes — defensive extraction with `Array.isArray(...)` guards (see `ChatPanel.tsx`'s `actionsFromResponse`) so a backend contract drift degrades to "just show the message" instead of throwing.
- SSE parse failures are silently swallowed (`PriceStreamContext.tsx`'s `onmessage`: `try { payload = JSON.parse(event.data) } catch { return; }`) — a single malformed frame is dropped, not treated as a connection failure.
## Comments
- Both backend and frontend favor **rationale comments** over restating code: explain *why* a non-obvious choice was made (a workaround, a perf constraint, a design tradeoff), not what the next line does. Example (`PriceStreamContext.tsx`):
- Backend module/function docstrings routinely cross-reference `PLAN.md` sections and `backend/CLAUDE.md` for shared context (e.g. `"per PLAN.md 7, snapshots also happen immediately after every trade"`). Follow this pattern for new backend code — cite the plan section driving a design decision.
- No JSDoc block-comment convention on the frontend; inline `/** ... */` doc comments are used sparingly on exported types/functions to explain intent (`FlashState.token`'s doc comment in `usePriceFlash.ts`).
## Function Design
## Module Design
- **Backend:** Package `__init__.py` files act as curated public-API re-export points — `app/market/__init__.py` re-exports `PriceCache`, `PriceUpdate`, `MarketDataSource`, `create_market_data_source`, `create_stream_router`; `app/services/__init__.py` re-exports the service-layer public functions; `db/__init__.py` re-exports `get_connection`, `init_db`, `DEFAULT_DB_PATH`, and all `db.crud` functions. Import from the package root (`from app.market import PriceCache`), not the submodule directly (`from app.market.cache import PriceCache`), matching what `backend/CLAUDE.md` documents as the intended import surface.
- **Frontend:** No barrel (`index.ts`) files observed — components/hooks are imported directly by file path via the `@/` alias. `frontend/src/types/api.ts` is a single flat file mirroring the entire backend API contract (deliberately, per its own header comment: "kept in one file since the surface is small and it's useful to see the whole contract at a glance").
- **Cross-cutting contract discipline:** the frontend's `types/api.ts` explicitly cites `backend/CLAUDE.md` in comments as the source of truth for response shapes (e.g. the `ChatResponse` type's comment block). When backend response shapes change, `backend/CLAUDE.md` and `frontend/src/types/api.ts` must be updated together.
## Known Gap Affecting Conventions
<!-- GSD:conventions-end -->

<!-- GSD:architecture-start source:ARCHITECTURE.md -->
## Architecture

## System Overview
```text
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
- Two independently developed halves (Next.js frontend, FastAPI backend + market-data engine) merged into one deployable unit at build time, not at runtime — the frontend build output (`frontend/out`) is what the backend actually serves; there is no server-side rendering or API proxy in production.
- Market data flows one-way, push-based: a single background asyncio task (`MarketDataSource`) is the only writer to `PriceCache`; every reader (SSE stream, trade execution, portfolio valuation, watchlist enrichment) only reads from it. No component polls the market data source directly.
- Trades and watchlist changes have exactly one code path each (`app/services/portfolio.execute_trade`, `app/services/watchlist.add_ticker_to_watchlist`/`remove_ticker_from_watchlist`), reused identically by the manual REST routes and by the LLM chat route — the LLM never bypasses validation.
- Single-user, single-tenant: every DB row carries `user_id` defaulting to `"default"`, and there is no auth layer; multi-user support would require passing a real `user_id` through instead of adding new tables.
## Layers
- Purpose: HTTP contract only — parse/validate request via Pydantic (`app/schemas.py`), open a request-scoped DB connection, call into services, shape the response, translate domain errors (`TradeError`) to HTTP status codes.
- Location: `backend/app/api/`
- Contains: FastAPI `APIRouter`s (`portfolio.py`, `watchlist.py`, `chat.py`, `health.py`)
- Depends on: `app/deps.py` (connection context manager), `app/services/*`, `app/schemas.py`, `app/llm/*` (chat only)
- Used by: `app/main.py` (registers routers)
- Purpose: business logic — trade validation/execution, portfolio valuation with live P&L, watchlist add/remove that must touch both DB and the live market source together.
- Location: `backend/app/services/`
- Contains: plain functions taking a `sqlite3.Connection` + `PriceCache` (no FastAPI import), so they're directly callable from the chat route without going through HTTP.
- Depends on: `db` package (CRUD helpers), `app/market` (`PriceCache`, `MarketDataSource`)
- Used by: `app/api/portfolio.py`, `app/api/watchlist.py`, `app/api/chat.py`
- Purpose: produce and cache live prices, independent of any specific source; expose them over SSE.
- Location: `backend/app/market/`
- Contains: `interface.py` (ABC), `models.py` (`PriceUpdate`), `cache.py` (`PriceCache`, thread-safe), `simulator.py` (GBM), `massive_client.py` (REST polling), `factory.py` (env-based selection), `stream.py` (SSE router), `seed_prices.py` (default tickers/params)
- Depends on: nothing else in the app (self-contained, reusable subsystem — also used standalone by `backend/market_data_demo.py`)
- Used by: `app/main.py` (lifecycle), `app/services/*`, `app/api/chat.py` (context for the LLM)
- Purpose: SQLite schema, lazy initialization + seeding, and thin CRUD helpers with zero business logic.
- Location: `backend/db/`
- Contains: `connection.py` (`get_connection`, `init_db`, `DEFAULT_DB_PATH`), `schema.sql` (6 tables, all idempotent `CREATE TABLE IF NOT EXISTS`), `seed.py` (default profile + 10-ticker watchlist), `crud.py` (per-table read/write functions)
- Depends on: nothing above it
- Used by: `app/services/*` (via re-exports in `db/__init__.py`), `app/main.py` (startup init + snapshot loop), `app/db_utils.py`
- Purpose: turn a user chat message + portfolio/watchlist context into a structured `{message, trades, watchlist_changes}` reply, either via a real Cerebras/OpenRouter call or a deterministic mock.
- Location: `backend/app/llm/`
- Contains: `client.py` (real call via LiteLLM structured output), `mock.py` (rule-based mock responder), `prompts.py` (system prompt + message assembly), `schemas.py` (`ChatLLMResponse` the model must produce)
- Depends on: `litellm` (external), portfolio/watchlist context dicts passed in by the caller (no direct DB/cache access)
- Used by: `app/api/chat.py` only
- Purpose: Next.js App Router entry (`layout.tsx`, `page.tsx`), global styles.
- Location: `frontend/src/app/`
- Contains: `page.tsx` (the entire single-page workstation composition, client component), `layout.tsx`, `globals.css`
- Depends on: `frontend/src/context`, `frontend/src/hooks`, `frontend/src/components`
- Purpose: own the one long-lived side effect (SSE connection) and expose it via React context; feature hooks own REST data fetching/mutation per domain.
- Location: `frontend/src/context/PriceStreamContext.tsx`, `frontend/src/hooks/*.ts`
- Contains: `PriceStreamProvider`/`usePriceStream` (SSE, connection status, in-memory chart history buffer), `usePortfolio` (poll + trade), `useWatchlist` (poll + add/remove), `usePortfolioHistory` (snapshots for P&L chart), `usePriceFlash` (per-ticker flash animation state)
- Depends on: `frontend/src/types/api.ts` (shared TS types mirroring the backend contract), an API client expected at `frontend/src/lib/api.ts` (see Architectural Constraints)
- Used by: `frontend/src/components/**`
- Purpose: presentation, one directory per feature area.
- Location: `frontend/src/components/`
- Contains: `watchlist/` (panel, row, sparkline), `chart/` (main chart), `portfolio/` (positions table, heatmap, P&L chart), `trade/` (trade bar), `chat/` (chat panel, message bubble), plus top-level `Header.tsx`, `ConnectionDot.tsx`, `TickerTape.tsx`
- Depends on: hooks/context above, `frontend/src/types/api.ts`, `frontend/src/lib/format.ts` and `frontend/src/lib/colors.ts` (formatting/color helpers — see Architectural Constraints)
## Data Flow
### Live price stream (server push)
### Manual trade (buy/sell)
### AI chat turn
- Backend: no shared mutable state beyond `app.state.price_cache`/`app.state.market_source`/`app.state.db_path`, set once at startup. All persistent state lives in SQLite; DB connections are opened and closed per request (see Architectural Constraints).
- Frontend: no global store/reducer — `PriceStreamContext` is the only cross-cutting client state; everything else (portfolio, watchlist, chat) is local `useState` inside per-feature hooks, refreshed by polling or by explicit `refresh()` calls chained after mutations (e.g. a trade bumps both `portfolio` and `portfolio/history`).
## Key Abstractions
- Purpose: uniform lifecycle (`start`/`stop`/`add_ticker`/`remove_ticker`/`get_tickers`) so the rest of the app never knows whether prices come from the simulator or Massive.
- Examples: `backend/app/market/simulator.py` (`SimulatorDataSource`), `backend/app/market/massive_client.py` (`MassiveDataSource`)
- Pattern: Strategy pattern, selected once at startup by `backend/app/market/factory.py:create_market_data_source()` based on `MASSIVE_API_KEY`.
- Purpose: single source of truth for "the current price of ticker X", decoupled from whichever source is writing it.
- Location: `backend/app/market/cache.py`
- Pattern: thread-safe (`Lock`-guarded) in-memory dict keyed by ticker, with a monotonic `version` counter used for cheap change detection by the SSE loop.
- Purpose: the one domain exception for invalid trades, written to be human-readable as-is so it can be surfaced directly in both the REST 400 response and the chat `error` field.
- Location: `backend/app/services/portfolio.py`
- Purpose: every HTTP request (and the periodic snapshot task) opens and closes its own `sqlite3.Connection` rather than sharing one; see Architectural Constraints for why this is split from the lazy-init/seed path.
- Location: `backend/app/deps.py` (`db_conn` context manager), `backend/app/db_utils.py` (`open_conn`)
- Purpose: the frontend's single source of truth for live prices, connection status, and client-accumulated chart history; every price-dependent component reads from here instead of managing its own `EventSource`.
- Location: `frontend/src/context/PriceStreamContext.tsx`
## Entry Points
- Location: `backend/app/main.py` (`app = create_app()`)
- Triggers: `uv run uvicorn app.main:app --port 8000` (local dev) or the Dockerfile's `CMD` (production)
- Responsibilities: builds the FastAPI app, starts the market data source and the 30s portfolio-snapshot background task in its lifespan, registers all routers, mounts the static frontend export at `/` last (so it never shadows `/api/*`)
- Location: `backend/market_data_demo.py`
- Triggers: `uv run market_data_demo.py`
- Responsibilities: rich-terminal live dashboard exercising `app/market/*` directly, independent of FastAPI/DB — useful for verifying the market data subsystem in isolation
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
### Bypassing `app/services/*` from a route or the chat handler
## Error Handling
- Ticker normalization/validation (`app/schemas.normalize_ticker`) raises `ValueError`, caught at each chat-loop iteration so one bad ticker from the LLM doesn't invalidate the rest of the response.
- SSE stream: no explicit error handling needed — `asyncio.CancelledError` on client disconnect is allowed to propagate and end the generator; the browser's native `EventSource` retry (`retry: 1000` directive) handles reconnection.
- Frontend: `ApiError` (expected in the missing `frontend/src/lib/api.ts`) is the typed error hooks check for (`err instanceof ApiError`) to show a specific message vs. a generic fallback.
## Cross-Cutting Concerns
<!-- GSD:architecture-end -->

<!-- GSD:skills-start source:skills/ -->
## Project Skills

| Skill | Description | Path |
|-------|-------------|------|
| cerebras-inference | Use this to write code to call an LLM using LiteLLM and OpenRouter with the Cerebras inference provider | `.claude/skills/cerebras/SKILL.md` |
<!-- GSD:skills-end -->

<!-- GSD:workflow-start source:GSD defaults -->
## GSD Workflow Enforcement

Before using Edit, Write, or other file-changing tools, start work through a GSD command so planning artifacts and execution context stay in sync.

Use these entry points:
- `/gsd-quick` for small fixes, doc updates, and ad-hoc tasks
- `/gsd-debug` for investigation and bug fixing
- `/gsd-execute-phase` for planned phase work

Do not make direct repo edits outside a GSD workflow unless the user explicitly asks to bypass it.
<!-- GSD:workflow-end -->

<!-- GSD:profile-start -->
## Developer Profile

> Profile not yet configured. Run `/gsd-profile-user` to generate your developer profile.
> This section is managed by `generate-claude-profile` -- do not edit manually.
<!-- GSD:profile-end -->
