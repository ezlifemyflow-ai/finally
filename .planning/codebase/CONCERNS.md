# Codebase Concerns

**Analysis Date:** 2026-07-27

## Project Status Context

This codebase is in an early, partial state relative to `planning/PLAN.md`. Only the market data subsystem (`backend/app/market/`) is implemented, tested, and reviewed (see `planning/MARKET_DATA_SUMMARY.md`). Everything else described in the plan — the FastAPI app itself, the database layer, portfolio/watchlist/chat API routes, LLM integration, the entire `frontend/` (Next.js) project, Docker packaging, start/stop scripts, and E2E test specs — does not yet exist in the repository. This document focuses on concrete gaps, risky patterns, and hygiene issues found in what does exist, plus the structural gaps that will block a working end-to-end app.

## Tech Debt

**No FastAPI application entry point:**
- Issue: `backend/app/market/` contains a fully working market-data module (cache, simulator, Massive client, SSE router factory), but there is no `app/main.py` (or equivalent) that instantiates a `FastAPI()` app, wires up `create_stream_router()`, mounts static frontend files, or exposes `/api/health`. Running the backend as a server is not currently possible.
- Files: `backend/app/` (no `main.py`/`app.py` present), `backend/app/market/stream.py` (router factory exists but is never invoked anywhere)
- Impact: Nothing in `planning/PLAN.md` section 8 (API Endpoints) beyond the SSE stream is implemented. The app cannot be started end-to-end.
- Fix approach: Add `backend/app/main.py` that creates the FastAPI app, initializes `PriceCache`/`create_market_data_source()` on startup (lifespan handler), includes `create_stream_router(cache)`, and mounts the built frontend as static files per PLAN.md section 3.

**Database layer referenced but not present in source control:**
- Issue: `backend/db/` contains only `__pycache__/` with compiled bytecode for `connection.cpython-314.pyc`, `crud.cpython-314.pyc`, and `seed.cpython-314.pyc` — but the corresponding `.py` source files do not exist on disk, and `git ls-files backend/db` returns nothing (the directory was never committed). This strongly suggests a database module (matching PLAN.md section 7's schema: `users_profile`, `watchlist`, `positions`, `trades`, `portfolio_snapshots`, `chat_messages`) was written and run locally at some point but lost or never staged/committed.
- Files: `backend/db/__pycache__/*.pyc` (stale artifacts only)
- Impact: Potential lost work. No lazy-init database module currently exists to create schema or seed data, so portfolio/trade/watchlist/chat features have no persistence layer to build on.
- Fix approach: Investigate whether the original `connection.py`/`crud.py`/`seed.py` exist elsewhere (another branch, stash, or local backup) before rewriting from scratch. Delete the orphaned `__pycache__` directory once resolved to avoid confusion. Ensure new files are `git add`ed as soon as they are created.

**Frontend project does not exist:**
- Issue: `frontend/` is a completely empty directory (no `package.json`, no source files). PLAN.md section 10 and the README describe a full Next.js/TypeScript/Tailwind static-export app with watchlist, charts, heatmap, chat panel, etc.
- Files: `frontend/` (empty)
- Impact: There is no UI. The single-container deployment model (PLAN.md section 3, 11) cannot be built since there is no static export to bundle into the Docker image.
- Fix approach: Scaffold the Next.js project per PLAN.md section 10 with `output: 'export'` configured from the start to avoid later rework.

**No Docker packaging or start/stop scripts:**
- Issue: PLAN.md section 11 specifies a multi-stage `Dockerfile`, `docker-compose.yml`, and `scripts/start_mac.sh` / `stop_mac.sh` / `start_windows.ps1` / `stop_windows.ps1`. None of these exist in the repo (`Dockerfile`, `docker-compose.yml` absent; `scripts/` directory absent).
- Files: repo root (missing `Dockerfile`), missing `scripts/`
- Impact: The "single Docker command" quick-start promised in `README.md` is not runnable today.
- Fix approach: Add the multi-stage Dockerfile and platform scripts once backend/frontend are functional enough to build.

**Missing `.env.example`:**
- Issue: `README.md`'s Quick Start instructs `cp .env.example .env`, and PLAN.md's directory structure lists `.env.example` as a committed file, but no such file exists in the repo root.
- Files: repo root (missing `.env.example`)
- Impact: New contributors following the README's own instructions will hit a "file not found" immediately.
- Fix approach: Add `.env.example` with `OPENROUTER_API_KEY=`, `MASSIVE_API_KEY=`, `LLM_MOCK=false` placeholders, matching PLAN.md section 5.

**E2E test infrastructure incomplete:**
- Issue: `test/` contains an installed `node_modules/@playwright` toolchain and a stray `test/test-results/.last-run.json`, but no actual spec files, `playwright.config.ts`, or `docker-compose.test.yml` as described in PLAN.md section 12.
- Files: `test/` (only `node_modules/` and `test-results/` present)
- Impact: No E2E coverage exists yet; the directory looks initialized but has no tests to run.
- Fix approach: Add `playwright.config.ts`, spec files under `test/`, and `docker-compose.test.yml` once the app is deployable.

## Known Bugs

**Unguarded Cholesky decomposition in the market simulator:**
- Symptoms: `GBMSimulator._rebuild_cholesky()` calls `np.linalg.cholesky(corr)` with no `try/except`. `numpy.linalg.LinAlgError` is raised if the correlation matrix is ever not positive-definite.
- Files: `backend/app/market/simulator.py:154-172`
- Trigger: Current hardcoded correlation values (0.6 tech, 0.5 finance, 0.3 cross/TSLA) keep the matrix well-conditioned for the known ticker set, but there is no validation preventing a future change to `seed_prices.py` (e.g., adding a correlation value close to 1.0, or introducing duplicate/degenerate tickers) from producing a matrix that fails decomposition. `add_ticker()`/`remove_ticker()` calls this on every watchlist change, so a bad ticker/correlation combination would crash the background simulator loop.
- Workaround: `SimulatorDataSource._run_loop()` wraps `self._sim.step()` in a broad `try/except Exception` (`backend/app/market/simulator.py:263-269`), so a step failure is logged and the loop survives — but `add_ticker()`/`remove_ticker()` (called directly from `SimulatorDataSource.add_ticker`/`remove_ticker`, `backend/app/market/simulator.py:242-255`) are NOT wrapped, so a Cholesky failure there would propagate up through the (currently nonexistent) watchlist API route unhandled.

## Security Considerations

**LLM auto-executes trades with no confirmation (by design, but no server-side abuse limits):**
- Risk: PLAN.md section 9 deliberately allows the LLM to execute trades and watchlist changes without user confirmation. Once implemented, there is currently no described rate limiting, sanity bound (e.g., max trade size, max trades per message), or replay protection on this path.
- Files: N/A yet — chat/trade execution endpoint not implemented
- Current mitigation: None (feature not built)
- Recommendations: When implementing `/api/chat`, validate LLM-proposed trades against the same bounds as manual trades (sufficient cash/shares — already planned) and consider capping the number of trades auto-executed per single chat turn to limit blast radius from a malformed/adversarial LLM response.

**Massive/Polygon API key handling:**
- Risk: `create_market_data_source()` reads `MASSIVE_API_KEY` directly from `os.environ` and passes it into `MassiveDataSource`, which is fine, but there is no `.env` key existence check documented anywhere in code (only in PLAN.md). Since `.env.example` doesn't exist yet (see Tech Debt above), there's no canonical, safe reference for what variables are expected — increasing the chance a real key gets pasted into a tracked file by accident during setup.
- Files: `backend/app/market/factory.py:24`, root `.env` (present locally, correctly gitignored via `.env` pattern in `.gitignore`)
- Current mitigation: `.gitignore` correctly excludes `.env`; local `.env` is not tracked by git (verified).
- Recommendations: Add `.env.example` (see Tech Debt) so real secrets never need to be typed into an ad hoc file that risks being staged accidentally.

## Performance Bottlenecks

**SSE stream uses polling instead of push/notify:**
- Problem: `_generate_events()` polls `price_cache.version` every `interval` (default 0.5s) and calls `await request.is_disconnected()` on every iteration for every connected client.
- Files: `backend/app/market/stream.py:51-88`
- Cause: No pub/sub or condition-variable notification from `PriceCache.update()` to waiting SSE generators — each connected client independently polls the shared cache and disconnect-checks the request every tick.
- Improvement path: Acceptable for the single-user model described in PLAN.md, but if multi-user support is ever added (schema already has `user_id` columns anticipating this per PLAN.md section 7), the per-client polling loop will scale linearly with connected clients and add per-request overhead from repeated `is_disconnected()` calls. Consider an `asyncio.Condition`/queue-based fan-out from `PriceCache` if concurrent client counts grow.

**GBM simulator Cholesky rebuild is O(n²) on every watchlist add/remove:**
- Problem: `_rebuild_cholesky()` reconstructs and decomposes the full n×n correlation matrix on every single `add_ticker`/`remove_ticker` call.
- Files: `backend/app/market/simulator.py:154-172`, called from `add_ticker` (`:120-125`) and `remove_ticker` (`:127-134`)
- Cause: No batching — the code comment in `_add_ticker_internal` acknowledges this ("Add a ticker without rebuilding Cholesky (for batch initialization)") but only the constructor uses batched init; runtime add/remove calls rebuild every time.
- Improvement path: Fine at the documented n < 50 scale mentioned in the docstring; would need batching or incremental matrix updates if the watchlist size grows substantially beyond that.

## Fragile Areas

**`backend/app/market/stream.py` has the weakest test coverage in the codebase (33%):**
- Files: `backend/app/market/stream.py` (measured via `uv run --extra dev pytest --cov=app`, 33% coverage vs. 91% overall, 98-100% for other market modules)
- Why fragile: The actual `_generate_events()` async generator — the piece with real concurrency/timing behavior (version-diffing, disconnect detection, retry directive, `asyncio.CancelledError` handling) — has no dedicated test file (no `test_stream.py` exists under `backend/tests/market/`). All other market modules (`cache.py`, `models.py`, `factory.py`, `simulator.py`) are 98-100% covered.
- Safe modification: Any change to the SSE loop's disconnect/version-check/sleep logic should be paired with a `TestClient`-based streaming test (FastAPI supports this via `httpx.AsyncClient` with `stream=True`) before merging, since regressions here would silently break the core "live prices" feature with no test signal.
- Test coverage: 33% — lowest in the codebase; the only module below 90%.

**`massive_client.py` is untested against the real Massive/Polygon SDK:**
- Files: `backend/app/market/massive_client.py`, `backend/tests/market/test_massive.py`
- Why fragile: 94% line coverage, but per `planning/MARKET_DATA_SUMMARY.md`'s own note, this is "expected — API methods mocked." The tests mock `RESTClient`, `SnapshotMarketType.STOCKS`, and the shape of `snap.last_trade.price`/`.timestamp` — none of this has been exercised against a live or recorded real API response. If the `massive` package's response schema differs from what's assumed (e.g., field renamed, timestamp units change), this will only surface at runtime with `MASSIVE_API_KEY` set, which is an untested/unexercised production code path.
- Safe modification: Any change to response parsing (`_poll_once`, `backend/app/market/massive_client.py:89-121`) should ideally be validated against a real or recorded API fixture, not just further mocking.
- Test coverage: 94% lines, but 0% real-integration coverage (all mocked).

## Scaling Limits

**In-memory `PriceCache` has no persistence or multi-process support:**
- Current capacity: Single-process, in-memory `dict` protected by a `threading.Lock` (`backend/app/market/cache.py:18-20`).
- Limit: This is appropriate for the single-container, single-user deployment PLAN.md describes, but it means price history is lost on every restart, and the design cannot scale beyond one process/worker (e.g., running multiple Uvicorn workers would each have an independent, inconsistent cache).
- Scaling path: PLAN.md section 6 explicitly notes the cache "supports future multi-user scenarios without changes to the data layer" for a single process — but multi-process/multi-instance deployment would require moving the cache to a shared store (Redis, etc.). Not a near-term concern given the project's single-container design goal.

## Dependencies at Risk

**`massive` package (Polygon.io client) is a core, non-optional dependency:**
- Risk: `backend/pyproject.toml` lists `massive>=1.0.0` as a required (non-dev) dependency, meaning it must install successfully even for users who only want the free GBM simulator and never set `MASSIVE_API_KEY`. `planning/MARKET_DATA_SUMMARY.md` confirms this was a deliberate fix ("Lazy imports removed — `massive` is a core dependency; imports moved to top level").
- Impact: If the `massive` package has install issues (platform-specific wheels, version conflicts) or is deprecated/renamed upstream, it will block `uv sync` for all users, even simulator-only ones.
- Migration plan: Not urgent given current pinning (`>=1.0.0`) and passing tests, but worth revisiting if `massive` becomes unmaintained — could move back to an optional extras group (`[project.optional-dependencies]`) with a runtime import-error message when `MASSIVE_API_KEY` is set but the package is missing.

**Deprecated asyncio API in test fixtures:**
- Risk: `backend/tests/conftest.py:11` uses `asyncio.DefaultEventLoopPolicy()`, which emits a `DeprecationWarning` under Python 3.14 ("slated for removal in Python 3.16"). The project's `pyproject.toml` pins `requires-python = ">=3.12"` with no upper bound, and the environment observed running tests is Python 3.14.6.
- Impact: Currently just a warning (visible in every `pytest` run — 73 warnings total, one per test, all from this fixture), but will become a hard failure if the project or its CI ever moves to Python 3.16+.
- Migration plan: Remove the custom `event_loop_policy` fixture or replace it with the `pytest-asyncio` default unless there's a specific reason it's needed (none found in current tests).

## Missing Critical Features

**Portfolio, watchlist, chat, and health API endpoints (PLAN.md section 8):**
- Problem: Only `GET /api/stream/prices` exists (via `create_stream_router`). `/api/portfolio`, `/api/portfolio/trade`, `/api/portfolio/history`, `/api/watchlist` (GET/POST/DELETE), `/api/chat`, and `/api/health` are all unimplemented.
- Blocks: The entire trading/chat/watchlist user experience described in PLAN.md sections 2 and 8; also blocks Docker health checks that would typically hit `/api/health`.

**LLM integration (PLAN.md section 9):**
- Problem: No LiteLLM/OpenRouter/Cerebras integration code exists anywhere in `backend/`. `.claude/skills/cerebras/` (referenced in PLAN.md as the guidance skill to use) exists as tooling but no application code consumes it yet.
- Blocks: AI chat assistant, auto-trade-execution, watchlist management via natural language — the project's headline "AI copilot" feature.

## Test Coverage Gaps

**No tests for the FastAPI app wiring, database layer, portfolio logic, or chat logic:**
- What's not tested: Because these layers don't exist yet, there is zero test coverage for anything beyond the market data subsystem. `backend/tests/` contains only `tests/market/`.
- Files: `backend/tests/` (no `tests/api/`, `tests/db/`, `tests/portfolio/`, or `tests/chat/` directories)
- Risk: N/A until these modules are built — flagged here as the primary test-coverage gap to plan for pytest fixtures around (e.g., a temp-SQLite fixture for db tests, an `LLM_MOCK=true` fixture for chat tests, per PLAN.md section 12).
- Priority: High (blocking for any future phase that adds these modules — should be built test-first per the existing market module's pattern, which achieved 91% coverage).

**SSE endpoint (`stream.py`) coverage gap — see Fragile Areas above.**
- Priority: Medium — the endpoint works (manually verified via `market_data_demo.py`), but automated regression protection is missing.

## Repository Hygiene Issues

**SQLite database binary committed to git:**
- Issue: `db/finally.db` (an 81,920-byte SQLite file) is tracked in git, added in the same commit that introduced the GSD tooling (`git log --all -- db/finally.db` shows a single commit, `a912b51 "Start of GSD process"`). PLAN.md's directory structure explicitly documents the opposite contract: `db/.gitkeep` should be committed ("directory exists in repo") while `finally.db` should be gitignored ("`.gitignore`" comment: "`finally.db` is gitignored"). `.gitignore` currently only excludes `db.sqlite3` (a Django-style default pattern), not `finally.db`.
- Files: `db/finally.db` (tracked), `.gitignore` (missing a `db/finally.db` or `*.db` exclusion), `db/.gitkeep` (does not exist)
- Impact: A local, potentially stale/dev-only SQLite database is now part of git history. Future clones will start with pre-existing (possibly inconsistent or empty-schema) data instead of the clean, lazily-seeded database PLAN.md section 7 describes. Repo size grows with every future local test run if someone commits an updated `db/finally.db` again.
- Fix approach: `git rm --cached db/finally.db`, add `db/finally.db` (or a broader `*.db` under `db/`) to `.gitignore`, add `db/.gitkeep` so the empty directory still exists in fresh clones.

**`test/node_modules/` committed to git:**
- Issue: 64 files under `test/node_modules/` (Playwright and its dependencies — binaries, `.js`/`.d.ts`/`.mjs` files, license files) are tracked in git. There is no `test/.gitignore`, and the root `.gitignore` does not cover `test/node_modules` (it has no generic `node_modules/` rule at all).
- Files: `test/node_modules/**` (tracked), `.gitignore` (no `node_modules/` entry anywhere)
- Impact: Repo bloat from a reinstallable dependency tree; every `npm install` in `test/` risks re-triggering large diffs if files change between installs (e.g., after a Playwright version bump).
- Fix approach: `git rm -r --cached test/node_modules`, add `node_modules/` to `.gitignore` (root-level, so it also covers the future `frontend/node_modules`).

**Stray Playwright run artifact tracked:**
- Issue: `test/test-results/.last-run.json` is tracked in git — a generated-at-runtime file from a Playwright test run, not source.
- Files: `test/test-results/.last-run.json`
- Impact: Minor, but it's evidence the `node_modules` issue above stems from committing a working directory wholesale rather than deliberate `git add`.
- Fix approach: `git rm --cached test/test-results/.last-run.json`, add `test/test-results/` to `.gitignore`.

---

*Concerns audit: 2026-07-27*
