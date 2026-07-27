# Technology Stack

**Analysis Date:** 2026-07-27

## Languages

**Primary:**
- Python 3.12+ (`backend/pyproject.toml` — `requires-python = ">=3.12"`) — FastAPI backend, market data simulation, LLM integration, SQLite persistence
- TypeScript 5.7 (`frontend/tsconfig.json`, strict mode) — Next.js frontend, all React components and hooks

**Secondary:**
- SQL (SQLite dialect) — `backend/db/schema.sql`, embedded query strings in `backend/db/crud.py`
- Bash / PowerShell — `scripts/start_mac.sh`, `scripts/stop_mac.sh`, `scripts/start_windows.ps1`, `scripts/stop_windows.ps1`
- Dockerfile syntax (`# syntax=docker/dockerfile:1`) — `Dockerfile`

## Runtime

**Environment:**
- Python 3.12 (container base image: `python:3.12-slim`, see `Dockerfile`)
- Node.js 20 (container build stage only: `node:20-slim`, see `Dockerfile`) — frontend is built to a static export and Node is not present in the runtime image
- No `.nvmrc` or `.python-version` file present; version pinning is via `pyproject.toml` (`requires-python`) and the Dockerfile base images only

**Package Manager:**
- Backend: `uv` (Python project manager) — `backend/pyproject.toml` + `backend/uv.lock` (lockfile present, committed)
- Frontend: `npm` — `frontend/package.json` + `frontend/package-lock.json` (lockfile present, committed)
- E2E tests: `npm` — `test/package.json` + `test/package-lock.json` (separate Node project, not part of the Docker image)

## Frameworks

**Core:**
- FastAPI `>=0.115.0` (`backend/pyproject.toml`) — REST API + SSE streaming, entry point `backend/app/main.py` (`create_app()` factory, `app = create_app()`)
- Uvicorn `>=0.32.0` (`[standard]` extras) — ASGI server, `CMD ["uv", "run", "uvicorn", "app.main:app", ...]` in `Dockerfile`
- Next.js `15.5.21` (App Router) — `frontend/src/app/layout.tsx`, `frontend/src/app/page.tsx`; configured for **static export** (`output: "export"` in `frontend/next.config.js`) so FastAPI can serve it as static files
- React `^19.2.0` / React DOM `^19.2.0`

**Testing:**
- Backend: pytest `>=8.3.0`, pytest-asyncio `>=0.24.0` (auto mode, function-scoped event loop), pytest-cov `>=5.0.0` — configured in `backend/pyproject.toml` (`[tool.pytest.ini_options]`, `[tool.coverage.*]`); tests in `backend/tests/`
- Frontend: Vitest `^2.1.8` with jsdom environment (`frontend/vitest.config.ts`), `@testing-library/react` `^16.1.0`, `@testing-library/jest-dom` `^6.6.3`, `@testing-library/user-event` `^14.5.2`; component/hook tests co-located as `*.test.tsx`/`*.test.ts` under `frontend/src/`
- E2E: Playwright (`@playwright/test`, `mcr.microsoft.com/playwright:v1.48.0-jammy` image) — `test/playwright.config.ts`, specs in `test/tests/*.spec.ts`, driven by `test/docker-compose.test.yml`

**Build/Dev:**
- Ruff `>=0.7.0` — Python lint (`backend/pyproject.toml` `[tool.ruff]`: line-length 100, target py312, rule set `E,F,I,N,W`, `E501` ignored)
- Next.js CLI (`next dev` / `next build` / `next lint`) — `frontend/package.json` scripts
- Tailwind CSS `^3.4.19` + PostCSS `^8.4.49` + Autoprefixer `^10.4.20` — `frontend/tailwind.config.js`, `frontend/postcss.config.js`, custom dark theme colors (`#0d1117` background family, accent yellow `#ecad0a`, blue `#209dd7`, purple `#753991`)
- Hatchling — Python build backend (`backend/pyproject.toml` `[build-system]`)

## Key Dependencies

**Critical:**
- `litellm` `>=1.55.0,<1.92` (`backend/pyproject.toml`) — LLM call abstraction, routes to OpenRouter/Cerebras; pinned below 1.92 because 1.92+ ships a Rust extension with no prebuilt Windows wheel (comment in `pyproject.toml`)
- `massive` `>=1.0.0` — Polygon.io "Massive" REST client SDK, used by `backend/app/market/massive_client.py` for optional real market data
- `numpy` `>=2.0.0` — used by the GBM price simulator (`backend/app/market/simulator.py`)
- `recharts` `^3.10.0` — canvas/SVG charting library for the P&L chart, main chart, sparklines, and portfolio heatmap (`frontend/src/components/chart/MainChart.tsx`, `frontend/src/components/portfolio/PnlChart.tsx`, `frontend/src/components/portfolio/PortfolioHeatmap.tsx`, `frontend/src/components/watchlist/Sparkline.tsx`)

**Infrastructure:**
- `rich` `>=13.0.0` — terminal dashboard rendering for the standalone demo script (`backend/market_data_demo.py`), not used by the API server
- `httpx` `>=0.27.0` (dev extra) — used by FastAPI's `TestClient` in backend tests

## Configuration

**Environment:**
- `.env` at repo root (gitignored; `.env.example` committed) — read via Docker `--env-file .env` or `env_file: .env` in `docker-compose.yml`
- Variables: `OPENROUTER_API_KEY` (required for real LLM calls), `MASSIVE_API_KEY` (optional — presence switches market data source), `LLM_MOCK` (optional, `"true"` enables deterministic mock chat responses)
- Backend code reads env vars directly via `os.environ` (e.g., `backend/app/market/factory.py`, `backend/app/api/chat.py::_llm_mock_enabled()`) — no `.env`-loading library (e.g. `python-dotenv`) is used in-process; the process environment is expected to already be populated by Docker/shell

**Build:**
- `backend/pyproject.toml` — Python project + dependency manifest, ruff/pytest/coverage config
- `frontend/next.config.js` — static export config, dev-only `/api/*` rewrite proxy to `http://localhost:8000`
- `frontend/tsconfig.json` — strict TypeScript, `@/*` path alias to `frontend/src/*`
- `frontend/tailwind.config.js`, `frontend/postcss.config.js` — styling pipeline
- `frontend/vitest.config.ts` — unit test runner config (jsdom, setup file `frontend/src/test/setup.ts`)
- `test/playwright.config.ts` — E2E runner config

## Platform Requirements

**Development:**
- Python 3.12+ with `uv` installed (`cd backend && uv sync --extra dev`)
- Node.js (version compatible with Next.js 15 / React 19; no explicit `.nvmrc` pin) with `npm` for the frontend and for `test/`
- Docker + Docker Compose for full-stack local runs and E2E tests

**Production:**
- Single Docker container, multi-stage build (`Dockerfile`): Stage 1 `node:20-slim` builds the Next.js static export; Stage 2 `python:3.12-slim` installs backend deps via `uv sync --frozen --no-editable` and serves both the API and the static frontend on port 8000
- Runs as a non-root user (`finally`) inside the container
- Persistent state via a named Docker volume `finally-data` mounted at `/app/db` (SQLite file `finally.db`)
- Designed for deployment to any container platform (AWS App Runner, Render, etc. per `planning/PLAN.md`); no cloud-specific IaC is present in the repo beyond the Dockerfile/compose files

---

*Stack analysis: 2026-07-27*
