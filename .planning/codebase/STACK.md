# Technology Stack

**Analysis Date:** 2026-07-27

## Current Implementation State

This repository is a capstone project built incrementally by coding agents. On the current branch (`finally-gsd`), only the **backend market-data subsystem** (`backend/app/market/`) is implemented and tested. The frontend, database layer, API routes, LLM integration, and Docker/deployment tooling described in `planning/PLAN.md` are **specified but not yet present as source files** in this checkout:

- `frontend/` exists as an empty directory (no `package.json`, no source) — Next.js/TypeScript frontend is planned but not built on this branch.
- `backend/app/api/`, `backend/app/llm/`, `backend/app/services/`, `backend/db/` are empty directories containing only stale `__pycache__/*.pyc` artifacts (compiled from `chat.py`, `health.py`, `portfolio.py`, `watchlist.py`, `client.py`, `mock.py`, `prompts.py`, `schemas.py`, `connection.py`, `crud.py`, `seed.py`) — these modules existed at some point (likely on another branch/history) but have no corresponding `.py` source in this working tree.
- No root `Dockerfile`, `docker-compose.yml`, or `scripts/` directory currently exists, despite being specified in `planning/PLAN.md`.
- `test/` contains only `node_modules/` (Playwright installed locally) and `test-results/`; no Playwright config or spec files are tracked in git.

This document describes the stack for what **is** currently implemented (backend market data) plus the stack **specified** for the rest of the platform per `planning/PLAN.md`, clearly labeled.

## Languages

**Primary (implemented):**
- Python 3.12+ (`requires-python = ">=3.12"` in `backend/pyproject.toml`) — backend, market data subsystem, tests, demo script

**Planned (per `planning/PLAN.md`, not yet present in this checkout):**
- TypeScript — frontend (Next.js, static export)

## Runtime

**Environment:**
- Python 3.12+ (backend); resolved lockfile targets CPython (compiled `.pyc` artifacts observed for `cpython-314`, indicating local dev environment ran Python 3.14, but the project constraint is `>=3.12`)
- No `.python-version` file present in `backend/`

**Package Manager:**
- `uv` (Python) — `backend/pyproject.toml` + `backend/uv.lock` (lockfile present and committed)
- No frontend package manager files present in this checkout (`frontend/package.json` absent)

## Frameworks

**Core (implemented):**
- FastAPI `0.128.7` (resolved via `backend/uv.lock`; `>=0.115.0` constraint) — REST API and SSE streaming framework
- Uvicorn `0.40.0` (`uvicorn[standard]>=0.32.0`) — ASGI server

**Core (planned, per `planning/PLAN.md`):**
- Next.js (TypeScript, `output: 'export'` static export) — frontend framework
- Tailwind CSS — frontend styling

**Testing:**
- pytest `>=8.3.0` — backend test runner, configured in `backend/pyproject.toml` (`testpaths = ["tests"]`, `asyncio_mode = "auto"`)
- pytest-asyncio `>=0.24.0` — async test support
- pytest-cov `>=5.0.0` — coverage reporting (`[tool.coverage.run] source = ["app"]`)
- Playwright — E2E testing framework, planned for `test/`; only `node_modules` currently installed locally, no tracked config/specs

**Build/Dev:**
- ruff `>=0.7.0` — linting (`backend/pyproject.toml` `[tool.ruff]`: line-length 100, target py312, rules `E, F, I, N, W`, `E501` ignored)
- hatchling — Python build backend (`[build-system]` in `backend/pyproject.toml`)

## Key Dependencies

**Critical (implemented, `backend/pyproject.toml`):**
- `fastapi>=0.115.0` — web framework, REST + SSE
- `uvicorn[standard]>=0.32.0` — ASGI server
- `numpy>=2.0.0` (resolved `2.4.2`) — geometric Brownian motion math, Cholesky decomposition for correlated price simulation (`backend/app/market/simulator.py`)
- `massive>=1.0.0` (resolved `2.2.0`) — Polygon.io "Massive" REST API client, used by `backend/app/market/massive_client.py` for optional real market data
- `rich>=13.0.0` (resolved `14.3.2`) — terminal UI for `backend/market_data_demo.py` live dashboard

**Planned but not yet in `backend/pyproject.toml` dependency list:**
- LiteLLM — LLM gateway to OpenRouter (per `planning/PLAN.md` §9); no `app/llm/` source present, only stale `.pyc` files for `client.py`, `mock.py`, `prompts.py`, `schemas.py`
- SQLite driver / ORM — no `app/db` or `backend/db` source present; only stale `.pyc` for `connection.py`, `crud.py`, `seed.py`

## Configuration

**Environment:**
- `.env` file at project root (gitignored via `.gitignore` line `.env`), read by the backend
- Existence confirmed; contains `OPENROUTER_API_KEY` (value not read — see forbidden files policy)
- No `.env.example` file currently present in the repo (referenced in `README.md` Quick Start but not tracked)
- Env-driven behavior per `planning/PLAN.md`:
  - `MASSIVE_API_KEY` — if set and non-empty, `backend/app/market/factory.py` selects `MassiveDataSource`; otherwise defaults to `SimulatorDataSource`
  - `LLM_MOCK` — planned flag for deterministic mock LLM responses (not yet implemented, no `app/llm` source)

**Build:**
- `backend/pyproject.toml` — Python project manifest, dependency groups, ruff/pytest/coverage config
- `backend/uv.lock` — locked dependency versions (uv package manager)
- No frontend build config present (`next.config.js`, `tsconfig.json`, `tailwind.config.js` absent — frontend directory is empty)
- No root `Dockerfile` present despite being specified in `planning/PLAN.md` §11 (multi-stage Node → Python build)

## Platform Requirements

**Development:**
- Python 3.12+ with `uv` installed
- Backend setup: `cd backend && uv sync --extra dev` (per `backend/CLAUDE.md`)
- Run tests: `uv run --extra dev pytest -v`
- Run lint: `uv run --extra dev ruff check app/ tests/`
- Run demo: `uv run market_data_demo.py`

**Production (specified, not yet built):**
- Single Docker container, port 8000, multi-stage build (Node 20 slim → Python 3.12 slim), per `planning/PLAN.md` §11
- SQLite database volume-mounted at `db/finally.db` (top-level `db/` directory exists with only a `.gitkeep`-style empty state currently, per `planning/PLAN.md` §4)
- Deployment target: any container platform (AWS App Runner, Render) per `planning/PLAN.md` §11 — not yet implemented

---

*Stack analysis: 2026-07-27*
