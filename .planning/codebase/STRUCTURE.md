# Codebase Structure

**Analysis Date:** 2026-07-27

## Implementation Status Summary

Only `backend/app/market/` (market data subsystem) and its tests are fully built. Every other directory listed in `planning/PLAN.md`'s target structure exists as an empty placeholder or is entirely absent:

| Planned directory | Status |
|---|---|
| `backend/app/market/` | **Built** — full implementation + passing tests |
| `backend/app/api/` | Empty (only `__pycache__`) |
| `backend/app/services/` | Empty (only `__pycache__`) |
| `backend/app/llm/` | Empty (only `__pycache__`) |
| `backend/db/` | Empty (only `__pycache__`) |
| `frontend/` | Empty directory, no files at all |
| `test/` | Only `node_modules/` and stale `test-results/.last-run.json`; no test specs, no `docker-compose.test.yml`, no `package.json` |
| `scripts/` | Does not exist |
| `Dockerfile` / `docker-compose.yml` | Does not exist at repo root |

`backend/tests/{api,db,llm,services}/` each contain only stale compiled `.pyc` files referencing test modules (`test_chat`, `test_routes`, `test_connection`, `test_crud`, `test_client`, `test_mock`, `test_portfolio_service`, `test_watchlist_service`) whose `.py` source is not present in the working tree — evidence of prior work that isn't currently checked in.

## Directory Layout

```
finally/
├── .claude/                     # Claude Code / GSD tooling config (agents, commands, skills, hooks)
├── .github/workflows/           # CI: claude.yml, claude-code-review.yml
├── .planning/
│   └── codebase/                # Generated codebase maps (this file lives here)
├── backend/                     # FastAPI uv project (Python) — SEE DETAIL BELOW
│   ├── app/
│   │   ├── market/              # Market data subsystem — FULLY IMPLEMENTED
│   │   ├── api/                 # REST routes — EMPTY (planned)
│   │   ├── services/            # Business logic — EMPTY (planned)
│   │   └── llm/                 # LLM chat integration — EMPTY (planned)
│   ├── db/                      # Schema/seed/migration logic — EMPTY (planned)
│   ├── tests/                   # pytest suite, mirrors app/ structure
│   ├── market_data_demo.py      # Standalone Rich terminal demo (manual run)
│   ├── pyproject.toml           # uv project manifest
│   ├── uv.lock                  # Locked dependency versions
│   └── CLAUDE.md                # Backend-specific dev guide (market data API reference)
├── frontend/                    # Next.js TypeScript project — EMPTY, not started
├── planning/                    # Project-wide agent documentation (source of truth)
│   ├── PLAN.md                  # Full project specification
│   ├── MARKET_DATA_SUMMARY.md   # Summary of completed market data work
│   └── archive/                 # Historical design docs for market data
├── test/                        # Playwright E2E scaffold — only node_modules present
├── db/                          # Runtime SQLite volume mount point
│   └── finally.db               # Existing DB file (81KB) — no schema code produces it currently
├── CLAUDE.md                    # Root project instructions (points to planning/PLAN.md)
├── README.md                    # Project overview, quick start (aspirational — Docker build not yet possible)
├── LICENSE
└── .env                         # Gitignored; OPENROUTER_API_KEY etc. (contents not read/quoted)
```

## Directory Purposes

**`backend/app/market/`:**
- Purpose: Live/simulated price generation, thread-safe caching, and SSE delivery. The one fully working vertical slice of the system.
- Contains: Abstract interface (`interface.py`), two `MarketDataSource` implementations (`simulator.py`, `massive_client.py`), factory (`factory.py`), cache (`cache.py`), dataclasses (`models.py`), SSE router factory (`stream.py`), static seed data (`seed_prices.py`), and `__init__.py` re-exporting the public API.
- Key files: `backend/app/market/__init__.py` (defines the public surface: `PriceCache`, `PriceUpdate`, `MarketDataSource`, `create_market_data_source`, `create_stream_router`).

**`backend/app/api/`, `backend/app/services/`, `backend/app/llm/`:**
- Purpose (per PLAN.md): REST endpoints, portfolio/watchlist business logic, and LLM chat integration respectively.
- Contains: Currently nothing but `__pycache__`. No `__init__.py`, no source files.
- This is where the bulk of remaining backend work belongs.

**`backend/db/`:**
- Purpose (per PLAN.md §7): SQLite schema SQL, lazy initialization on first request, seed data (default user + 10-ticker watchlist).
- Contains: Currently nothing but `__pycache__`.

**`backend/tests/`:**
- Purpose: pytest suite, mirrors `backend/app/` package structure 1:1.
- Contains: `backend/tests/market/` fully populated (`test_cache.py`, `test_factory.py`, `test_massive.py`, `test_models.py`, `test_simulator.py`, `test_simulator_source.py`) plus shared `conftest.py`. `backend/tests/{api,db,llm,services}/` are effectively empty (source deleted, only stale bytecode remains).
- Key files: `backend/tests/conftest.py` (shared fixtures).

**`frontend/`:**
- Purpose (per PLAN.md §10): Next.js static-export SPA — watchlist grid, sparklines, main chart, heatmap, P&L chart, positions table, trade bar, AI chat panel, Tailwind dark theme.
- Contains: Nothing. Directory is empty — no `package.json`, no `next.config`, no `src/`.

**`planning/`:**
- Purpose: Shared contract/documentation for the multi-agent build process.
- Contains: `PLAN.md` (full spec — canonical reference for anything not yet built), `MARKET_DATA_SUMMARY.md` (summary of the completed market data component), `archive/` (design docs: `MARKET_DATA_DESIGN.md`, `MARKET_DATA_REVIEW.md`, `MARKET_INTERFACE.md`, `MARKET_SIMULATOR.md`, `MASSIVE_API.md`).

**`test/`:**
- Purpose (per PLAN.md §12): Playwright E2E tests plus `docker-compose.test.yml` to spin up app + Playwright containers.
- Contains: Only `node_modules/` (dependencies installed) and `test-results/.last-run.json` (stale run artifact). No spec files, no `package.json`, no compose file present in the repo yet.

**`db/`:**
- Purpose: Docker volume mount target for the SQLite database at runtime (maps to `/app/db` in the container per PLAN.md §11).
- Contains: `finally.db` (81KB) already present, despite no schema/init code existing yet in `backend/db/` — likely a leftover artifact from earlier (reverted) work. Treat with caution; don't assume its schema matches PLAN.md §7 without inspecting it directly.

**`.claude/`:**
- Purpose: Claude Code / GSD (Get Shit Done) tooling — agent definitions, slash commands, skills (including `cerebras` skill referenced by PLAN.md §9 for LLM integration), hooks, install state.
- Not part of the application runtime; supports the AI-agent-driven development workflow itself.

## Key File Locations

**Entry Points:**
- `backend/market_data_demo.py`: Manual terminal demo of the market simulator (run via `uv run market_data_demo.py`). Not a server entry point.
- No FastAPI app entry point exists yet. When created, expect it at `backend/app/main.py` or `backend/app/app.py` per convention implied by `pyproject.toml`'s `[tool.hatch.build.targets.wheel] packages = ["app"]`.

**Configuration:**
- `backend/pyproject.toml`: Python project manifest — dependencies (`fastapi`, `uvicorn[standard]`, `numpy`, `massive`, `rich`), dev deps (`pytest`, `pytest-asyncio`, `pytest-cov`, `ruff`), ruff/pytest/coverage config.
- `backend/uv.lock`: Locked dependency graph.
- `.env` (gitignored, root): Runtime environment variables (`OPENROUTER_API_KEY`, `MASSIVE_API_KEY`, `LLM_MOCK`) — existence only noted, contents not read.
- `CLAUDE.md` (root): Points agents to `planning/PLAN.md` as the canonical spec.
- `backend/CLAUDE.md`: Backend-specific quick reference — market data public API, test/lint commands, demo command.

**Core Logic:**
- `backend/app/market/simulator.py`: GBM price simulation math and `SimulatorDataSource`.
- `backend/app/market/massive_client.py`: Real market data via Massive (Polygon.io) REST polling.
- `backend/app/market/cache.py`: Thread-safe shared price cache — the integration point between data sources and any future consumer (SSE, portfolio valuation, trade execution).
- `backend/app/market/stream.py`: SSE endpoint factory (`GET /api/stream/prices`).

**Testing:**
- `backend/tests/market/`: Full test coverage for the market module (mirrors source file names with `test_` prefix).
- `backend/tests/conftest.py`: Shared pytest fixtures.
- Run via `uv run --extra dev pytest -v` from `backend/` (see `backend/CLAUDE.md`).

## Naming Conventions

**Files:**
- Python: `snake_case.py` throughout (`seed_prices.py`, `massive_client.py`, `market_data_demo.py`).
- Test files: `test_<module_under_test>.py`, one test file per source module, in a mirrored subdirectory (`backend/app/market/simulator.py` → `backend/tests/market/test_simulator.py`).
- Some modules get an extra behavior-focused test file alongside the mirror (e.g. `test_simulator.py` for `GBMSimulator` math plus `test_simulator_source.py` for `SimulatorDataSource` lifecycle) — when a source file has two responsibilities (pure logic class + async wrapper class), consider splitting tests the same way.

**Directories:**
- Python package directories use `snake_case` and always contain `__init__.py` that re-exports the intended public API (see `backend/app/market/__init__.py`'s explicit `__all__`) — internal modules (`cache.py`, `models.py`, etc.) are implementation details; other packages should import from the package root (`from app.market import PriceCache`), not from submodules directly.
- Documentation directories in `planning/` use `UPPER_SNAKE_CASE.md` for individual docs (`PLAN.md`, `MARKET_DATA_SUMMARY.md`) and lowercase for grouping directories (`archive/`).

**Classes:**
- `PascalCase`, suffix indicates role: `*DataSource` for `MarketDataSource` implementations (`SimulatorDataSource`, `MassiveDataSource`), `*Cache` for stores (`PriceCache`), `*Update` for immutable snapshots (`PriceUpdate`).

**Functions:**
- `snake_case`, factory functions prefixed `create_` (`create_market_data_source`, `create_stream_router`) — this is the established convention for any future factory (e.g. a future `create_app()` or `create_portfolio_router()` should follow suit).

## Where to Add New Code

**New REST API route (e.g. `/api/portfolio`, `/api/watchlist`, `/api/chat`, `/api/health` from PLAN.md §8):**
- Implementation: `backend/app/api/<resource>.py` (e.g. `backend/app/api/portfolio.py`), following the `create_stream_router(...)` factory pattern already established in `backend/app/market/stream.py` — a function that takes shared dependencies (cache, db connection) and returns a configured `APIRouter`.
- Tests: `backend/tests/api/test_<resource>.py`.

**New business logic (trade execution, P&L calc, watchlist mutation):**
- Implementation: `backend/app/services/<domain>_service.py` (e.g. `backend/app/services/portfolio_service.py`, `backend/app/services/watchlist_service.py` — names implied by stale test bytecode `test_portfolio_service`, `test_watchlist_service`).
- Tests: `backend/tests/services/test_<domain>_service.py`.

**Database schema/access:**
- Schema + lazy-init logic: `backend/db/schema.py` or `backend/db/init.py` (naming implied by stale test bytecode `test_connection`, `test_crud` — suggests a `connection.py` module and CRUD helpers).
- Tests: `backend/tests/db/test_connection.py`, `backend/tests/db/test_crud.py`.

**LLM chat integration:**
- Implementation: `backend/app/llm/client.py` (LiteLLM→OpenRouter call + structured output parsing) and a mock-mode module (naming implied by stale test bytecode `test_client`, `test_mock`), using the `cerebras-inference` skill per PLAN.md §9. Check `.claude/skills/cerebras/` for the skill reference before implementing.
- Tests: `backend/tests/llm/test_client.py`, `backend/tests/llm/test_mock.py`.

**New market data feature (additional data source, new cache method):**
- Follow the existing pattern exactly: add methods to `MarketDataSource` ABC (`backend/app/market/interface.py`) first, implement in both `SimulatorDataSource` and `MassiveDataSource`, add corresponding cache methods to `PriceCache` if needed (`backend/app/market/cache.py`), export from `backend/app/market/__init__.py`.
- Tests: `backend/tests/market/test_<module>.py`.

**Frontend (not started):**
- Scaffold a fresh Next.js TypeScript project at `frontend/` with `output: 'export'` static export mode, Tailwind CSS, per PLAN.md §10-11. No existing conventions to follow yet — this is greenfield.

**FastAPI app wiring (highest priority missing piece):**
- Create `backend/app/main.py` (or equivalent) that: constructs a shared `PriceCache`, calls `create_market_data_source(cache)` and `await source.start(default_tickers)` on startup, mounts `create_stream_router(cache)` plus future `api/` routers, serves the frontend static export from `/`, and initializes the DB lazily. Use FastAPI lifespan events for startup/shutdown of the background market data task (`await source.stop()` on shutdown).

## Special Directories

**`db/`:**
- Purpose: Runtime SQLite volume mount (maps to `/app/db` in Docker per PLAN.md §11).
- Generated: Yes (`finally.db` is produced by backend DB-init code at runtime).
- Committed: No — `finally.db` should be gitignored (verify `.gitignore` covers `db/*.db`); the `db/` directory itself is kept via a `.gitkeep` per PLAN.md's intended structure.

**`.claude/`, `.github/`:**
- Purpose: Tooling/CI configuration, not application code.
- Generated: Partially (`.claude/gsd-*` state files are tool-managed).
- Committed: Yes (agent/workflow config is checked in).

**`backend/.venv/`, `backend/.pytest_cache/`, `backend/.ruff_cache/`, `**/__pycache__/`:**
- Purpose: Python virtualenv and tool caches.
- Generated: Yes.
- Committed: No (should be gitignored).

**`test/node_modules/`:**
- Purpose: Playwright/JS dependencies for E2E testing, installed ahead of actual test specs being written.
- Generated: Yes.
- Committed: No.

---

*Structure analysis: 2026-07-27*
