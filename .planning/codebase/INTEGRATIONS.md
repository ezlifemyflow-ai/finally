# External Integrations

**Analysis Date:** 2026-07-27

## Implementation Status Note

Only the market-data integration (Massive/Polygon.io) is implemented in this checkout, in `backend/app/market/massive_client.py`. The LLM integration (OpenRouter/Cerebras via LiteLLM) and database layer are specified in `planning/PLAN.md` but have no corresponding source files in `backend/app/llm/` or `backend/db/` on this branch (those directories contain only stale compiled `.pyc` artifacts, no `.py` sources). Sections below are marked **[Implemented]** or **[Planned — not yet built]** accordingly.

## APIs & External Services

**Market Data — [Implemented]:**
- Massive (Polygon.io) REST API — `backend/app/market/massive_client.py`
  - SDK/Client: `massive` PyPI package (resolved version `2.2.0`), class `massive.RESTClient`
  - Auth: `MASSIVE_API_KEY` environment variable (optional — absence triggers fallback to built-in simulator)
  - Endpoint used: `GET /v2/snapshot/locale/us/markets/stocks/tickers` via `RESTClient.get_snapshot_all(market_type=SnapshotMarketType.STOCKS, tickers=[...])`
  - Polling model: REST polling on a timer (default `poll_interval=15.0` seconds), not streaming/websocket
  - Selection logic: `backend/app/market/factory.py` — `create_market_data_source()` reads `MASSIVE_API_KEY`; if set and non-empty, returns `MassiveDataSource`, else returns `SimulatorDataSource` (no external calls, in-process GBM simulation in `backend/app/market/simulator.py`)
  - Error handling: broad `except Exception` around each poll cycle in `_poll_once()` (`backend/app/market/massive_client.py:118`), logs and retries next interval rather than crashing; common failure modes noted in comments: 401 (bad key), 429 (rate limit), network errors
  - Sync-to-async bridge: `massive.RESTClient` is synchronous; calls are wrapped in `asyncio.to_thread()` to avoid blocking the event loop

**LLM Chat Assistant — [Planned — not yet built]:**
- Per `planning/PLAN.md` §9: LiteLLM → OpenRouter, targeting model `openrouter/openai/gpt-oss-120b` with Cerebras as inference provider, using structured outputs
- No `backend/app/llm/*.py` source exists in this checkout; only stale compiled artifacts (`client.cpython-314.pyc`, `mock.cpython-314.pyc`, `prompts.cpython-314.pyc`, `schemas.cpython-314.pyc`) in `backend/app/llm/__pycache__/`
- Auth (planned): `OPENROUTER_API_KEY` environment variable — present in project-root `.env` (existence confirmed, value not inspected)
- `LLM_MOCK=true` env var planned to enable deterministic mock responses for testing (no mock implementation currently present)

## Data Storage

**Databases — [Planned — not yet built]:**
- SQLite, single file `db/finally.db`, per `planning/PLAN.md` §7
- Lazy initialization design: backend creates schema/seeds data on first request if the file is missing/empty
- Planned tables: `users_profile`, `watchlist`, `positions`, `trades`, `portfolio_snapshots`, `chat_messages`
- No `backend/db/*.py` source exists in this checkout; only stale compiled artifacts (`connection.cpython-314.pyc`, `crud.cpython-314.pyc`, `seed.cpython-314.pyc`) in `backend/db/__pycache__/`
- Top-level `db/` directory exists as the intended Docker volume mount target (per `planning/PLAN.md` §4/§11) but contains no active database file inspected in this analysis

**In-Memory Cache — [Implemented]:**
- `PriceCache` (`backend/app/market/cache.py`) — thread-safe, in-process store of latest/previous price + timestamp per ticker, with a monotonic `version` counter used by the SSE stream to detect changes
- Not persisted; rebuilt on process start via `MarketDataSource.start(tickers)`

**File Storage:**
- Local filesystem only (SQLite file); no object storage integration detected

**Caching:**
- No external cache service (e.g., Redis) detected; only the in-process `PriceCache`

## Authentication & Identity

**Auth Provider:**
- None. Per `planning/PLAN.md` §1/§7, this is explicitly a single-user, no-login application. All planned database tables carry a hardcoded `user_id` defaulting to `"default"` for future multi-user extensibility, but no auth mechanism is implemented or planned for the current scope.

## Monitoring & Observability

**Error Tracking:**
- None detected (no Sentry/Bugsnag/etc.)

**Logs:**
- Standard library `logging` module used throughout `backend/app/market/` (e.g., `logger = logging.getLogger(__name__)` in `massive_client.py`, `factory.py`, `stream.py`)
- No structured/external log aggregation detected

## CI/CD & Deployment

**Hosting:**
- Not yet deployed; per `planning/PLAN.md` §11, target is a single Docker container (multi-stage Node → Python build) runnable via `docker run`, with optional cloud deployment to AWS App Runner or Render as a stretch goal
- No `Dockerfile` currently present in this checkout

**CI Pipeline:**
- GitHub Actions workflows present but scoped to Claude Code automation, not app CI/CD:
  - `.github/workflows/claude.yml` — triggers Claude Code on `@claude` mentions in issues/PR comments/reviews; uses `anthropics/claude-code-action@v1`, secret `CLAUDE_CODE_OAUTH_TOKEN`
  - `.github/workflows/claude-code-review.yml` — (present, not read in detail; companion Claude review automation)
- No test/build/deploy pipeline (e.g., running pytest or Playwright on push) detected in `.github/workflows/`

## Environment Configuration

**Required env vars (per `planning/PLAN.md` and current `.env`):**
- `OPENROUTER_API_KEY` — required for AI chat (planned feature; not yet consumed by any implemented code)
- `MASSIVE_API_KEY` — optional; consumed today by `backend/app/market/factory.py` to select real market data over the simulator
- `LLM_MOCK` — optional, planned flag for deterministic test-mode LLM responses (not yet implemented)

**Secrets location:**
- Project-root `.env` file (gitignored via `.gitignore`); confirmed to exist with at least the key name `OPENROUTER_API_KEY` (value not read per policy)
- No `.env.example` currently tracked in the repo, despite being referenced in `README.md`'s Quick Start (`cp .env.example .env`)

## Webhooks & Callbacks

**Incoming:**
- None. Market data uses REST polling (Massive) or in-process simulation, not push/webhook delivery.

**Outgoing:**
- None detected.

---

*Integration audit: 2026-07-27*
