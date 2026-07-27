# External Integrations

**Analysis Date:** 2026-07-27

## APIs & External Services

**AI / LLM:**
- OpenRouter (routing to Cerebras inference) — used for the AI trading-assistant chat
  - SDK/Client: `litellm` (`backend/app/llm/client.py`, function `call_llm()`)
  - Model: `openrouter/openai/gpt-oss-120b`
  - Provider pinning: `extra_body={"provider": {"order": ["cerebras"]}}` forces Cerebras as the inference backend for speed
  - Structured output: `response_format=ChatLLMResponse` (Pydantic model, `backend/app/llm/schemas.py`) — LiteLLM enforces the model returns JSON matching this schema
  - Auth: `OPENROUTER_API_KEY` environment variable (read implicitly by `litellm`/OpenRouter integration; not read directly in `client.py`)
  - Failure handling: any network/provider error or schema-validation failure raises `LLMResponseError` (`backend/app/llm/client.py`), caught in `backend/app/api/chat.py` and converted to a canned fallback message — the endpoint never 500s
  - Mock mode: `LLM_MOCK=true` bypasses this integration entirely via `backend/app/llm/mock.py::build_mock_response()` (deterministic, rule-based ticker/action detection, no network call) — used for CI/E2E and local dev without a key

**Market Data:**
- Massive (Polygon.io) REST API — optional real-time(ish) stock market data, alternative to the built-in simulator
  - SDK/Client: `massive` Python package (`RESTClient`, `massive.rest.models.SnapshotMarketType`), used in `backend/app/market/massive_client.py`
  - Endpoint semantics: polls `GET /v2/snapshot/locale/us/markets/stocks/tickers` (via `RESTClient.get_snapshot_all(market_type=SnapshotMarketType.STOCKS, tickers=...)`), a single batched snapshot call per poll cycle rather than one call per ticker
  - Auth: `MASSIVE_API_KEY` environment variable
  - Poll interval: 15 seconds (default, tuned for the free tier's 5 req/min limit); the synchronous SDK call is offloaded to a thread via `asyncio.to_thread` to avoid blocking the event loop
  - Selection logic: `backend/app/market/factory.py::create_market_data_source()` — if `MASSIVE_API_KEY` is set and non-empty, `MassiveDataSource` is used; otherwise the in-process `SimulatorDataSource` (GBM-based, no external calls) is used. Both implement the shared `MarketDataSource` abstract interface (`backend/app/market/interface.py`)
  - No integration in this codebase is "on" by default — the simulator is the default data source

## Data Storage

**Databases:**
- SQLite — the only database in the system
  - File: `db/finally.db` at the repo root, resolved via `backend/db/connection.py::DEFAULT_DB_PATH` (walks up from `backend/db/connection.py` to the repo root, so path resolution is independent of process cwd)
  - Client: Python stdlib `sqlite3` (no ORM) — connections configured with `row_factory = sqlite3.Row`, `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL` (file-backed only), `PRAGMA busy_timeout = 5000`
  - Schema: `backend/db/schema.sql` (idempotent `CREATE TABLE IF NOT EXISTS` statements) — tables: `users_profile`, `watchlist`, `positions`, `trades`, `portfolio_snapshots`, `chat_messages`
  - Lazy initialization + seeding: `backend/db/connection.py::get_connection()` creates schema and seeds default data (`backend/db/seed.py`) on every call if missing; `init_db()` is called once at FastAPI startup (`backend/app/main.py` lifespan) as an explicit fail-fast step
  - Connection-per-request pattern: route handlers use `app/deps.py::db_conn()` → `app/db_utils.py::open_conn()` (plain `sqlite3.connect()`, no seeding) rather than `get_connection()`, to avoid re-seeding deleted default watchlist tickers (documented gotcha in `backend/CLAUDE.md`)
  - No connection pooling library; SQLite accessed directly per request/background task

**File Storage:**
- Local filesystem only — the SQLite file itself (Docker named volume `finally-data` → `/app/db`); no object storage (S3, etc.) integration present

**Caching:**
- In-process only — `backend/app/market/cache.py::PriceCache`, a thread-safe in-memory dict of latest prices per ticker with a monotonic `version` counter for SSE change detection. Not a distributed cache (no Redis/Memcached); state is lost on process restart and is not shared across multiple instances (single-container, single-user design)

## Authentication & Identity

**Auth Provider:**
- None — the application has no login/signup flow (per `planning/PLAN.md` §2, "No login, no signup")
- All data is scoped by a hardcoded `user_id="default"` column on every table, forward-compatible with future multi-user support but not currently enforced or exposed via any auth mechanism
- No session cookies, JWTs, or API keys are used to authenticate end users of the app itself

## Monitoring & Observability

**Error Tracking:**
- None — no Sentry/error-tracking SDK integration found in either `backend/pyproject.toml` or `frontend/package.json`

**Logs:**
- Backend: Python stdlib `logging` module used throughout (`logger = logging.getLogger(__name__)` pattern, e.g. `backend/app/main.py`, `backend/app/market/massive_client.py`, `backend/app/llm/client.py`, `backend/app/api/chat.py`) — no structured logging framework or external log shipping configured
- Frontend: no dedicated logging library; browser console only

## CI/CD & Deployment

**Hosting:**
- No cloud-specific deployment configuration is committed (e.g., no Terraform in a `deploy/` directory yet, though `planning/PLAN.md` §11 mentions this as a stretch goal for AWS App Runner/Render)
- Deployment target is a generic Docker container runnable via `docker run` / `docker-compose.yml` (`Dockerfile`, `docker-compose.yml`)

**CI Pipeline:**
- GitHub Actions — `.github/workflows/claude.yml` and `.github/workflows/claude-code-review.yml` integrate the `anthropics/claude-code-action@v1` GitHub Action, triggered by `@claude` mentions in issues/PR comments/reviews. This automates AI-assisted code review/development, not build/test/deploy — there is no separate CI workflow that runs pytest/vitest/playwright on push or PR in `.github/workflows/`
- Auth for the Claude Code Action: `secrets.CLAUDE_CODE_OAUTH_TOKEN` (GitHub Actions secret)
- E2E tests are run manually/locally via `test/docker-compose.test.yml` (`docker compose -f test/docker-compose.test.yml up --build --abort-on-container-exit --exit-code-from playwright`), not wired into GitHub Actions

## Environment Configuration

**Required env vars:**
- `OPENROUTER_API_KEY` — required for real (non-mocked) AI chat calls via LiteLLM/OpenRouter/Cerebras

**Optional env vars:**
- `MASSIVE_API_KEY` — enables real market data via the Massive/Polygon.io REST API; absent/empty falls back to the built-in GBM simulator
- `LLM_MOCK` — `"true"` enables deterministic mock LLM responses (`backend/app/llm/mock.py`), used by default in E2E tests (`test/docker-compose.test.yml` sets `LLM_MOCK=true` and `OPENROUTER_API_KEY=unused-in-mock-mode`)

**Secrets location:**
- `.env` file at the repo root (gitignored — confirmed present locally but its contents were not read; `.env.example` is committed as a template with no real secrets)
- Passed into the container via `docker run --env-file .env` or `docker-compose.yml`'s `env_file: .env` directive — never baked into the image
- No secrets manager (Vault, AWS Secrets Manager, etc.) integration

## Webhooks & Callbacks

**Incoming:**
- None — the backend exposes only its own REST/SSE API (`/api/*`); no inbound webhook endpoints from third parties

**Outgoing:**
- None — no outbound webhook dispatch (e.g., Slack/Discord notifications) found in the codebase

---

*Integration audit: 2026-07-27*
