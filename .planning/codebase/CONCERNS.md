# Codebase Concerns

**Analysis Date:** 2026-07-27

## Merge Integrity (agent-teams → finally-gsd)

The merge commit `20c7e61` ("Merge branch 'agent-teams' into finally-gsd") brought the full-stack implementation (frontend, `backend/app/api`, `backend/app/llm`, `backend/app/services`, `backend/db`, Docker/scripts) on top of the pre-existing market-data-only backend (`backend/app/market/`). This was checked specifically for duplication, orphaned modules, and stale build artifacts:

- **No code duplication found.** `backend/app/market/` (simulator, Massive client, price cache, SSE stream) is imported cleanly by the new layers (`app/main.py`, `app/services/portfolio.py`, `app/services/watchlist.py`) rather than reimplemented. `backend/app/db_utils.py` (new, request-scoped `open_conn`) and `backend/db/connection.py` (pre-existing, `get_connection`) are deliberately distinct — see "Two DB entry points" below — not accidental duplicates.
- **No orphaned modules found.** Every file under `backend/app/` and `backend/db/` is imported and covered by tests; `backend/tests/market/` (pre-existing) and `backend/tests/{api,db,llm,services}/` (new) all pass together (192/192, see below).
- **`__pycache__` directories present on disk are not a merge artifact** — they are `.gitignore`d (`__pycache__/` at line 2 of the root `.gitignore`) and were regenerated locally by running the test suite; `git ls-files` confirms none are tracked.
- **One stale/orphaned doc comment found:** `backend/CLAUDE.md`'s "API Layer" section says *"Static frontend serving is **not** wired yet -- see the `# TODO` in `app/main.py`"*. This is no longer true — `backend/app/main.py:132-136` already mounts `frontend/out/` via `StaticFiles`, registered after the `/api/*` routers exactly as the stale comment describes as future work. The TODO comment itself is gone from `main.py`; only the CLAUDE.md prose wasn't updated to match. Low risk (doesn't affect behavior) but will mislead a future agent reading `backend/CLAUDE.md` into thinking static serving needs to be built.
- **`backend/market_data_demo.py`** (rich-terminal demo script, root of `backend/`) is a leftover of the market-data-only era. It is still referenced intentionally in `backend/CLAUDE.md`'s "Demo" section and still runs (`uv run market_data_demo.py`), so it is not dead code, but it has no relationship to the full-stack app (no DB, no API, no chat) and could confuse a reader looking for the "real" entry point (`app/main.py`). Consider moving it under `backend/scripts/` or `backend/dev/` to visually separate it from production code.

## Tech Debt

**Two DB connection entry points, easy to misuse:**
- Issue: `db.get_connection()` (`backend/db/connection.py`) does schema-creation-and-seed on every call, while `app.db_utils.open_conn()` (`backend/app/db_utils.py`) is a plain connection opener with no seeding. Both exist deliberately (documented at length in both files' docstrings and in `backend/CLAUDE.md`), but a future contributor adding a new route or background task can easily reach for `db.get_connection()` out of habit (it's the one demonstrated in the module's own usage example) and silently reintroduce the bug this split was built to avoid: resurrecting a user-deleted default watchlist ticker on the very next request, because `INSERT OR IGNORE ... UNIQUE(user_id, ticker)` is a no-op only until that row is deleted.
- Files: `backend/db/connection.py`, `backend/app/db_utils.py`, `backend/app/deps.py`, `backend/app/main.py:35-55` (`_snapshot_loop` uses `open_conn` directly, not `db_conn`).
- Impact: A silent data-correctness bug (deleted default tickers reappearing), not a crash — easy to miss in review since both call patterns "work" in isolation.
- Fix approach: Rename one of the two functions to make the footgun visible at the call site (e.g. `get_connection_and_seed()` vs `open_connection()`), or have `app.deps.db_conn` be the only sanctioned way to get a connection outside of startup, enforced via a lint rule / grep-based CI check that `db.get_connection` is only called from `app/main.py`'s lifespan and `tests/`.
- **Resolved in Phase 2 (DATA-01).** Two corrections to the assessment above. First, the impact was overstated: the resurrection scenario is **not reachable today**, because `seed_default_data()` (`backend/db/seed.py`) gates the entire seed on the existence of a `users_profile` row and returns early, making seeding a true one-time event — `INSERT OR IGNORE` never re-runs after first init. That behavior is now pinned by `backend/tests/db/test_connection.py::TestIdempotentInit::test_deleted_default_ticker_is_not_resurrected`. The real cost of a misplaced `get_connection()` call is wasted work (`executescript(schema.sql)` + a `SELECT` per request), plus making watchlist correctness depend on that single early return. Second, the "enforced via a lint rule / grep-based CI check" fix approach was implemented as a **test** rather than a lint rule or CI script: `backend/tests/test_db_connection_guard.py` parses every `.py` file under `backend/app/` and `backend/db/` with `ast` (a grep produces nine false positives to one real call site) and fails the suite on any call outside `app/main.py` and `db/connection.py`. Neither function was renamed, and no runtime guard was added — `get_connection()` keeps its documented "safe to call repeatedly" contract, which `tests/db/conftest.py` and `tests/services/conftest.py` both rely on.

**Unbounded growth of append-only tables:**
- Issue: `trades`, `portfolio_snapshots`, and `chat_messages` are never pruned. `portfolio_snapshots` gets a new row every 30 seconds (`backend/app/main.py:32,42-54`, `SNAPSHOT_INTERVAL_SECONDS = 30.0`) plus one per trade (`backend/app/services/portfolio.py:173-174`), forever, for as long as the container runs.
- Files: `backend/db/schema.sql`, `backend/app/main.py`, `backend/app/services/portfolio.py`.
- Impact: For a course/demo project with a short-lived container this is harmless. For a long-running deployment, `db/finally.db` grows without bound (~2,880 snapshot rows/day) and `GET /api/portfolio/history` (`backend/app/api/portfolio.py`) has no default `limit`, so the unpaginated case returns the entire history and the frontend chart re-renders on an ever-growing array.
- Fix approach: Add a retention policy (e.g. downsample snapshots older than N days) or a default `limit` on `get_portfolio_snapshots`/`GET /api/portfolio/history` if this ever runs as a long-lived service.

**No watchlist size limit:**
- Issue: `POST /api/watchlist` (`backend/app/api/watchlist.py`) and the LLM's `watchlist_changes` (`backend/app/api/chat.py:150-151`) can add arbitrarily many tickers — there is no cap enforced in `app/services/watchlist.py` or `app/schemas.py`.
- Files: `backend/app/api/watchlist.py`, `backend/app/services/watchlist.py`, `backend/app/schemas.py`.
- Impact: A large watchlist increases per-tick work in the SSE broadcast (`backend/app/market/stream.py`) and in the simulator's per-ticker GBM update (`backend/app/market/simulator.py`), and enlarges every `/api/stream/prices` SSE payload (all tickers are pushed each tick). Not a problem at the demo scale (10-30 tickers) but has no guardrail if the LLM or a script adds hundreds.
- Fix approach: Add a `MAX_WATCHLIST_SIZE` constant enforced in `add_ticker_to_watchlist`, surfaced as a normal `ValueError`/400 the same way ticker normalization errors are today.

## Known Bugs

**None currently reproducible.** The one previously-known bug on this branch — a price-history array mutation crash in `PriceStreamContext` ("array becomes non-extensible after ~264 pushes") — is already fixed at `frontend/src/context/PriceStreamContext.tsx:70-78` (commit `2ee0e62`, "Fix price-history array mutation crash in PriceStreamContext"), which now rebuilds a fresh array each tick instead of mutating in place. Left as a documented fragile pattern below since the underlying constraint (don't mutate arrays handed to Recharts) is easy to reintroduce.

## Security Considerations

**No authentication on any endpoint:**
- Risk: Every `/api/*` route (portfolio, trade execution, watchlist, chat) is unauthenticated and operates on the hardcoded `user_id="default"`. Anyone who can reach port 8000 can trade, chat (incurring LLM API cost against the owner's `OPENROUTER_API_KEY`), and change the watchlist.
- Files: `backend/app/api/portfolio.py`, `backend/app/api/watchlist.py`, `backend/app/api/chat.py`, `backend/db/crud.py` (`DEFAULT_USER_ID` threaded through everywhere).
- Current mitigation: None — this is an explicit, documented design choice for a single-user local/demo app (PLAN.md section 2: "No login, no signup"). Acceptable for the stated scope (localhost course project), not acceptable if deployed publicly as-is.
- Recommendations: If deployed beyond localhost/trusted network, add at minimum a shared-secret header or reverse-proxy auth in front of the container before exposing it; do not add multi-user auth to the app itself without also revisiting the single-connection-per-request DB model.

**LLM auto-executes trades and watchlist changes with no confirmation and no per-request rate limit:**
- Risk: `POST /api/chat` (`backend/app/api/chat.py:95-163`) executes every trade/watchlist action the model returns, unconditionally. This is explicitly by design (PLAN.md section 9, "zero stakes, fake money"), and validation (`TradeError` for insufficient cash/shares) still applies — but there is no rate limit on `/api/chat`, so a scripted flood of requests could run up real OpenRouter/Cerebras API costs quickly since `OPENROUTER_API_KEY` is a single shared server-side credential.
- Files: `backend/app/api/chat.py`, `backend/app/llm/client.py`.
- Current mitigation: None.
- Recommendations: Add basic rate limiting on `/api/chat` if this is ever exposed outside localhost.

**Secrets handling looks correct:**
- `.env` is git-ignored (`.gitignore`, `.dockerignore`) with `.env.example` committed and free of real values. `backend/app/llm/client.py` never logs the API key; `OPENROUTER_API_KEY` is read implicitly by LiteLLM from the process environment, never passed through application logs. `LLMResponseError.raw` (raw model output, not secrets) is logged at `warning` level on malformed responses (`backend/app/llm/client.py:73`) — fine, since it's model output, not user PII or credentials.

## Performance Bottlenecks

**Frontend price-history rebuild is O(n) per ticker per SSE tick:**
- Problem: `PriceStreamContext.tsx:75-78` rebuilds a new array (`[...prevPoints.slice(1), point]` or `[...prevPoints, point]`) for every ticker on every ~500ms SSE tick, capped at `MAX_HISTORY_POINTS = 480`.
- Files: `frontend/src/context/PriceStreamContext.tsx`.
- Cause: Necessary trade-off to avoid the Recharts non-extensible-array crash (see "Known Bugs" above) — copy-on-write was the fix, but it means up to `480 * watchlist_size` element copies every 500ms once history is full.
- Improvement path: Fine at the documented ~10-30 ticker scale (PLAN.md default watchlist is 10). If the watchlist size limit above is not added and someone grows the watchlist significantly, this is the first place to look for main-thread jank.

**Massive API polling interval is a fixed constant, not tier-aware:**
- Problem: PLAN.md section 6 specifies different poll intervals depending on Massive API pricing tier (15s free tier vs 2-15s paid). Confirm the actual interval used in `backend/app/market/massive_client.py` is configurable rather than hardcoded to the free-tier-safe value, before assuming faster polling is available on a paid key.
- Files: `backend/app/market/massive_client.py`.
- Impact: Low — simulator is the default path and what's exercised by tests; this only matters if `MASSIVE_API_KEY` is set.

## Fragile Areas

**Chart data arrays must never be mutated in place:**
- Files: `frontend/src/context/PriceStreamContext.tsx`, `frontend/src/components/chart/MainChart.tsx`, `frontend/src/components/watchlist/Sparkline.tsx`.
- Why fragile: Recharts holds a reference to the `data` array passed via props; `Array.prototype.push`/`splice` in place on that same reference previously crashed after ~264 mutations (array goes non-extensible). The current fix (copy-on-write in `PriceStreamContext`) is correct but easy to accidentally reintroduce if a future change (e.g. adding a new consumer of `getHistory()`) mutates the returned array instead of treating it as read-only.
- Safe modification: Treat every array returned from `usePriceStream().getHistory(ticker)` as immutable; always derive new arrays rather than mutating.
- Test coverage: No frontend test currently exercises >264 ticks to catch a regression of this specific bug; `usePriceFlash.test.ts` covers flash-animation timing but not sustained history accumulation.

**Two-path DB connection convention (see Tech Debt above) is easy to violate silently:**
- Files: `backend/db/connection.py`, `backend/app/db_utils.py`.
- Why fragile: Both `get_connection()` and `open_conn()` "work" (return a valid, usable `sqlite3.Connection`) in any test or manual check that doesn't specifically delete a default watchlist ticker first — so a regression here would not be caught by casual testing, only by the specific `tests/db/test_connection.py` / `tests/api/` scenarios that exercise delete-then-reconnect.
- Safe modification: Any new module that needs a DB connection outside of `app/main.py`'s lifespan should go through `app.deps.db_conn` (routes) or `app.db_utils.open_conn` (background tasks) — never `db.get_connection` post-startup.
- Test coverage: Present and adequate (`backend/tests/db/test_connection.py`), but only because the original bug was deliberately documented and tested for — the safety net depends on that convention being read and followed, not on a structural guard (e.g. a lint rule) preventing misuse.
- **Resolved in Phase 2 (DATA-01).** The "depends on the convention being read and followed" gap is closed: `backend/tests/test_db_connection_guard.py` is the structural guard this entry called for, failing the suite on any `get_connection()` call site under `backend/app/` or `backend/db/` outside `app/main.py` and `db/connection.py`. The stated fragility is also milder than assessed — the `users_profile` seed gate in `backend/db/seed.py` means a stray `get_connection()` call costs redundant schema/seed work, not silent ticker resurrection; `test_deleted_default_ticker_is_not_resurrected` (same file as above) now covers the delete-then-reconnect scenario explicitly rather than leaving it implied.

## Scaling Limits

**Single SQLite file, one connection per request:**
- Current capacity: Fine for the single-user, localhost design (PLAN.md section 3's stated rationale for SQLite over Postgres). Each request opens and closes its own connection (`app.deps.db_conn`); SQLite's file-level locking serializes concurrent writers.
- Limit: This does not scale to true multi-user concurrent write load (e.g. many simultaneous trades) without contention/locking errors — but per PLAN.md this is explicitly out of scope ("no auth = no multi-user").
- Scaling path: The schema's `user_id` column (defaulted to `"default"` everywhere) is explicitly forward-compatible with multi-user, but the connection-per-request-against-one-file model and the hardcoded hardcoded-to-"default" call sites throughout `backend/app/services/*` and `backend/app/api/*` would all need to thread a real `user_id` before that becomes usable, and SQLite itself would likely need to be swapped for a server-based DB under real concurrent multi-user write load.

## Repository Hygiene

**`test/node_modules/` is committed to git (18 MB, 64 files):**
- Issue: `git ls-files test/node_modules | wc -l` returns 64 tracked files (Playwright test-runner package under `test/node_modules/`), despite `test/.gitignore` listing `node_modules/`. These were added in commit `a912b51` ("Start of GSD process"), before `test/.gitignore` existed or was in effect, and have not been removed since — including across the `agent-teams` merge.
- Files: `test/node_modules/**` (tracked; e.g. `test/node_modules/@playwright/test/*`, `test/node_modules/playwright-core/*`).
- Impact: Repository bloat (18 MB of dependency code checked into version control) and drift risk — a `npm install` in `test/` will update `test/package-lock.json` but not necessarily match what's already committed under `test/node_modules/`, and anyone cloning the repo gets stale vendored binaries instead of installing fresh.
- Fix approach: `git rm -r --cached test/node_modules` and commit; `test/.gitignore` already correctly excludes it going forward, so no further gitignore change is needed.

**`.planning/codebase/` has partially-applied changes from a prior mapping run:**
- Issue: At the time of this analysis, `git status` shows `ARCHITECTURE.md`, `CONCERNS.md` (this file, being freshly regenerated), `CONVENTIONS.md`, `STRUCTURE.md`, and `TESTING.md` as deleted-but-uncommitted, while `INTEGRATIONS.md` and `STACK.md` show as modified-but-uncommitted. This reflects an in-progress codebase mapping refresh, not a merge artifact — flagged here only so it isn't mistaken for stray repo drift by the next reader of `git status`.
- Files: `.planning/codebase/*.md`.
- Impact: None on application behavior; purely a documentation-generation-in-progress state.

## Test Coverage Gaps

**Most frontend components have no tests:**
- What's not tested: `MainChart.tsx`, `ChatMessageBubble.tsx`, `ChatPanel.tsx` (has a test file but coverage is partial — see below), `ConnectionDot.tsx`, `Header.tsx`, `PnlChart.tsx`, `PortfolioHeatmap.tsx`, `PositionsTable.tsx` (has a test file), `TickerTape.tsx`, `TradeBar.tsx`, `Sparkline.tsx`, `WatchlistPanel.tsx`/`WatchlistRow.tsx` (have test files), `PriceStreamContext.tsx`, `usePortfolio.ts`, `usePortfolioHistory.ts`, `useWatchlist.ts`.
- Files: `frontend/src/components/**/*.tsx` (13 of 18 component files have no `.test.tsx` sibling); `frontend/src/hooks/usePortfolio.ts`, `usePortfolioHistory.ts`, `useWatchlist.ts` (only `usePriceFlash.ts` has a test).
- Risk: `TradeBar.tsx` (buy/sell input validation) and `PortfolioHeatmap.tsx`/`PnlChart.tsx` (P&L-color-coding logic) are the highest-value gaps — a regression in trade input validation or in green/red P&L coloring would only be caught by the (comprehensive) E2E suite in `test/tests/`, not by a fast unit test.
- Priority: Medium — the E2E suite (`test/tests/01-fresh-start.spec.ts` through `07-sse-resilience.spec.ts`) covers the corresponding user-facing behavior end-to-end, so this is a speed/isolation gap for development, not an unguarded behavior gap for the shipped product.

**Backend test suite is comprehensive and currently green:**
- 192/192 tests pass (`uv run --extra dev pytest -q`, backend/tests/{api,db,llm,market,services}/). No coverage gap identified in the backend layer; `app/llm/client.py`'s real (un-mocked) network path is explicitly excluded from the automated suite by design (see `backend/CLAUDE.md`'s "LLM / Chat API" section) and was hand-verified once instead — acceptable given the cost/nondeterminism of testing a real LLM call, but means a provider-side response-shape change (e.g. OpenRouter/Cerebras altering how `gpt-oss-120b` returns structured output) would not be caught by CI until the mocked/monkeypatched assumptions in `tests/llm/test_client.py` are updated to match.

---

*Concerns audit: 2026-07-27*
