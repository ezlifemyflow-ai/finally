# Backend — Developer Guide

## Project Setup

```bash
cd backend
uv sync --extra dev   # Install all dependencies including test/lint tools
```

## Market Data API

The market data subsystem lives in `app/market/`. Use these imports:

```python
from app.market import PriceCache, PriceUpdate, MarketDataSource, create_market_data_source
```

### Core Types

- **`PriceUpdate`** — Immutable dataclass: `ticker`, `price`, `previous_price`, `timestamp`, plus properties `change`, `change_percent`, `direction` ("up"/"down"/"flat"), and `to_dict()` for JSON serialization.

- **`PriceCache`** — Thread-safe in-memory store. Key methods:
  - `update(ticker, price, timestamp=None) -> PriceUpdate`
  - `get(ticker) -> PriceUpdate | None`
  - `get_price(ticker) -> float | None`
  - `get_all() -> dict[str, PriceUpdate]`
  - `remove(ticker)`
  - `version` property — monotonic counter, increments on every update (for SSE change detection)

- **`MarketDataSource`** — Abstract interface implemented by `SimulatorDataSource` and `MassiveDataSource`. Lifecycle: `start(tickers)` -> `add_ticker()` / `remove_ticker()` -> `stop()`.

- **`create_market_data_source(cache)`** — Factory. Returns `MassiveDataSource` if `MASSIVE_API_KEY` is set, otherwise `SimulatorDataSource`.

### SSE Streaming

```python
from app.market import create_stream_router

router = create_stream_router(price_cache)  # Returns FastAPI APIRouter
# Endpoint: GET /api/stream/prices (text/event-stream)
```

### Seed Data

Default tickers: AAPL, GOOGL, MSFT, AMZN, TSLA, NVDA, META, JPM, V, NFLX. Seed prices and per-ticker volatility/drift params are in `app/market/seed_prices.py`.

## Database API

The SQLite persistence layer lives in `db/`. Use these imports:

```python
from db import get_connection, init_db, DEFAULT_DB_PATH
```

### Connecting

- **`get_connection(path=None) -> sqlite3.Connection`** — The **startup and test** entry point for DB access. Lazily creates the schema and seeds default data if needed. It is safe to call repeatedly (schema creation is idempotent, and seeding is gated on `users_profile` existence so it happens exactly once — see `db/seed.py`), but it is intended for `init_db()` at startup and for tests against fresh temp paths, **not** for per-request use: every call re-runs `executescript(schema.sql)` plus a `SELECT`, which is wasted work on the request path. Post-startup code uses `app.db_utils.open_conn()` instead — see "DB-connection convention" below, which is enforced by `tests/test_db_connection_guard.py`. `path` is a filesystem path, `":memory:"` for an ephemeral DB, or `None` for the default location (`<repo_root>/db/finally.db`, exposed as `DEFAULT_DB_PATH`). Returned connections have `row_factory = sqlite3.Row` (dict-like column access, e.g. `row["ticker"]`).
- **`init_db(path=None) -> None`** — Thin convenience wrapper around `get_connection()` for an explicit, fail-fast call at FastAPI startup. Not required for correctness — `get_connection()` self-initializes regardless — but useful for a clear startup step.

Write helpers below execute their statement but do **not** commit, so callers can group multiple writes (e.g., insert a trade + upsert a position + record a snapshot) into one atomic transaction via `conn.commit()` or `with conn:`.

### CRUD Helpers (`db.crud`, re-exported from `db`)

All take an open connection as the first arg and an optional `user_id="default"`.

| Domain | Functions |
|---|---|
| Profile | `get_cash_balance(conn)`, `update_cash_balance(conn, cash_balance)` |
| Watchlist | `get_watchlist(conn)`, `add_watchlist_ticker(conn, ticker)` (no-op if already present), `remove_watchlist_ticker(conn, ticker)` |
| Positions | `get_positions(conn)`, `get_position(conn, ticker)`, `upsert_position(conn, ticker, quantity, avg_cost)`, `delete_position(conn, ticker)` |
| Trades | `insert_trade(conn, ticker, side, quantity, price) -> id`, `get_trades(conn, limit=None)` (most recent first) |
| Snapshots | `insert_portfolio_snapshot(conn, total_value) -> id`, `get_portfolio_snapshots(conn, limit=None)` (oldest first, for charting) |
| Chat | `insert_chat_message(conn, role, content, actions=None) -> id` (actions JSON-serialized), `get_recent_chat_messages(conn, limit=20)` (oldest first, actions deserialized) |

These are thin data-access only — no business logic (trade validation, P&L math, portfolio valuation) lives here; that belongs in the API route layer.

### Schema

Six tables, all with a `user_id` column defaulting to `"default"` (single-user now, multi-user-ready): `users_profile`, `watchlist`, `positions`, `trades` (append-only), `portfolio_snapshots`, `chat_messages`. Full definitions in `db/schema.sql`. Default seed: one profile with `cash_balance=10000.0`, and the 10-ticker default watchlist (same tickers as `app/market/seed_prices.py`).

## API Layer (`app/main.py`, `app/api/`, `app/services/`)

### Running the server locally

```bash
uv run uvicorn app.main:app --reload --port 8000
```

This serves `/api/health`, `/api/portfolio*`, `/api/watchlist*`,
`/api/chat`, and `/api/stream/prices` (SSE). It reads/creates
`db/finally.db` at the repo root on first request (via `init_db()` in
the FastAPI lifespan) and picks the simulator or Massive market data
source based on `MASSIVE_API_KEY`, same as documented above.

The built Next.js static export is served by `app/main.py` too:
`create_app()` mounts it at `/` via `app.mount("/",
StaticFiles(directory=str(frontend_dir), html=True), name="static")`.
That mount is registered **last**, after every `/api/*` router
(`create_stream_router`, `portfolio_router`, `watchlist_router`,
`chat_router`, `health_router`) -- a catch-all `/` mount would otherwise
shadow the API routes, so keep it last whenever you add a router.
`frontend_dir` points at `frontend/out` relative to the repo root,
computed as `Path(__file__).resolve().parent.parent.parent / "frontend" /
"out"` rather than a cwd-relative path so it resolves identically in
local dev and in the container (where the Dockerfile places the export at
`/app/frontend/out`, a sibling of `/app/backend`) -- the same walk-up
approach `db/connection.py`'s `DEFAULT_DB_PATH` uses. The mount is
conditional on `frontend_dir.is_dir()`: with no export built,
`create_app()` logs a warning and `/` returns 404 while every `/api/*`
route keeps working -- the normal state for backend-only local
development, where uvicorn runs without a prior `npm run build` in
`frontend/`.

### Module layout

| Module | Responsibility |
|---|---|
| `app/main.py` | `create_app()` factory + lifespan (DB init, market data source start/stop, periodic 30s portfolio-snapshot background task), router registration |
| `app/schemas.py` | Pydantic request/response models (ticker validation/normalization, `TradeSide` enum, etc.) |
| `app/services/portfolio.py` | **Business logic**: `execute_trade()` (validation + atomic buy/sell execution incl. weighted-average cost) and `get_portfolio_state()` (valuation, unrealized P&L). Raises `TradeError` (human-readable message) on invalid trades. No FastAPI dependency -- plain `sqlite3.Connection` + `PriceCache` in, dict out. This is the function the LLM chat engineer should import directly to execute trades from chat. |
| `app/services/watchlist.py` | **Business logic**: `add_ticker_to_watchlist()` / `remove_ticker_from_watchlist()` (DB write + tell the `MarketDataSource`, both required) and `get_watchlist_with_prices()`. These are `async def` because `MarketDataSource.add_ticker`/`remove_ticker` are async. Import these directly for chat-driven watchlist changes too. |
| `app/api/portfolio.py`, `app/api/watchlist.py`, `app/api/health.py` | Thin FastAPI route handlers that open a DB connection, delegate to `app/services`, translate `TradeError` → HTTP 400, and shape the response via `app/schemas.py`. |
| `app/deps.py`, `app/db_utils.py` | Request-scoped DB connection helper (see below). |

### DB-connection convention -- important gotcha

Route handlers do **not** call `db.get_connection()` directly, and
**don't** keep one long-lived shared connection either. Instead:

- `app.main`'s lifespan calls `init_db(db_path)` **once** at startup (schema + seed).
- Every request opens its own short-lived connection via `app.deps.db_conn(request)` (a context manager), which calls `app.db_utils.open_conn()` -- a **plain** `sqlite3.connect()` wrapper (row factory + pragmas only), and closes it when the request is done.
- The periodic snapshot background task in `app.main` does the same via `open_conn()` directly.

**Why not just call `db.get_connection()` on every request** (as the
"cheap, safe, short-lived connection" guidance might first suggest):

1. **It is not free.** Every call re-runs `executescript(schema.sql)` plus
   the seed-gate `SELECT` before handing back a connection. That's wasted
   work on every API request and every 30s snapshot tick.
2. **It is not a live bug today, but it is the wrong dependency.**
   `seed_default_data()` (`db/seed.py`) gates the whole seed on the
   existence of a `users_profile` row and returns early if one exists, so
   seeding is a true one-time event and a deleted default watchlist ticker
   stays deleted. Earlier revisions of this file claimed the next
   `get_connection()` call would resurrect it — that is not reachable with
   the gate in place, and `tests/db/test_connection.py::TestIdempotentInit`
   pins the behavior. But routing every request through the seeding path
   would make watchlist correctness depend on that single early return.
3. **So the split is defense-in-depth**, not folklore: schema/seed happen
   once via `init_db()`, and everything after that uses `open_conn()`.

This convention is enforced statically by
`backend/tests/test_db_connection_guard.py`, which parses every `.py` file
under `backend/app/` and `backend/db/` with `ast` and fails the suite on
any `get_connection()` call site outside the allowlist. Allowed call
sites: `app/main.py` (the lifespan), `db/connection.py` (which defines it),
and anything under `tests/` (outside the scanned roots — fixtures
legitimately call it per-test against fresh temp-file DBs).
`open_conn()` deliberately raises if given `":memory:"` for the same
reason `:memory:` DBs don't survive across separate connections --
use a real temp-file path in tests (see `tests/api/conftest.py`).

Route handlers that do no `await`-requiring work (all of `app/api/portfolio.py`) are plain `def` -- Starlette threadpools sync route functions automatically, which is the simplest way to run blocking sqlite3 code without explicit `run_in_threadpool` calls. Routes that must `await MarketDataSource.add_ticker()/remove_ticker()` (`app/api/watchlist.py`'s POST/DELETE) are `async def`; their DB calls are still plain sync sqlite3 calls, executed inline (no `run_in_threadpool`) since a local sqlite3 call against this small DB is fast enough not to meaningfully block the event loop, consistent with the rest of this project's scale.

### Testing conventions for this layer

- `tests/services/` -- unit tests against `app/services` directly (no FastAPI), using a seeded temp-file DB (`tests/services/conftest.py`'s `conn` fixture) and a bare `PriceCache()` the test populates with known prices.
- `tests/api/` -- route-level tests via FastAPI's `TestClient` (`tests/api/conftest.py`), each with its own temp-file DB and a `FakeMarketDataSource` (defined in `tests/conftest.py`, reused by both) that seeds the cache with fixed, known prices instead of the randomized GBM simulator -- so trade/valuation assertions can be exact.
- Never point tests at the real `db/finally.db`, and never share a DB across tests.

## LLM / Chat API

`POST /api/chat` (`app/api/chat.py`) is the AI assistant endpoint. Per
PLAN.md 9, the LLM is LiteLLM -> OpenRouter -> Cerebras, model
`openrouter/openai/gpt-oss-120b`, using LiteLLM's structured-output
`response_format=` with a Pydantic model (see the `cerebras-inference`
skill for the call shape).

### Module layout

| Module | Responsibility |
|---|---|
| `app/api/chat.py` | The route: loads context, persists the user turn, calls the LLM (real or mock), auto-executes every trade/watchlist action in the reply, persists the assistant turn, returns the result. |
| `app/llm/schemas.py` | `ChatLLMResponse` / `TradeAction` / `WatchlistAction` -- the structured-output schema the *model* must produce. Deliberately loose on ticker validation (see its docstring) so one hallucinated ticker doesn't invalidate the whole response. |
| `app/llm/prompts.py` | `SYSTEM_PROMPT` (the "FinAlly" system prompt) and `build_messages()`, which assembles system + portfolio/watchlist context + chat history + the new user message into the LiteLLM `messages` list. |
| `app/llm/client.py` | `call_llm(messages) -> ChatLLMResponse`, the real network call. Raises `LLMResponseError` on provider failure or an unparseable/non-conforming response. **Never called un-mocked in tests.** |
| `app/llm/mock.py` | `build_mock_response(message, portfolio, watchlist) -> ChatLLMResponse` -- the deterministic `LLM_MOCK=true` responder. Full behavior contract is in its module docstring (read this before writing E2E assertions). |
| `app/schemas.py` | `ChatRequest`, `ChatResponse`, `ChatTradeResult`, `ChatWatchlistResult` -- the HTTP contract (distinct from `app/llm/schemas.py`, which is what we ask the model for). |

### Request / response shape

```
POST /api/chat
{"message": "buy 10 shares of AAPL"}

200 OK
{
  "message": "Buying 10 shares of AAPL for you.",
  "trades": [
    {"ticker": "AAPL", "side": "buy", "quantity": 10, "price": 190.5, "status": "executed", "error": null}
  ],
  "watchlist_changes": [
    {"ticker": "PYPL", "action": "add", "status": "executed", "error": null}
  ]
}
```

- `message` (empty request body field) is required, 1-4000 chars -- a blank/missing message is a 422.
- Every `trades[]` / `watchlist_changes[]` entry has `status: "executed" | "failed"`; failed entries have `price: null` and a human-readable `error` (e.g. `TradeError`'s message, or a ticker-normalization `ValueError`). A failed action never raises/aborts the request -- the rest of the actions and the assistant `message` still come back.
- If the LLM call fails outright or returns output that doesn't parse/validate against `app/llm/schemas.ChatLLMResponse`, the endpoint still returns `200` with a canned `message` ("Sorry, I had trouble understanding the response from the AI model...") and empty `trades`/`watchlist_changes` -- it never 500s. Both chat turns (user + this fallback assistant reply) are still persisted, with `actions={"error": "llm_response_error"}` on the assistant row, so history isn't silently missing a turn.
- Every call persists exactly two `chat_messages` rows: the user's message (`actions=null`) and the assistant's reply, with `actions = {"trades_executed": [...], "trades_failed": [...], "watchlist_changes_executed": [...], "watchlist_changes_failed": [...]}` (each a list of the same shape as the `ChatTradeResult`/`ChatWatchlistResult` dicts above) -- enough detail for a UI to render "bought 10 AAPL @ $190.50" inline from history alone.

### `LLM_MOCK=true` exact behavior

Set `LLM_MOCK=true` in the environment to skip the real OpenRouter/Cerebras
call entirely (`app/llm/mock.py` handles it instead) -- deterministic,
free, no API key needed, and still exercises the *real* trade execution /
watchlist / DB code path (only the "what would the LLM decide" part is
mocked). Full rules (also in `app/llm/mock.py`'s docstring):

1. Scan the message for a ticker: first, any all-caps 2-5 letter token in
   the original message (e.g. "buy AAPL"); if none, fall back to any
   token that case-insensitively matches a ticker currently on the
   watchlist (e.g. "buy aapl" matches if AAPL is watched). No match ->
   no trade/watchlist action (see point 5).
2. Ticker found + message contains `"buy"` -> mock a **buy** of 5 shares.
3. Else ticker found + contains `"sell"` -> mock a **sell** of 5 shares
   (if the user doesn't hold 5+ shares, this still executes the same
   `execute_trade` path and comes back as a `TradeError`-driven `failed`
   result -- useful for testing that path under mock mode too).
4. Else ticker found + contains `"remove"`/`"unwatch"` -> **remove** from
   watchlist.
5. Else ticker found + contains `"watch"` -> **add** to watchlist.
6. Otherwise -> a canned `"[mock] ..."` analytical message built from the
   *real* portfolio context (cash, total value, position count, best
   performer) passed into `build_mock_response`, with empty
   `trades`/`watchlist_changes`.

Every mock message is prefixed `"[mock]"`.

### Testing conventions for this layer

- `tests/llm/test_client.py` -- unit tests for `call_llm`'s structured-output parsing and error handling, with `litellm.completion` monkeypatched (`monkeypatch.setattr("app.llm.client.completion", ...)`). Never calls the network.
- `tests/llm/test_mock.py` -- unit tests for `build_mock_response`'s ticker-detection and action rules.
- `tests/api/test_chat.py` -- route-level tests via `TestClient` (reusing `tests/api/conftest.py`'s `client`/`db_path` fixtures and `KNOWN_PRICES`). One class runs with `LLM_MOCK=true` (`monkeypatch.setenv`); another leaves it unset and monkeypatches `app.api.chat.call_llm` directly to feed specific `ChatLLMResponse` objects (or raise `LLMResponseError`) without touching the network -- covers valid structured responses, per-trade validation failures, partial-failure handling, watchlist changes, invalid-ticker-from-LLM, malformed-response fallback, and chat-history persistence (both turns, `actions` populated).
- A real, un-mocked call to OpenRouter/Cerebras was smoke-tested by hand once during development (not part of the suite) -- confirmed real trade-suggestion and watchlist-change responses parse correctly end-to-end.

## Running Tests

```bash
uv run --extra dev pytest -v              # All tests
uv run --extra dev pytest --cov=app       # With coverage
uv run --extra dev ruff check app/ db/ tests/ # Lint
```

## Demo

```bash
uv run market_data_demo.py   # Live terminal dashboard with simulated prices
```
