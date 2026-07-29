# Phase 2: Data Integrity Hardening - Research

**Researched:** 2026-07-29
**Domain:** Python/FastAPI backend internals — static source analysis (stdlib `ast`), API pagination defaults, service-layer domain validation
**Confidence:** HIGH (every claim below was verified by executing code against this repo, not inferred)

## Summary

This phase needs no new libraries, no new frameworks, and no external research. All three fixes are small, local edits to an existing, well-tested FastAPI/SQLite backend, and the "how" questions from the phase brief have clean, verifiable answers:

1. **DATA-01 (structural guard):** Use Python's stdlib `ast` module, not regex. This is not a style preference — it is decided by measurement. A naive `grep "get_connection("` across `backend/app/` and `backend/db/` returns **10 hits, 9 of which are docstrings/comments** (this codebase documents the footgun extensively in prose). An AST scan of the same 31 files returns **exactly 1 hit — the one real call site (`app/main.py:89`) — with zero false positives.** A working prototype was built and run during this research; it also correctly catches all three evasion variants (`from db import get_connection`, `db.get_connection(...)`, `from db import get_connection as gc`).

2. **DATA-02 (default limit):** Apply it in the route layer (`app/api/portfolio.py`) as `Query(default=DEFAULT_HISTORY_LIMIT, ...)`, not in `db/crud.py`. `db/crud.py`'s own module docstring states it is "thin data-access only — no business logic"; response-size policy is an HTTP concern. Verified zero user-visible impact: the frontend already requests `?limit=200` (`frontend/src/hooks/usePortfolioHistory.ts` → `api.getPortfolioHistory(200)`), and the one E2E assertion on this endpoint only requires `>= 2` snapshots.

3. **DATA-03 (watchlist cap):** A module-level `MAX_WATCHLIST_SIZE = 25` in `app/services/watchlist.py`, checked at the top of `add_ticker_to_watchlist()` — **but only when the ticker is not already on the watchlist**, or the existing idempotency contract (and `tests/api/test_routes.py:117`) breaks at the cap boundary.

**Two findings materially change the plan and must be read before planning** (details in the two `CRITICAL FINDING` sections below):

- **The resurrection bug DATA-01 exists to prevent is already fixed and cannot occur.** `db/seed.py:38-42` gates seeding on `users_profile` row existence and returns early. This was empirically tested during research: delete a ticker, call `get_connection()` again, ticker stays deleted. The rationale in `backend/CLAUDE.md`, `app/db_utils.py`, and `.planning/codebase/CONCERNS.md` is stale. The guard is still worth building (it protects a real architectural invariant), but its justification changes, and the *actual* protection — the seed gate — currently has **zero test coverage**.
- **`POST /api/watchlist` does NOT translate a service `ValueError` to HTTP 400 today.** CONTEXT.md D-07 assumes it does. Empirically verified: it returns **HTTP 500**. The plan must add an explicit `try/except ValueError → HTTPException(400)` to `app/api/watchlist.py::add_ticker_route`.

**Primary recommendation:** Build the AST guard in a new `backend/tests/test_db_connection_guard.py` with a positive-control test alongside it; add the 500-row default at the `Query()` declaration in `app/api/portfolio.py`; put the 25-ticker cap in `app/services/watchlist.py` guarded by an "is this ticker new?" check; and add the missing `ValueError → 400` handler in `app/api/watchlist.py` plus a regression test pinning the seed gate.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**DB-connection footgun (DATA-01)**
- **D-01:** Fix mechanism is a **test-based structural guard**, not a rename. Add a backend pytest test that statically scans application source (e.g. AST or regex scan of `backend/app/` and `backend/db/`) for calls to `db.get_connection()` and fails if any exist outside the allowed call sites: `app/main.py`'s lifespan and `tests/`. This runs as part of the existing pytest suite — no new tooling (no custom ruff rule, no separate CI script).
- **D-02:** No runtime guard. `get_connection()` itself is **not** changed to refuse repeated calls — its documented "safe to call repeatedly" contract stays intact. Enforcement is static/test-time only, catching misuse at the point a contributor writes a new call site, not at runtime.
- Existing names (`get_connection`, `open_conn`) stay as-is — no rename.

**Retention/pagination (DATA-02)**
- **D-03:** **API-side default limit only** — no pruning, no downsampling job. Rows keep accumulating in SQLite indefinitely; that's acceptable at this project's scale (course/demo, short-lived container). The fix is bounding what a single `GET /api/portfolio/history` call can return, not what the DB stores.
- **D-04:** **Scope narrowed to `portfolio_snapshots` only**, confirmed during discussion by reading the actual call graph:
  - `db.crud.get_trades()` has **no calling route today** — it's not exposed via any API endpoint, so there's no unbounded-read exposure to fix for `trades`.
  - `db.crud.get_recent_chat_messages()` already defaults `limit=20` — already bounded.
  - `portfolio_snapshots` is the only table with both unbounded growth (new row every 30s via the background snapshot task, forever) *and* an unbounded read path (`GET /api/portfolio/history`'s `limit` query param defaults to `None`, returning the entire history table).
  - This means DATA-02's requirement text (which names all three tables) is satisfied by fixing `portfolio_snapshots` — the other two tables were already effectively guarded, verified by inspection rather than assumed.
- **D-05:** Default limit when `?limit` is omitted from `GET /api/portfolio/history`: **500** (~4.2 hours of snapshot history at the 30s interval). Explicit query param still overrides this (existing `Query(default=None, gt=0)` behavior on the route is preserved; the service/route layer applies 500 only when the caller passes nothing).

**Watchlist max size cap (DATA-03)**
- **D-06:** Cap is **25 tickers** (2.5x the default 10-ticker seed watchlist).
- **D-07:** Enforcement follows the **existing `TradeError`-style pattern**: `add_ticker_to_watchlist()` raises a plain `ValueError` with a human-readable message (e.g. `"Watchlist is full (max 25 tickers)"`) when the cap would be exceeded. No new error-handling code — `POST /api/watchlist` already translates domain `ValueError`s to HTTP 400 the same way ticker-normalization errors are handled today, and the chat route already surfaces a `ValueError` from watchlist changes as a per-item `failed` entry with the error text. One message string, used identically on both paths.

> ⚠️ **D-07's premise is factually incorrect** — see CRITICAL FINDING #2. The *chat* half is correct; the *`POST /api/watchlist`* half is not. The locked intent (one `ValueError`, one message, both paths) is fully achievable, but requires ~4 extra lines the decision assumed already existed.

### Claude's Discretion
- Exact implementation of the static-scan pytest guard (AST-based vs regex-based source scan) — whichever is simplest and least brittle against the existing codebase's import style (`from db import get_connection`).
- Where the 25-ticker cap constant lives (e.g. a module-level constant in `app/services/watchlist.py`, following the same pattern as other magic numbers in that file).
- Whether the 500-snapshot default is applied in the route (`app/api/portfolio.py`) or pushed down into `get_portfolio_snapshots`/the service layer — whichever matches existing conventions better (route layer shapes HTTP concerns; service layer already does no HTTP-specific work per `backend/CLAUDE.md`'s layering rules).

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope. The "all three tables" and "actual pruning" alternatives were considered and explicitly declined in favor of the narrower, evidence-based scope (see D-01 through D-05); they are not deferred work, they were assessed and ruled out for this milestone's scale.

**Reviewed Todos (not folded):** None.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| DATA-01 | The two DB connection entry points (`db.get_connection()` vs `app.db_utils.open_conn()`) are resolved so misusing the wrong one post-startup is structurally harder, not just documented | Pattern 1 (AST guard, verified prototype); Pitfall 1 (regex false positives, measured); Pitfall 2 (guard that can never fail → positive control test); CRITICAL FINDING #1 (real risk is the untested seed gate, not the call sites) |
| DATA-02 | Unbounded growth of `trades`, `portfolio_snapshots`, and `chat_messages` has a retention or pagination guardrail | Pattern 2 (`Query(default=DEFAULT_HISTORY_LIMIT)` at route layer); Architectural Responsibility Map (why not `db/crud.py`); Verified: frontend already sends `?limit=200`, so zero UI impact; Open Question 2 (explicit `?limit=999999` remains unbounded by design per D-05) |
| DATA-03 | The watchlist has an enforced maximum size, applied to both manual `POST /api/watchlist` and LLM-driven `watchlist_changes` | Pattern 3 (cap in `add_ticker_to_watchlist`, new-ticker-only check); CRITICAL FINDING #2 (`POST` needs a `ValueError → 400` handler added); Pitfall 3 (idempotency at the cap boundary); verified chat path already surfaces it as `failed` |
</phase_requirements>

## Project Constraints (from CLAUDE.md)

Actionable directives extracted from `./CLAUDE.md` and `backend/CLAUDE.md` that the plan must comply with:

| # | Directive | Source | Applies to |
|---|-----------|--------|-----------|
| C1 | Business-logic modules (`app/services/*`) **never** import FastAPI or raise `HTTPException`. Domain exceptions are plain/`ValueError`-derived with human-readable messages; routes translate at the boundary. | root CLAUDE.md § Error Handling; backend/CLAUDE.md § Module layout | DATA-03 |
| C2 | `db/crud.py` is thin data-access only — **no business logic, no policy**. | `db/crud.py` module docstring; backend/CLAUDE.md § CRUD Helpers | DATA-02 |
| C3 | Every module and public function carries a docstring explaining *why*, not just *what*. Rationale comments over restating code. Cite the driving PLAN.md/CLAUDE.md section for non-obvious decisions. | root CLAUDE.md § Code Style, § Comments | all three |
| C4 | `from __future__ import annotations` at the top of modules using modern type-hint syntax. | root CLAUDE.md § Code Style | new/edited backend modules |
| C5 | Ruff must pass: `uv run --extra dev ruff check app/ db/ tests/` — rules `E,F,I,N,W`, line-length 100, `E501` ignored. `tests/` **is** linted. | `backend/pyproject.toml`; backend/CLAUDE.md § Running Tests | new guard test file |
| C6 | Never point tests at the real `db/finally.db`; never share a DB across tests. Use `tmp_path`-based temp-file DBs (`:memory:` is unsupported by `open_conn`/`create_app`). | backend/CLAUDE.md § Testing conventions | new tests |
| C7 | Test files mirror the module under test 1:1 (`app/x.py` → `tests/.../test_x.py`); directories group by domain (`tests/api`, `tests/db`, `tests/services`, `tests/llm`, `tests/market`). | root CLAUDE.md § Naming Patterns | new guard test placement |
| C8 | The static `/` mount in `app/main.py` must stay registered **last**, after every `/api/*` router. | backend/CLAUDE.md § Running the server locally | any `main.py` edit |
| C9 | `backend/CLAUDE.md` and `frontend/src/types/api.ts` must be updated together when backend response shapes change. | root CLAUDE.md § Module Design | DATA-02 (shape unchanged — no update needed) |
| C10 | GSD workflow enforcement: no direct repo edits outside a GSD command. | root CLAUDE.md § GSD Workflow Enforcement | execution, not planning |

**No conflicts** between CLAUDE.md directives and CONTEXT.md locked decisions were found.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Detecting misuse of `db.get_connection()` | Test/Build tooling (`backend/tests/`) | — | D-01/D-02 lock this to static/test-time. No runtime tier owns it; it is a repository-invariant check, not app behavior. |
| Response-size bound on `GET /api/portfolio/history` | API / Backend route (`app/api/portfolio.py`) | — | Pagination defaults are an HTTP contract concern. `db/crud.py` is explicitly policy-free (C2), and `app/services/` owns no history function today — routing it through a new service function would add indirection for zero benefit. |
| Watchlist size cap enforcement | API / Backend service (`app/services/watchlist.py`) | — | `add_ticker_to_watchlist()` is the single shared call site for both `POST /api/watchlist` and `POST /api/chat`'s `watchlist_changes` (verified: `app/api/watchlist.py:38` and `app/api/chat.py:151`). One check there covers both paths. Business rule ⇒ service tier per C1. |
| Translating the cap `ValueError` to HTTP 400 | API / Backend route (`app/api/watchlist.py`) | — | Domain→HTTP translation happens at the boundary per C1. **This code does not exist yet** — see CRITICAL FINDING #2. |
| Surfacing the cap error as a chat `failed` entry | API / Backend route (`app/api/chat.py`) | — | Already implemented (`chat.py:154` broad `except Exception` → `ChatWatchlistResult(status="failed", error=str(exc))`). No change needed. |
| Preventing default-ticker resurrection | Database / Storage (`db/seed.py`) | Test/Build tooling | The real guarantee lives in the seed gate (`seed.py:38-42`), not in the connection split. Currently untested — see CRITICAL FINDING #1. |

## CRITICAL FINDING #1 — The resurrection bug DATA-01 targets is already fixed and untested

**Confidence: HIGH.** `[VERIFIED: executed against this repo, 2026-07-29]`

Every document in this project — `backend/CLAUDE.md` (lines 134-146), `backend/app/db_utils.py` (docstring lines 3-19), `backend/app/deps.py` (lines 9-12), `.planning/codebase/CONCERNS.md`, and `02-CONTEXT.md` itself — describes the following live bug:

> `seed_default_data()` unconditionally tries to (re-)insert each of the 10 default watchlist tickers, relying on the `UNIQUE(user_id, ticker)` constraint to make repeats a no-op. Once a user deletes one of those tickers, that constraint no longer blocks the insert — so the very next `get_connection()` call would silently resurrect it.

**That description does not match the code.** `backend/db/seed.py:38-42` gates the entire seeding operation on the existence of a `users_profile` row and returns early:

```python
# backend/db/seed.py:38-42 (current code)
row = conn.execute("SELECT 1 FROM users_profile WHERE id = ?", (user_id,)).fetchone()
if row is not None:
    return
```

Its own docstring documents the fix ("Gating on profile existence makes seeding a true one-time event instead of relying on watchlist row presence"). `git log --follow backend/db/seed.py` shows a single commit — `6b1403c` ("Agent Teams v1") — so this gate has been present since the code first landed on this branch; it was never regressed and never "fixed later."

**Empirical verification** (run during this research against a temp DB, via `uv run python`):

```
after init: 10 tickers
after delete + get_connection(): 9 tickers; AAPL present? False
```

Deleting `AAPL` and then calling `get_connection()` again does **not** resurrect it.

**Also verified:** `02-CONTEXT.md`'s claim that "`tests/db/test_connection.py` already tests the `get_connection`/`open_conn` split's core bug (delete-then-reconnect resurrection)" is **false**. `tests/db/test_connection.py` was read in full — it contains `test_get_connection_does_not_reset_existing_data` (asserts a *cash balance* survives, not a deletion) and `test_reinit_does_not_duplicate_watchlist` (asserts no *duplicates*, on a watchlist that was never modified). Neither exercises delete-then-reconnect. **The seed gate — the thing that actually provides the guarantee — has zero test coverage.**

### What this means for the plan

D-01's deliverable (the AST guard test) should still be built. It is the locked decision and it protects genuine value:
- `get_connection()` still runs `executescript(schema.sql)` + a `SELECT` on **every** call; using it per-request is wasteful even when it is not incorrect.
- It preserves a real architectural boundary ("post-startup connections don't re-run initialization").
- It provides defense-in-depth: if the seed gate is ever weakened, the call-site restriction is what keeps the bug latent.

But the plan should additionally:

1. **Add a regression test pinning the seed gate** (`tests/db/test_connection.py`): delete a seeded default ticker, close, `get_connection()` again, assert it is still absent. This is the test everyone *believes* exists. Without it, the guarantee is one careless edit to `seed.py` away from evaporating — and the AST guard would not catch that edit. **Success Criterion 2 of the phase is about `portfolio_snapshots`, but this test is what makes Success Criterion 1 meaningful.**
2. **Correct the stale rationale prose** in `backend/CLAUDE.md` (§ "DB-connection convention — important gotcha") and `backend/app/db_utils.py`'s module docstring, so they describe the *current* two-layer protection (seed gate + call-site convention) instead of a bug that cannot occur. Precedent exists: Phase 1's HYG-03 corrected a different stale `backend/CLAUDE.md` claim for exactly this reason.
3. **Note in `.planning/codebase/CONCERNS.md`** that the "Two DB connection entry points" impact assessment overstates current risk (optional — planning doc, not source).

**Recommendation for the orchestrator:** surface this to the user before planning is finalized. It does not invalidate any locked decision, but it changes what "done" should mean for DATA-01, and item 1 above is a genuinely higher-value test than the guard itself.

## CRITICAL FINDING #2 — `POST /api/watchlist` returns 500, not 400, on a service `ValueError`

**Confidence: HIGH.** `[VERIFIED: executed against this repo, 2026-07-29]`

CONTEXT.md D-07 states: *"`POST /api/watchlist` already translates domain `ValueError`s to HTTP 400 the same way ticker-normalization errors are handled today."*

It does not. Reading `backend/app/api/watchlist.py:35-44`, `add_ticker_route` has **no `try`/`except` at all**:

```python
@router.post("", response_model=WatchlistItemOut, status_code=status.HTTP_201_CREATED)
async def add_ticker_route(payload: WatchlistAddRequest, request: Request) -> WatchlistItemOut:
    with db_conn(request) as conn:
        item = await add_ticker_to_watchlist(...)   # unguarded
    return WatchlistItemOut(**item)
```

Ticker-normalization errors on this route are caught by **Pydantic**, in `WatchlistAddRequest`'s `field_validator` (`app/schemas.py:53-56`) — producing a **422**, before the route body ever runs. `tests/api/test_routes.py:124` confirms this: it asserts 422 for `{"ticker": "not a ticker!"}`. The `ValueError → HTTPException` pattern exists only on the **DELETE** route (`watchlist.py:49-52`, and it raises 422, not 400).

**Empirical verification** — a temporary probe test monkeypatched `app.api.watchlist.add_ticker_to_watchlist` to raise `ValueError("Watchlist is full (max 25 tickers)")` and called the endpoint with `TestClient(app, raise_server_exceptions=False)`:

```
STATUS: 500 BODY: Internal Server Error
```

(Probe file was deleted after the run; suite remains at 192 passed.)

**The chat half of D-07 IS correct.** `app/api/chat.py:149-159` wraps the watchlist-change call in `except Exception as exc` and produces `ChatWatchlistResult(status="failed", error=str(exc))`. A cap `ValueError` raised from the service will surface there correctly with no change.

### What this means for the plan

DATA-03 requires **one extra edit** beyond the service-layer cap:

```python
# backend/app/api/watchlist.py — add to add_ticker_route
    with db_conn(request) as conn:
        try:
            item = await add_ticker_to_watchlist(
                conn,
                request.app.state.market_source,
                request.app.state.price_cache,
                payload.ticker,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    return WatchlistItemOut(**item)
```

`HTTPException` is already imported in that module. Note the deliberate asymmetry with the DELETE route (which uses 422 for a *malformed* ticker): 400 is correct here because the request is well-formed but violates a business rule — exactly how `TradeError` is handled in `app/api/portfolio.py:44-45`. This is a **required task**, not an optional improvement: without it, Phase 2 Success Criterion 3 ("rejected with a clear error") fails on the REST path.

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `ast` (Python stdlib) | bundled with 3.12+ | Parse `backend/app/**.py` and `backend/db/**.py`, walk for `get_connection` call nodes | Zero dependencies; comment/docstring-immune by construction (the parser discards comments and represents docstrings as `Constant` nodes, never `Call` nodes). Verified working on both 3.12 (container) and 3.14.6 (local `uv` env). `[VERIFIED: executed in this repo]` |
| `pathlib.Path` (stdlib) | bundled | Locate `backend/` from the test file via `Path(__file__).resolve().parent.parent`; `rglob("*.py")` to enumerate | Matches the existing repo-root walk-up idiom used by `db/connection.py:25` (`DEFAULT_DB_PATH`) and `app/main.py:132` (`frontend_dir`) — cwd-independent, works identically in dev and container. `[VERIFIED: codebase]` |
| pytest | `>=8.3.0` (installed) | Test runner for the guard + all new coverage | Already the project's runner (`backend/pyproject.toml` `[project.optional-dependencies].dev`). `[VERIFIED: pyproject.toml + 192 passing tests]` |
| FastAPI `Query` | `fastapi>=0.115.0` | Declare the `limit` default on `GET /api/portfolio/history` | Already used on that exact parameter (`app/api/portfolio.py:52`). `[VERIFIED: codebase]` |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `fastapi.testclient.TestClient` | via `httpx>=0.27.0` | Route-level tests for the 400 response and the history limit | Already the pattern in `tests/api/conftest.py`. `[VERIFIED: codebase]` |
| pytest-asyncio | `>=0.24.0`, `asyncio_mode = "auto"` | `add_ticker_to_watchlist` is `async def`; service-level cap tests need no decorator | Already configured; `tests/services/test_watchlist_service.py` uses bare `async def test_...`. `[VERIFIED: pyproject.toml + codebase]` |
| ruff | `>=0.7.0` | Lint gate on new test + source files | `uv run --extra dev ruff check app/ db/ tests/` — currently `All checks passed!`. `[VERIFIED: executed]` |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| stdlib `ast` scan | `re` / `grep` over file text | **Rejected on measured evidence.** Produces 9 false positives out of 10 matches in this specific codebase (all in the extensive prose documenting the footgun). Any regex tight enough to exclude them would be brittle and unreadable. See Pitfall 1. |
| stdlib `ast` scan | A custom ruff plugin or `flake8` local rule | Rejected by D-01 ("no new tooling"). Also: ruff does not support user-written Python plugins; this would mean adding flake8 alongside ruff. |
| stdlib `ast` scan | `libcst` / `astroid` / `semgrep` | Rejected: new dependency for a ~40-line stdlib job on a 31-file codebase. `libcst` preserves formatting (irrelevant here); `semgrep` adds a CI tool D-01 explicitly excludes. |
| Route-layer `Query(default=500)` | Change `db.crud.get_portfolio_snapshots(limit=None)` default to 500 | **Rejected.** Violates C2 (crud is policy-free) and makes "fetch everything" impossible from the data layer, which the 4 existing crud tests (`tests/db/test_crud.py:140-161`) depend on. |
| Route-layer `Query(default=500)` | New `app/services/history.py` wrapper | Rejected: pure indirection. `app/services/` owns no history logic today; the route calls `db.get_portfolio_snapshots` directly. Adding a service module for one `or 500` is churn. |
| `len(get_watchlist(conn))` for the cap check | New `count_watchlist(conn)` crud helper | Marginal. `get_watchlist` is already imported in `app/services/watchlist.py` and the table holds ≤25 rows. A `SELECT COUNT(*)` helper adds a crud function + tests for no measurable gain. **Recommendation: reuse `get_watchlist`.** |

**Installation:** None. This phase adds **zero** new dependencies (`backend/pyproject.toml` is unchanged).

## Package Legitimacy Audit

**Not applicable — this phase installs no external packages.** All new code uses the Python standard library (`ast`, `pathlib`) plus already-installed, already-locked dependencies (pytest, FastAPI, httpx) declared in `backend/pyproject.toml` with `backend/uv.lock` committed. No `npm install`, `pip install`, or `uv add` task should appear in the plan. If the planner produces one, that is a defect.

## Architecture Patterns

### System Architecture Diagram

```
                       ┌───────────────────────────────────────┐
  HTTP client /        │  app/api/watchlist.py                 │
  frontend  ──POST────►│    add_ticker_route                   │
  /api/watchlist       │      Pydantic WatchlistAddRequest ────┼──► 422 on bad ticker shape
                       │      try:                             │
                       │        await add_ticker_to_watchlist  │
                       │      except ValueError ───────────────┼──► 400  ◄── NEW (Finding #2)
                       └───────────────┬───────────────────────┘
                                       │
  LLM chat turn                        │            ┌──────────────────────────────────┐
  ──POST /api/chat──►┌─────────────────┴──────┐     │ app/services/watchlist.py        │
                     │ app/api/chat.py         │     │   MAX_WATCHLIST_SIZE = 25  ◄─NEW │
                     │  for change in          ├────►│   add_ticker_to_watchlist()      │
                     │    watchlist_changes:   │     │     ticker = normalize/upper      │
                     │      try: add/remove    │     │     rows = get_watchlist(conn)    │
                     │      except Exception ──┼──►  │     if len(rows) >= MAX and       │
                     │        status="failed"  │ per-│        ticker not in rows:        │
                     └─────────────────────────┘ item│         raise ValueError  ◄──NEW  │
                                                     │     with conn: add_watchlist_...  │
                                                     │     await market_source.add_ticker│
                                                     └───────────────┬──────────────────┘
                                                                     │
                       ┌─────────────────────────────┐               ▼
  GET /api/portfolio   │ app/api/portfolio.py        │      ┌──────────────────┐
  /history ───────────►│  limit: int = Query(        │      │ db/crud.py       │
                       │    default=500  ◄──CHANGED  │─────►│  (policy-free)   │
                       │    gt=0)                    │      │  get_portfolio_  │
                       │  get_portfolio_snapshots(   │      │   snapshots      │
                       │    conn, limit=limit)       │      │  get_watchlist   │
                       └─────────────────────────────┘      │  add_watchlist_..│
                                                            └────────┬─────────┘
                                                                     ▼
   ┌──────────────────────────────────────┐            ┌──────────────────────────┐
   │ app/main.py  (lifespan, startup ONLY)│            │  SQLite  db/finally.db   │
   │   init_db(db_path)  ──────────────┐  │            │   users_profile          │
   │   get_connection(db_path) ◄─ONLY  │  │            │   watchlist  (cap: 25)   │
   │     sanctioned non-test call site ┘  │            │   portfolio_snapshots    │
   │   _snapshot_loop → open_conn()       │            │     (+1 row / 30s, ∞)    │
   └──────────────────┬───────────────────┘            └──────────────────────────┘
                      │                                          ▲
   every request ─────┤ app/deps.py db_conn → app/db_utils.py open_conn (plain, no seed)
                      │
   ┌──────────────────┴────────────────────────────────────────────────────┐
   │ tests/test_db_connection_guard.py   ◄── NEW (DATA-01)                 │
   │   ast.parse each *.py under backend/app + backend/db                  │
   │   flag Call nodes bound to `get_connection`                           │
   │   ALLOWLIST = {app/main.py, db/connection.py}                         │
   │   + positive-control test proving the scanner can still detect        │
   └───────────────────────────────────────────────────────────────────────┘
```

### Recommended Project Structure

```
backend/
├── app/
│   ├── api/
│   │   ├── portfolio.py      # EDIT: DEFAULT_HISTORY_LIMIT const + Query(default=...)
│   │   └── watchlist.py      # EDIT: try/except ValueError -> HTTPException(400)
│   └── services/
│       └── watchlist.py      # EDIT: MAX_WATCHLIST_SIZE const + cap check
├── db/
│   └── seed.py               # UNCHANGED (already correct — see Finding #1)
└── tests/
    ├── test_db_connection_guard.py   # NEW: AST guard + positive control (DATA-01)
    ├── db/test_connection.py         # EDIT: add delete-then-reconnect regression (Finding #1)
    ├── api/test_routes.py            # EDIT: history default-limit + watchlist 400 tests
    ├── api/test_chat.py              # EDIT: LLM add-at-cap -> failed entry test
    └── services/test_watchlist_service.py  # EDIT: cap ValueError + idempotency-at-cap tests
```

Guard test placement rationale: `tests/{api,db,llm,market,services}/` all mirror a source package (C7). The guard mirrors **no** package — it scans both `app/` and `db/` and asserts a repository-wide invariant. Placing it at `tests/` root (alongside `conftest.py`) signals "cross-cutting architectural test." `testpaths = ["tests"]` and `python_files = ["test_*.py"]` pick it up with no config change. `[VERIFIED: pyproject.toml]`

### Pattern 1: AST-based call-site guard (DATA-01)

**What:** Parse every `.py` under the scanned roots with `ast.parse`, resolve which local names are bound to the target function (handling `from db import get_connection as gc`), then walk for `ast.Call` nodes whose `func` is either one of those `ast.Name`s or any `ast.Attribute` with `attr == "get_connection"`.

**When to use:** Any "this symbol may only be used in these files" repository invariant, in a codebase where the symbol is also discussed in prose.

**Verified prototype** (built and executed against this repo during research — 31 files scanned, 1 hit at `app/main.py:89`, 0 false positives):

```python
# Source: prototype executed against backend/ on 2026-07-29 [VERIFIED]
import ast
from pathlib import Path

TARGET = "get_connection"


def _local_names_for(tree: ast.AST, target: str) -> set[str]:
    """Names bound to `target` in this module, including `as` aliases."""
    names: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom):
            for alias in node.names:
                if alias.name == target:
                    names.add(alias.asname or alias.name)
    return names


def find_get_connection_calls(source: str, filename: str) -> list[int]:
    """Line numbers of every `get_connection(...)` call in `source`.

    Uses the AST rather than a text search so the many docstrings and
    comments in this codebase that *discuss* `get_connection()` (see
    app/db_utils.py, app/deps.py) are never mistaken for call sites.
    """
    tree = ast.parse(source, filename=filename)
    bound = _local_names_for(tree, TARGET)
    lines: list[int] = []
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        func = node.func
        if isinstance(func, ast.Name) and func.id in bound:
            lines.append(node.lineno)
        elif isinstance(func, ast.Attribute) and func.attr == TARGET:
            lines.append(node.lineno)
    return sorted(lines)
```

**Detection coverage — all three verified against synthetic violation files:**

| Call style | Detected | AST shape |
|------------|----------|-----------|
| `from db import get_connection` → `get_connection(p)` | ✅ | `Call(func=Name(id="get_connection"))` |
| `import db` → `db.get_connection(p)` | ✅ | `Call(func=Attribute(attr="get_connection"))` |
| `from db import get_connection as gc` → `gc(p)` | ✅ | `Call(func=Name(id="gc"))`, `gc` resolved via `ImportFrom` |
| Docstring/comment mentioning `` `get_connection()` `` | ✅ correctly ignored | `Constant` / stripped by parser |

**Allowlist:** `{Path("app/main.py"), Path("db/connection.py")}`, compared against `path.relative_to(backend_dir)`. Note `db/connection.py`'s own internal call (`init_db` at line 91) is *not* flagged by the algorithm above anyway — `get_connection` is defined there, not imported, so it never enters `bound`. Include it in the allowlist explicitly regardless: it documents intent and makes the guard robust if someone later restructures that module. `db/__init__.py` re-exports the symbol but never calls it, so it needs no entry — verified. `tests/` is outside the scanned roots entirely.

### Pattern 2: HTTP-layer pagination default (DATA-02)

**What:** A module-level constant plus the `Query` default; the route body is unchanged.

```python
# backend/app/api/portfolio.py [CITED: FastAPI Query defaults; VERIFIED against existing route]
#: Default cap on GET /api/portfolio/history when the caller omits ?limit.
#: Snapshots accrue every 30s (app.main.SNAPSHOT_INTERVAL_SECONDS) plus one
#: per trade, forever -- 500 rows is ~4.2h of history, enough for the P&L
#: chart while keeping an unpaginated request bounded. Response-size policy
#: lives here, not in db/crud.py, which is deliberately policy-free.
DEFAULT_HISTORY_LIMIT = 500


@router.get("/history", response_model=PortfolioHistoryOut)
def history(
    request: Request,
    limit: int = Query(
        default=DEFAULT_HISTORY_LIMIT,
        gt=0,
        description="Most recent N snapshots (default 500)",
    ),
) -> PortfolioHistoryOut:
    with db_conn(request) as conn:
        snapshots = get_portfolio_snapshots(conn, limit=limit)
    return PortfolioHistoryOut(snapshots=snapshots)
```

Note the type annotation changes from `int | None` to `int` — with a non-`None` default the parameter can never be `None`, and leaving `| None` would be misleading. `gt=0` is preserved, so `?limit=0` remains a 422. `db.crud.get_portfolio_snapshots` already returns the most-recent-N in oldest-first order when `limit` is given (`db/crud.py:220-225`), which is exactly what the chart needs — no ordering change required. `[VERIFIED: codebase]`

**Blast radius (verified, all clear):**
- `frontend/src/hooks/usePortfolioHistory.ts` calls `api.getPortfolioHistory(200)` → always sends `?limit=200` → unaffected. `[VERIFIED: codebase]`
- `test/tests/05-visualization.spec.ts:57` calls the endpoint with no limit and asserts `snapshots.length >= 2` → unaffected. `[VERIFIED: codebase]`
- `tests/api/test_routes.py:81-92` (2 existing tests) assert exactly 1 and 0 snapshots with no `?limit` → unaffected (both well under 500). `[VERIFIED: codebase]`
- OpenAPI schema now advertises `default: 500` — a documentation improvement, no contract break.

### Pattern 3: Service-layer domain cap (DATA-03)

**What:** Module constant + a guard at the top of the existing function, mirroring how `execute_trade` validates before mutating.

```python
# backend/app/services/watchlist.py [VERIFIED against existing TradeError pattern]

#: Maximum tickers one user may watch. Every watched ticker adds per-tick
#: work in the GBM simulator and enlarges every /api/stream/prices SSE
#: payload (all tickers are pushed each tick), so this bounds streaming
#: cost. 25 is 2.5x the 10-ticker default seed watchlist (db/seed.py).
MAX_WATCHLIST_SIZE = 25


async def add_ticker_to_watchlist(conn, market_source, price_cache, ticker, user_id=DEFAULT_USER_ID) -> dict:
    """...existing docstring...

    Raises:
        ValueError: if the watchlist is already at MAX_WATCHLIST_SIZE and
            `ticker` is not already on it. Raised as a plain ValueError with
            a human-readable message (same contract as TradeError in
            app.services.portfolio) so both the REST route and the chat
            route can surface the text verbatim. Re-adding an *existing*
            ticker at the cap still succeeds -- this function's idempotency
            contract is unchanged.
    """
    ticker = ticker.strip().upper()

    existing = get_watchlist(conn, user_id)
    if len(existing) >= MAX_WATCHLIST_SIZE and not any(r["ticker"] == ticker for r in existing):
        raise ValueError(
            f"Watchlist is full ({MAX_WATCHLIST_SIZE} tickers max). "
            f"Remove a ticker before adding {ticker}."
        )

    with conn:
        add_watchlist_ticker(conn, ticker, user_id)
    await market_source.add_ticker(ticker)
    ...
```

`get_watchlist` is already imported in this module (line 21) — no new imports. The check reads the table once before the write and once after (the existing read at line 79 builds the return value); at ≤25 rows this is free.

**Error-message wording:** one string, used verbatim on both paths. Must read sensibly both as an HTTP 400 `detail` and as a chat `watchlist_changes[].error` shown to the user. Avoid HTTP vocabulary in it (C1).

**Should the cap be a plain `ValueError` or a new `WatchlistError(ValueError)`?** D-07 locks "plain `ValueError`". Note that a subclass would be *slightly* safer at the route boundary (a bare `except ValueError` will also swallow an unrelated `ValueError` from deeper code and mislabel it a 400). Given this function's small, fully-controlled body, plain `ValueError` per D-07 is fine — do not re-litigate. Flagged only so the plan-checker does not mistake it for an oversight.

### Anti-Patterns to Avoid

- **Regex/grep-based source scanning for the guard.** Measured: 9 false positives in this exact codebase. See Pitfall 1.
- **Putting the 500 default in `db/crud.py`.** Violates C2, breaks the "fetch all" capability that `tests/db/test_crud.py:143-151` depends on.
- **Enforcing the cap in both `app/api/watchlist.py` and `app/api/chat.py`.** Duplicated business rule with two chances to drift. `add_ticker_to_watchlist` is the single shared call site — verified. Enforce once.
- **Adding a runtime guard to `get_connection()`.** Explicitly excluded by D-02, and would break `tests/db/conftest.py` and `tests/services/conftest.py`, which both call it per-test by design.
- **Rejecting an idempotent re-add at the cap.** Breaks `tests/api/test_routes.py:117` and the documented idempotency contract. See Pitfall 3.
- **Writing the guard test so it can never fail** (e.g. scanning a path that doesn't exist, or an allowlist that swallows everything). See Pitfall 2.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Finding function calls in Python source | Regex over file text, or a line-by-line tokenizer | stdlib `ast.parse` + `ast.walk` | Comments and docstrings are structurally invisible to the parser. 9/10 regex hits here are prose. Measured, not theoretical. |
| Resolving `import x as y` aliases | Manual string parsing of import lines | `ast.ImportFrom` node's `alias.name` / `alias.asname` | Correct by construction; handles multi-name and parenthesized imports for free. |
| Query-parameter defaults + validation | Manual `if limit is None: limit = 500` plus a hand-written range check | FastAPI `Query(default=..., gt=0)` | Already the pattern on this exact parameter; gives OpenAPI docs and 422 validation for free. |
| Domain-error → HTTP status mapping | A new error-code enum or middleware | The existing `except <Error>: raise HTTPException(400, str(exc)) from exc` idiom (`app/api/portfolio.py:44-45`) | One consistent pattern across the codebase; the chat route's `str(exc)` surfacing already depends on human-readable messages. |
| Counting watchlist rows | A new `count_watchlist()` crud helper + tests | `len(get_watchlist(conn, user_id))` | ≤25 rows, function already imported. Adding a crud helper means adding crud tests for zero gain. |

**Key insight:** Every capability this phase needs already exists somewhere in this codebase or in the stdlib. The correct implementation is the *smallest diff that reuses an existing pattern* — the risk here is over-engineering (a new services module, a new exception class, a new crud helper, a CI script), not under-engineering.

## Runtime State Inventory

Not applicable — this phase is code-and-tests only. No rename, no refactor of stored identifiers, no migration. For completeness, each category was checked explicitly:

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | **None.** No schema change, no column rename, no stored string changes. `db/schema.sql` is untouched. Existing `portfolio_snapshots` rows beyond 500 remain in the DB by design (D-03 — API-side bound only, no pruning). | None |
| Live service config | **None.** No external services (n8n, Datadog, Cloudflare, Tailscale) exist in this project — verified: the only external integrations are OpenRouter (LLM) and optional Massive (market data), both configured purely via env vars. | None |
| OS-registered state | **None.** No scheduled tasks, services, or daemons. `scripts/start_windows.ps1` / `stop_windows.ps1` invoke `docker run` / `docker stop` with no registered state. | None |
| Secrets/env vars | **None changed.** `OPENROUTER_API_KEY`, `MASSIVE_API_KEY`, `LLM_MOCK` are untouched; this phase reads no new env var. `MAX_WATCHLIST_SIZE` and `DEFAULT_HISTORY_LIMIT` are code constants, deliberately not env-configurable (nothing in CONTEXT.md asks for runtime tuning). | None |
| Build artifacts | **None.** `backend/pyproject.toml` and `backend/uv.lock` are unchanged (no new deps), so no `uv sync` / image rebuild is required for the backend. The Docker image is rebuilt in Phase 4 (DEPLOY-01) regardless. | None |

## Common Pitfalls

### Pitfall 1: Regex-based scanning drowns in this codebase's own documentation

**What goes wrong:** The guard test fails immediately on merge with 9 "violations" that are docstrings, or — worse — the implementer tightens the regex until it passes and accidentally makes it match nothing.

**Why it happens:** This project deliberately documents the footgun at length. `grep -rn "get_connection(" --include="*.py" app db` returns:

```
app/db_utils.py:3,4,10,12,18,33   (6 x docstring prose)
app/deps.py:9,10                  (2 x docstring prose)
app/main.py:89                    (1 x REAL call)
db/__init__.py:18                 (1 x usage-example docstring)
```

**How to avoid:** Use `ast`. Verified: 1 hit, 0 false positives, on the identical file set.

**Warning signs:** The guard's allowlist grows to include `app/db_utils.py` or `app/deps.py` — neither of which contains a call. If either appears in the allowlist, the implementation is regex-based or wrong.

### Pitfall 2: A guard test that can never fail

**What goes wrong:** The scanner has a bug (wrong root path, `rglob` on a nonexistent dir, an allowlist comparison that never matches because of `/` vs `\` on Windows), so it scans 0 files, finds 0 violations, and passes green forever. The invariant is now unprotected *and* everyone believes it is protected.

**Why it happens:** Assertions of the form `assert violations == []` are trivially satisfied by an empty input. This is the classic failure mode of every "architecture test."

**How to avoid — two mandatory guards, both cheap:**

1. **Assert the scan is non-trivial:** `assert scanned_file_count >= 25` (31 files exist today) and `assert (backend_dir / "app" / "main.py") in scanned_paths`.
2. **A positive-control test:** feed the scanner a synthetic source string containing a violation and assert it is detected. This is why `find_get_connection_calls(source, filename)` in Pattern 1 takes *source text*, not a path — it makes the control test a one-liner:

```python
def test_scanner_detects_a_call_site():
    """Positive control: proves the guard above can actually fail."""
    src = "from db import get_connection\n\ndef bad(p):\n    return get_connection(p)\n"
    assert find_get_connection_calls(src, "<synthetic>") == [4]


def test_scanner_ignores_docstring_mentions():
    """Negative control: prose about get_connection() is not a call site."""
    src = '"""Do not call get_connection() here."""\n\ndef ok(p):\n    return open_conn(p)\n'
    assert find_get_connection_calls(src, "<synthetic>") == []
```

**Windows note:** compare allowlist entries as `Path` objects derived from `path.relative_to(backend_dir)`, or normalize with `.as_posix()`. Comparing raw strings will silently never match on this machine (`app\main.py` vs `app/main.py`). The verified prototype used `Path` comparison and worked correctly on Windows.

**Warning signs:** The guard passes on a branch where you deliberately added `get_connection(x)` to `app/deps.py`. Test this manually once during implementation.

### Pitfall 3: The cap breaks idempotent re-adds at the boundary

**What goes wrong:** With 25 tickers watched, `POST /api/watchlist {"ticker": "AAPL"}` for an already-watched AAPL returns 400 instead of 201. This contradicts the function's documented idempotency ("re-adding an already-watched ticker is a no-op") and would break a user retrying a request, or the LLM re-adding a ticker it already added.

**Why it happens:** The obvious implementation is `if len(get_watchlist(conn)) >= MAX: raise` — which does not distinguish "this add would grow the list" from "this add is a no-op."

**How to avoid:** Gate on *newness*, not just count: `if len(existing) >= MAX and not any(r["ticker"] == ticker for r in existing)`. Note the comparison must happen **after** `ticker.strip().upper()`, since the DB stores uppercase.

**Warning signs:** `tests/api/test_routes.py:117` (`test_add_existing_ticker_is_idempotent`) starts failing, or a new test "add existing ticker at cap succeeds" is missing from the plan.

### Pitfall 4: Trusting the stale rationale in `backend/CLAUDE.md` and `app/db_utils.py`

**What goes wrong:** An executor reads `backend/CLAUDE.md` lines 134-146, believes the resurrection bug is live, and either (a) writes a "regression test" asserting the bug reproduces — which fails, because it does not — or (b) burns a task "fixing" `seed.py`, which is already correct.

**Why it happens:** The prose is confident, detailed, cited in three places, and wrong. See CRITICAL FINDING #1.

**How to avoid:** The plan should state, in the DATA-01 task description, that the seed gate at `db/seed.py:38-42` already prevents resurrection, so the new regression test asserts **non**-resurrection (the ticker stays deleted), and the doc-correction task is separate.

**Warning signs:** A task titled anything like "fix seed reseeding" or "prevent ticker resurrection." Nothing needs fixing there.

### Pitfall 5: Assuming `POST /api/watchlist` already returns 400

**What goes wrong:** The cap is implemented in the service, the chat path works, and the REST path returns HTTP 500 with `"Internal Server Error"` — no message reaches the user. Phase Success Criterion 3 ("rejected with a clear error") silently fails on half the surface.

**Why it happens:** CONTEXT.md D-07 asserts the handler exists. It does not — the 422s that route currently produces come from Pydantic, before the route body runs. See CRITICAL FINDING #2 for the empirical 500.

**How to avoid:** Include the `try/except ValueError → HTTPException(400, str(exc)) from exc` edit as an explicit task, and a route-level test asserting `resp.status_code == 400` **and** that the cap message appears in `resp.json()["detail"]`.

**Warning signs:** No test asserting a 400 from `POST /api/watchlist`. Note that a `TestClient` test written *without* `raise_server_exceptions=False` will surface the bug as a raised `ValueError` rather than a 500 — either way it fails, but the plan should assert the status code directly.

### Pitfall 6: Silent over-reach on the `limit` type annotation

**What goes wrong:** Changing `Query(default=None)` → `Query(default=500)` while leaving `limit: int | None` means the annotation lies (the value can never be `None`), and a reviewer may "helpfully" add back an `if limit is None` branch that is dead code.

**How to avoid:** Change the annotation to `limit: int` in the same edit.

**Warning signs:** `if limit is None:` appearing anywhere in `app/api/portfolio.py` after the change.

## Code Examples

### Complete guard test module (DATA-01)

```python
# backend/tests/test_db_connection_guard.py
# Source: prototype verified against this repo on 2026-07-29 (31 files, 1 hit, 0 false positives)
"""Structural guard: `db.get_connection()` may only be called at startup.

`get_connection()` re-runs schema creation and the (profile-gated) seed on
every call, and is the historical footgun this codebase documents at length
(see `backend/CLAUDE.md` and `app.db_utils`). Post-startup connections must
go through `app.db_utils.open_conn()` instead -- via `app.deps.db_conn` for
requests, or directly for background tasks.

This test enforces that convention statically, at the point a contributor
writes a new call site, rather than relying on prose. It uses the `ast`
module rather than a text search because this codebase *discusses*
`get_connection()` in many docstrings; a regex over file contents produces
nine false positives to one real call site.
"""

from __future__ import annotations

import ast
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
SCAN_ROOTS = ("app", "db")
TARGET = "get_connection"

#: Files permitted to call `get_connection()`.
#: - `app/main.py`: the FastAPI lifespan, the one sanctioned startup call.
#: - `db/connection.py`: defines it; `init_db()` wraps it.
#: `tests/` is outside SCAN_ROOTS entirely -- test fixtures legitimately
#: call it per-test against fresh temp-file DBs.
ALLOWED_CALLERS = {Path("app/main.py"), Path("db/connection.py")}


def _local_names_for(tree: ast.AST, target: str) -> set[str]:
    """Names bound to `target` in this module, including `import ... as` aliases."""
    names: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom):
            for alias in node.names:
                if alias.name == target:
                    names.add(alias.asname or alias.name)
    return names


def find_get_connection_calls(source: str, filename: str) -> list[int]:
    """Line numbers of every `get_connection(...)` call expression in `source`."""
    tree = ast.parse(source, filename=filename)
    bound = _local_names_for(tree, TARGET)
    lines: list[int] = []
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        func = node.func
        if isinstance(func, ast.Name) and func.id in bound:
            lines.append(node.lineno)
        elif isinstance(func, ast.Attribute) and func.attr == TARGET:
            lines.append(node.lineno)
    return sorted(lines)


def _scan() -> tuple[list[Path], list[str]]:
    """Return (scanned relative paths, violation descriptions)."""
    scanned: list[Path] = []
    violations: list[str] = []
    for root in SCAN_ROOTS:
        for path in sorted((BACKEND_DIR / root).rglob("*.py")):
            rel = path.relative_to(BACKEND_DIR)
            scanned.append(rel)
            if rel in ALLOWED_CALLERS:
                continue
            for lineno in find_get_connection_calls(
                path.read_text(encoding="utf-8"), str(path)
            ):
                violations.append(f"{rel.as_posix()}:{lineno}")
    return scanned, violations


class TestGetConnectionCallSites:
    def test_no_unsanctioned_get_connection_calls(self):
        scanned, violations = _scan()
        assert not violations, (
            "db.get_connection() called outside the sanctioned startup path:\n  "
            + "\n  ".join(violations)
            + "\n\nget_connection() re-runs schema creation and seeding. Post-startup "
            "code must use app.db_utils.open_conn() -- via app.deps.db_conn(request) "
            "in a route, or directly in a background task (see app.main._snapshot_loop). "
            "See backend/CLAUDE.md, 'DB-connection convention'."
        )

    def test_scan_actually_covered_the_source_tree(self):
        """Guard against a silently-empty scan (see RESEARCH Pitfall 2)."""
        scanned, _ = _scan()
        assert len(scanned) >= 25, f"only scanned {len(scanned)} files"
        assert Path("app/main.py") in scanned
        assert Path("db/connection.py") in scanned


class TestScannerItself:
    """Positive/negative controls: prove the scanner can still fail."""

    def test_detects_direct_import_call(self):
        src = "from db import get_connection\n\ndef bad(p):\n    return get_connection(p)\n"
        assert find_get_connection_calls(src, "<synthetic>") == [4]

    def test_detects_module_attribute_call(self):
        src = "import db\n\ndef bad(p):\n    return db.get_connection(p)\n"
        assert find_get_connection_calls(src, "<synthetic>") == [4]

    def test_detects_aliased_import_call(self):
        src = "from db import get_connection as gc\n\ndef bad(p):\n    return gc(p)\n"
        assert find_get_connection_calls(src, "<synthetic>") == [4]

    def test_ignores_docstring_and_comment_mentions(self):
        src = (
            '"""Never call get_connection() here."""\n'
            "# get_connection(p) would reseed\n"
            "def ok(p):\n"
            "    return open_conn(p)\n"
        )
        assert find_get_connection_calls(src, "<synthetic>") == []
```

### Seed-gate regression test (Finding #1 — currently missing coverage)

```python
# backend/tests/db/test_connection.py -- add to class TestIdempotentInit
def test_deleted_default_ticker_is_not_resurrected(self, db_path):
    """A user-deleted default ticker must stay deleted across reconnects.

    db.seed.seed_default_data() gates on users_profile existence, so seeding
    is a true one-time event. This pins that behavior: without the gate, the
    INSERT OR IGNORE would silently re-add AAPL on the next connection.
    """
    conn = get_connection(db_path)
    remove_watchlist_ticker(conn, "AAPL")
    conn.commit()
    conn.close()

    conn2 = get_connection(db_path)
    tickers = {row["ticker"] for row in get_watchlist(conn2)}
    conn2.close()

    assert "AAPL" not in tickers
    assert len(tickers) == len(SEED_WATCHLIST_TICKERS) - 1
```

(`remove_watchlist_ticker` needs adding to that file's `from db.crud import ...` line.)
**Verified equivalent behavior empirically:** `after delete + get_connection(): 9 tickers; AAPL present? False`.

### Route test for the watchlist cap 400 (DATA-03)

```python
# backend/tests/api/test_routes.py
def test_add_ticker_beyond_cap_returns_400(self, client):
    from app.services.watchlist import MAX_WATCHLIST_SIZE

    # Seed watchlist is 10; fill to the cap with synthetic tickers.
    filler = [f"ZZ{i:02d}" for i in range(MAX_WATCHLIST_SIZE - 10)]
    for ticker in filler:
        assert client.post("/api/watchlist", json={"ticker": ticker}).status_code == 201

    resp = client.post("/api/watchlist", json={"ticker": "PYPL"})
    assert resp.status_code == 400
    assert "full" in resp.json()["detail"].lower()

    # Idempotent re-add of an already-watched ticker still succeeds at the cap.
    assert client.post("/api/watchlist", json={"ticker": "AAPL"}).status_code == 201
```

`ZZ00`-style tickers pass `_TICKER_RE = ^[A-Z]{1,10}(\.[A-Z]{1,2})?$`? **No — that regex rejects digits.** Use letter-only fillers, e.g. `["ZA", "ZB", ...]` or `f"Z{chr(65 + i)}"`. `[VERIFIED: app/schemas.py:15]` — this is a real trap; the plan should specify letter-only filler tickers.

### Chat-path cap test (DATA-03)

```python
# backend/tests/api/test_chat.py -- pattern already used in this file:
# monkeypatch app.api.chat.call_llm to return a specific ChatLLMResponse.
def test_llm_watchlist_add_at_cap_is_reported_failed(self, client, monkeypatch):
    # ... fill watchlist to MAX_WATCHLIST_SIZE via the service or route ...
    def fake_call_llm(messages):
        return ChatLLMResponse(
            message="Adding PYPL.",
            trades=[],
            watchlist_changes=[WatchlistAction(ticker="PYPL", action="add")],
        )

    monkeypatch.setattr("app.api.chat.call_llm", fake_call_llm)
    resp = client.post("/api/chat", json={"message": "watch PYPL"})

    assert resp.status_code == 200          # never 5xx, per backend/CLAUDE.md
    change = resp.json()["watchlist_changes"][0]
    assert change["status"] == "failed"
    assert "full" in change["error"].lower()
```

No route change is needed for this to pass — `app/api/chat.py:154`'s `except Exception` already produces the `failed` entry. `[VERIFIED: codebase]`

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `INSERT OR IGNORE` seeding relying on `UNIQUE(user_id, ticker)` for idempotency | `seed_default_data()` returns early if a `users_profile` row exists | Present since commit `6b1403c` ("Agent Teams v1") — never actually shipped in the broken form on this branch | The documented resurrection bug **cannot occur**. Docs in `backend/CLAUDE.md` / `app/db_utils.py` / `CONCERNS.md` were never updated. See CRITICAL FINDING #1. `[VERIFIED: git log + empirical test]` |
| `frontend/src/lib/` missing (build-breaking `.gitignore` match) | Restored; `frontend/src/lib/api.ts` present and calls `getPortfolioHistory(200)` | Project init / Phase 1 (per `.planning/STATE.md` Accumulated Context) | Root `CLAUDE.md`'s "Missing `frontend/src/lib/` (build-breaking)" constraint is now stale. Not this phase's concern, but do not act on it. `[VERIFIED: file exists on disk]` |

**Deprecated/outdated in this repo's docs (do not trust):**
- `backend/CLAUDE.md` § "DB-connection convention" lines 134-146 — describes a bug the code prevents.
- `backend/app/db_utils.py` module docstring lines 3-19 — same.
- Root `CLAUDE.md` § Architectural Constraints, "Missing `frontend/src/lib/` directory (build-breaking)" — resolved.
- `.planning/codebase/CONCERNS.md` § "Two DB connection entry points" — impact overstated.

**Python API currency check:** `ast.walk`, `ast.Call`, `ast.Name`, `ast.Attribute`, `ast.ImportFrom` are stable public API across 3.12–3.14. The removed-in-3.12 nodes (`ast.Str`, `ast.Num`, `ast.Bytes`) are not used by the recommended implementation. Verified running on **3.14.6** locally (`uv`'s resolved interpreter) while the container ships **3.12** (`python:3.12-slim`) — the code above is valid on both. `[VERIFIED: executed]`

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | 500 snapshots ≈ 4.2 hours of history is adequate for the P&L chart | DATA-02 (from D-05) | Low — locked user decision, and the frontend requests only 200 anyway, so the default is never exercised by the app. |
| A2 | 25 tickers is an adequate cap for demo use | DATA-03 (from D-06) | Low — locked user decision. Reachable via 15 manual adds beyond the seed. |
| A3 | The `frontend/` and `test/` suites need no changes for this phase | Blast-radius analysis | Low — verified the two consumers of `/api/portfolio/history` and confirmed neither is affected. But Phase 3 (frontend tests) and Phase 4 (E2E/deploy) should re-run E2E after this phase. |
| A4 | An unbounded explicit `?limit=999999999` is acceptable | Open Question 2 | Low-Medium — D-05 explicitly preserves override behavior, so this is intentional. A verifier reading Success Criterion 2 literally ("returns a bounded result set") may flag it. Pre-empted in Open Question 2. |
| A5 | The stale-doc corrections (Finding #1, item 2) belong in this phase rather than a follow-up | CRITICAL FINDING #1 | Low — they are 2 prose edits in files this phase already touches conceptually. If the user prefers to keep the phase minimal, drop them; the regression test (item 1) is the part that matters. |

## Open Questions

1. **Should `app/main.py:89`'s `get_connection(db_path)` become `open_conn(db_path)`?**
   - What we know: the lifespan calls `init_db(db_path)` at line 87, then two lines later calls `get_connection(db_path)` at line 89 purely to read the watchlist for `source.start(tickers)`. Since `init_db` has already created + seeded, `open_conn(db_path)` would work identically and would leave `db/connection.py` as the *only* file in `app/` + `db/` calling `get_connection` — tightening the guard's allowlist to a single entry.
   - What's unclear: D-01 explicitly names "`app/main.py`'s lifespan" as an allowed call site, so this is not required. There is no behavioral difference today (the seed gate makes the second call a no-op beyond a redundant `executescript`).
   - Recommendation: **Do it, as a small optional task**, and drop `app/main.py` from `ALLOWED_CALLERS`. It costs one line, makes the guard strictly stronger, and removes a redundant schema re-execution at every startup. If the planner prefers to stay minimal, keep the allowlist as specified — both are correct.

2. **Success Criterion 2 says "returns a bounded result set" — is `?limit=999999999` a gap?**
   - What we know: D-05 locks "explicit query param still overrides this," so an explicit huge limit intentionally returns everything. The *default* (no-param) path is bounded at 500.
   - What's unclear: whether the verifier will read Success Criterion 2 as "bounded in all cases."
   - Recommendation: implement per D-05 (no `le=` clamp) and have the plan state explicitly in the DATA-02 task that the bound applies to the default path by design, citing D-05. If the user later wants a hard ceiling, `Query(..., le=5000)` is a one-token change — note it, do not do it.

3. **Where should the stale-doc corrections land?**
   - What we know: `backend/CLAUDE.md` and `app/db_utils.py`'s docstring both describe a non-existent bug (Finding #1). Phase 1's HYG-03 set the precedent of correcting stale `backend/CLAUDE.md` claims.
   - What's unclear: whether this milestone wants doc corrections inside DATA-01 or as separate hygiene work.
   - Recommendation: fold into the DATA-01 plan as a final task. The guard test's own docstring will otherwise contradict the file it points readers to.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| `uv` | All backend commands | ✓ | 0.11.21 | — |
| Python (via `uv run`) | pytest, ruff, `ast` | ✓ | 3.14.6 locally / 3.12 in container | — |
| `python` on bare PATH | — | ✗ | — | **Use `uv run python ...`** — bare `python` hits the Windows Store alias stub and exits 49 |
| pytest + pytest-asyncio + pytest-cov + httpx | Backend test suite | ✓ | pytest 8.3+, asyncio auto mode | — |
| ruff | Lint gate | ✓ | ≥0.7.0, `All checks passed!` | — |
| git | Commits | ✓ | 2.54.0.windows.1 | — |
| Docker | Not needed this phase (Phase 4 owns DEPLOY-*) | not checked | — | — |
| Node/npm | Not needed this phase (backend-only) | not checked | — | — |

**Missing dependencies with no fallback:** None.
**Missing dependencies with fallback:** Bare `python` — every plan task must invoke the interpreter as `uv run python` or `uv run --extra dev pytest`, run from `backend/`.

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | pytest 8.3+ with pytest-asyncio (`asyncio_mode = "auto"`, function-scoped loop) |
| Config file | `backend/pyproject.toml` → `[tool.pytest.ini_options]` (`testpaths = ["tests"]`) |
| Quick run command | `cd backend && uv run --extra dev pytest tests/<file> -q` (~2-3s) |
| Full suite command | `cd backend && uv run --extra dev pytest -q` (**verified: 192 passed in 6.14s**) |
| Lint gate | `cd backend && uv run --extra dev ruff check app/ db/ tests/` (**verified: All checks passed!**) |
| Baseline | **192/192 green, ruff clean** as of 2026-07-29 `[VERIFIED: executed]` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| DATA-01 | No `get_connection()` call outside `app/main.py` + `db/connection.py` | unit (static) | `uv run --extra dev pytest tests/test_db_connection_guard.py::TestGetConnectionCallSites -q` | ❌ Wave 0 (new file) |
| DATA-01 | Scanner detects direct / attribute / aliased calls; ignores prose | unit (control) | `uv run --extra dev pytest tests/test_db_connection_guard.py::TestScannerItself -q` | ❌ Wave 0 (new file) |
| DATA-01 | Scan is non-trivial (≥25 files, includes `app/main.py`) | unit (control) | `uv run --extra dev pytest tests/test_db_connection_guard.py::TestGetConnectionCallSites::test_scan_actually_covered_the_source_tree -q` | ❌ Wave 0 (new file) |
| DATA-01 | Deleted default ticker is not resurrected by a repeat `get_connection()` | unit | `uv run --extra dev pytest tests/db/test_connection.py -q` | ✅ file exists, test missing |
| DATA-02 | `GET /api/portfolio/history` with no `?limit` returns ≤500 rows | integration | `uv run --extra dev pytest tests/api/test_routes.py -k history -q` | ✅ file exists, test missing |
| DATA-02 | Explicit `?limit=N` still overrides the default | integration | `uv run --extra dev pytest tests/api/test_routes.py -k history -q` | ✅ file exists, test missing |
| DATA-02 | Existing history tests (1 snapshot / 0 snapshots) still pass | integration | `uv run --extra dev pytest tests/api/test_routes.py -k history -q` | ✅ exists (`test_routes.py:81,89`) |
| DATA-03 | Service raises `ValueError` when adding a *new* ticker at the cap | unit | `uv run --extra dev pytest tests/services/test_watchlist_service.py -q` | ✅ file exists, test missing |
| DATA-03 | Re-adding an *existing* ticker at the cap still succeeds (idempotency) | unit | `uv run --extra dev pytest tests/services/test_watchlist_service.py -q` | ✅ file exists, test missing |
| DATA-03 | `POST /api/watchlist` at cap → **400** with the cap message in `detail` | integration | `uv run --extra dev pytest tests/api/test_routes.py -k watchlist -q` | ✅ file exists, test missing |
| DATA-03 | LLM `watchlist_changes` add at cap → 200 with `status="failed"` + error text | integration | `uv run --extra dev pytest tests/api/test_chat.py -q` | ✅ file exists, test missing |
| QUAL-01 | Full suite green (192 baseline + new tests) | suite | `uv run --extra dev pytest -q` | ✅ |

### Sampling Rate

- **Per task commit:** the single targeted file command from the table above (2-3s), plus `uv run --extra dev ruff check app/ db/ tests/`.
- **Per wave merge:** `cd backend && uv run --extra dev pytest -q` — full suite, ~6s. Cheap enough to run every time; there is no reason to sample less frequently.
- **Phase gate:** full suite green (≥192 passing, count strictly greater than 192 since every requirement adds tests) **and** ruff clean, before `/gsd:verify-work`.

### Wave 0 Gaps

- [ ] `backend/tests/test_db_connection_guard.py` — new file; covers DATA-01. No framework install needed.
- [ ] No other gaps. pytest, pytest-asyncio, httpx, ruff, and all fixtures (`tmp_path`-based `db_path`, `client`, `conn`, `cache`, `FakeMarketDataSource`) already exist and are in use. No `conftest.py` changes are required — the guard test needs no fixtures, and every other new test reuses an existing conftest.

## Security Domain

Security posture for this phase is narrow: it is backend-only, adds no new endpoint, no new input surface, and no new dependency. Two of the three changes are *hardening* controls in their own right.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | Single-user localhost by explicit design (PLAN.md §2, root CLAUDE.md § Constraints). Out of scope per `.planning/PROJECT.md`. |
| V3 Session Management | no | No sessions exist. |
| V4 Access Control | no | No auth model; `user_id="default"` hardcoded throughout. Documented, accepted risk. |
| V5 Input Validation | **yes** | Pydantic v2 `field_validator` + `normalize_ticker` (`app/schemas.py`) already validate ticker shape. **DATA-03's cap is a resource-bound validation control** — it belongs to this category. **DATA-02's `limit` bound is a response-size control** — same category. Continue using `Query(gt=0)` rather than hand-rolled bounds. |
| V6 Cryptography | no | No crypto in this phase. |
| V7 Error Handling & Logging | **yes** | Error messages must not leak internals. Finding #2's fix converts an unhandled-exception 500 (which in a debug configuration could expose a traceback) into a controlled 400 with a curated message — a net improvement. Keep the message business-level, never include a path or stack. |
| V12 Files & Resources | **yes (advisory)** | The guard test reads source files under `BACKEND_DIR` with `rglob` — a fixed, code-controlled root, no user input. No traversal risk. |
| V13 API & Web Service | **yes** | `GET /api/portfolio/history` currently permits an unbounded response. DATA-02 bounds the default path. See the STRIDE table. |

### Known Threat Patterns for FastAPI + SQLite (this phase's surface)

| Pattern | STRIDE | Standard Mitigation | Status after this phase |
|---------|--------|---------------------|------------------------|
| Unbounded response / memory amplification on `GET /api/portfolio/history` | Denial of Service | Default + maximum page size on list endpoints | **Partially mitigated.** Default path bounded at 500 (D-05). Explicit `?limit=999999999` still unbounded by design — see Open Question 2. |
| Resource exhaustion via unbounded watchlist (each ticker multiplies per-tick GBM work and SSE payload size for *every* connected client) | Denial of Service | Hard cap on collection size, enforced server-side at the single write path | **Mitigated** by DATA-03. Note this is the concrete DoS vector `.planning/codebase/CONCERNS.md` identified. |
| LLM-driven action amplification (a model or prompt-injected input adding hundreds of tickers) | Denial of Service / Tampering | Server-side validation applied to LLM actions on the *same* code path as human actions | **Mitigated** by DATA-03 — because the cap sits in `app/services/watchlist.py`, the LLM cannot bypass it. This is precisely why the check must not live in the route layer. |
| SQL injection | Tampering | Parameterized queries only | **Already mitigated** — every statement in `db/crud.py` uses `?` placeholders; verified by reading the full module. This phase adds no SQL. |
| Information disclosure via unhandled exception | Information Disclosure | Catch domain errors at the route boundary; return curated messages | **Improved** by Finding #2's fix (500 → 400 with a business-level message). |
| Unauthenticated access to every endpoint | Spoofing / Elevation | Auth or network isolation | **Unchanged and out of scope** — documented accepted risk (localhost-only, `.planning/PROJECT.md` Out of Scope). Do not add auth in this phase. |

**No new attack surface is introduced by this phase.** The guard test executes only at test time and reads only repo-controlled files.

## Sources

### Primary (HIGH confidence — verified by execution in this session)
- `backend/db/seed.py`, `backend/db/connection.py`, `backend/app/db_utils.py`, `backend/app/deps.py`, `backend/app/main.py`, `backend/app/api/{portfolio,watchlist,chat}.py`, `backend/app/services/{portfolio,watchlist}.py`, `backend/app/schemas.py`, `backend/db/crud.py` — read in full
- `backend/tests/conftest.py`, `tests/api/conftest.py`, `tests/db/conftest.py`, `tests/services/conftest.py`, `tests/db/test_connection.py`, `tests/services/test_watchlist_service.py` — read in full
- **Executed:** AST scanner prototype over `backend/app` + `backend/db` → 31 files, 1 call site (`app/main.py:89`), 0 false positives
- **Executed:** AST scanner against 4 synthetic files → detected direct-import, module-attribute, and aliased-import calls; ignored docstring mention
- **Executed:** `grep -rn "get_connection(" --include="*.py" app db` → 10 matches, 9 in prose
- **Executed:** resurrection probe against a temp DB → `after delete + get_connection(): 9 tickers; AAPL present? False`
- **Executed:** `TestClient` probe with a monkeypatched service `ValueError` on `POST /api/watchlist` → `STATUS: 500`
- **Executed:** `uv run --extra dev pytest -q` → `192 passed in 6.14s`; `ruff check app/ db/ tests/` → `All checks passed!`
- **Executed:** `git log --follow -- backend/db/seed.py` → single commit `6b1403c`
- **Executed:** `uv --version` → 0.11.21; `uv run python -c "import sys; print(sys.version)"` → 3.14.6

### Secondary (MEDIUM confidence — read, not executed)
- `backend/CLAUDE.md`, root `CLAUDE.md`, `planning/PLAN.md` (§7 schema, §8 endpoints) — project contract; note the stale sections flagged in State of the Art
- `.planning/codebase/CONCERNS.md`, `.planning/REQUIREMENTS.md`, `.planning/STATE.md`, `.planning/config.json`, `02-CONTEXT.md`
- `frontend/src/hooks/usePortfolioHistory.ts`, `frontend/src/lib/api.ts:64`, `test/tests/05-visualization.spec.ts:48-61`

### Tertiary (LOW confidence)
- None. No external web sources were needed — this phase's questions were fully answerable from the codebase plus the Python standard library, and every answer was verified by execution.

## Metadata

**Confidence breakdown:**
- Standard stack: **HIGH** — stdlib only, no new dependencies; the one non-obvious choice (AST over regex) was decided by running both against the actual file set.
- Architecture: **HIGH** — every placement decision (route vs service vs crud) is grounded in an explicit, quoted rule from `backend/CLAUDE.md` / `db/crud.py`'s docstring, and the single-call-site claim for `add_ticker_to_watchlist` was verified by reading both callers.
- Pitfalls: **HIGH** — Pitfalls 1, 3, 5 were each empirically demonstrated; Pitfall 2 is a well-known architecture-test failure mode with a concrete mitigation; Pitfalls 4 and 6 follow directly from the two critical findings.
- Critical findings: **HIGH** — both were reproduced by running code against this repository, not inferred from reading.

**Research date:** 2026-07-29
**Valid until:** 2026-08-28 (30 days — stdlib + internal-codebase facts are stable; re-verify only if `backend/db/seed.py`, `backend/app/api/watchlist.py`, or `backend/app/api/portfolio.py` change before execution)
