# Roadmap: FinAlly Hardening

## Overview

FinAlly's full v1 feature set (live market data, portfolio trading, watchlist, AI chat, terminal UI, Docker packaging, E2E suite) is already built and merged. This milestone doesn't add features — it hardens what exists: closing the frontend unit-test gap, cleaning up repository hygiene issues (stale docs, wrongly-tracked binaries/dependencies), removing latent data-correctness footguns in the backend, and verifying the documented Docker/local-run deployment flow actually works end-to-end. The milestone ends when the full test suite (backend + frontend) is green and the app is demonstrably solid, not just "mostly working."

## Phases

**Phase Numbering:**

- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Repository Hygiene & Documentation Accuracy** - Untrack accidentally-committed binaries/dependencies and fix a stale doc claim (completed 2026-07-28)
- [x] **Phase 2: Data Integrity Hardening** - Close the DB-connection footgun and add growth guardrails for unbounded tables and the watchlist (completed 2026-07-29)
- [x] **Phase 3: Frontend Test Coverage** - Add unit test coverage for all 13 currently-untested components and hooks (completed 2026-07-30)
- [x] **Phase 4: Deployment Verification & Quality Gate** - Verify the Docker/local-run flow works as documented and confirm the full test suite is green (completed 2026-08-01)

## Phase Details

### Phase 1: Repository Hygiene & Documentation Accuracy

**Goal**: The repository accurately reflects tracked source vs. generated/runtime artifacts, and backend documentation matches actual behavior.
**Depends on**: Nothing (first phase)
**Requirements**: HYG-01, HYG-02, HYG-03
**Success Criteria** (what must be TRUE):

  1. `git ls-files` no longer lists any file under `test/node_modules/` (already gitignored going forward; local working copy is unaffected)
  2. `git ls-files` no longer lists `db/finally.db` (the runtime SQLite file remains on disk and functional; only its git tracking is removed)
  3. `backend/CLAUDE.md`'s API Layer section accurately states that the built static export is served by `app/main.py`, with no stale claim that it "is not wired yet"
  4. Existing backend and frontend test suites still pass unaffected by these hygiene-only changes

**Plans**: 1 plan

Plans:

- [x] 01-01-PLAN.md — Untrack test/node_modules/ and db/finally.db, correct the stale static-serving claim in backend/CLAUDE.md, and confirm both test suites still pass

### Phase 2: Data Integrity Hardening

**Goal**: The two-DB-connection-entry-point footgun, unbounded append-only table growth, and unbounded watchlist size no longer carry latent data-correctness or scaling risk.
**Depends on**: Nothing (independent of Phase 1; backend-only changes)
**Requirements**: DATA-01, DATA-02, DATA-03
**Success Criteria** (what must be TRUE):

  1. A developer adding a new route or background task reaching for a DB connection cannot easily reach for the seeding/reseed-capable `get_connection()` by accident — the correct per-request/background-task path is structurally favored, not just documented
  2. `trades`, `portfolio_snapshots`, and `chat_messages` have a retention or pagination guardrail in place — `GET /api/portfolio/history` returns a bounded result set even against a long-running container's history
  3. Adding a ticker beyond a defined maximum watchlist size is rejected with a clear error, whether attempted via `POST /api/watchlist` or via the LLM's `watchlist_changes`
  4. Full backend pytest suite passes (192+/192, including new tests covering all three fixes above)

**Plans**: 3 plans

Plans:
**Wave 1**

- [x] 02-01-PLAN.md — AST-based `db.get_connection()` call-site guard test, seed-gate non-resurrection regression test, and correction of the stale resurrection-bug prose (DATA-01)
- [x] 02-02-PLAN.md — `DEFAULT_HISTORY_LIMIT = 500` bound on `GET /api/portfolio/history` plus default/override/validation tests (DATA-02)

**Wave 2** *(blocked on Wave 1 completion)*

- [x] 02-03-PLAN.md — `MAX_WATCHLIST_SIZE = 25` service-layer cap, `ValueError` to HTTP 400 fix on `POST /api/watchlist`, and REST + LLM path tests (DATA-03)

### Phase 3: Frontend Test Coverage

**Goal**: Every currently-untested frontend component and hook has unit test coverage, closing the isolation/speed gap between the existing E2E safety net and fast component-level tests.
**Depends on**: Nothing (independent of Phase 1 and Phase 2; frontend-only changes)
**Requirements**: TEST-01, TEST-02, TEST-03, TEST-04, TEST-05, TEST-06, TEST-07, TEST-08, TEST-09, TEST-10, TEST-11, TEST-12, TEST-13
**Success Criteria** (what must be TRUE):

  1. All 13 previously-untested components/hooks (`MainChart`, `ChatMessageBubble`, `ConnectionDot`, `Header`, `PnlChart`, `PortfolioHeatmap`, `TickerTape`, `TradeBar`, `Sparkline`, `PriceStreamContext`, `usePortfolio`, `usePortfolioHistory`, `useWatchlist`) have a co-located `.test.tsx`/`.test.ts` file
  2. `PriceStreamContext`'s test suite includes a regression test that pushes more than 264 price ticks and asserts no crash — the specific array-mutation bug the current implementation was built to fix
  3. `npm test` (vitest run) passes with 0 failures across the full frontend suite, including all newly added tests

**Plans**: 7 plans
**UI hint**: yes

Plans:
**Wave 1**

- [x] 03-01-PLAN.md — Shared `frontend/src/test/rechartsStubs.tsx` stub module plus the export-only edit to `PortfolioHeatmap.tsx` (prerequisites for TEST-01/05/06/09)
- [x] 03-02-PLAN.md — Pure-prop component tests: `ConnectionDot`, `ChatMessageBubble`, `TradeBar` (TEST-03, TEST-02, TEST-08)
- [x] 03-03-PLAN.md — REST hook tests via `vi.mock("@/lib/api")`: `usePortfolio`, `usePortfolioHistory`, `useWatchlist` (TEST-11, TEST-12, TEST-13)
- [x] 03-04-PLAN.md — `PriceStreamContext` coverage including the >264-tick array-mutation regression and the 480-point cap (TEST-10)

**Wave 2** *(blocked on 03-01)*

- [x] 03-05-PLAN.md — Recharts-stubbed component tests: `Sparkline`, `PnlChart`, `PortfolioHeatmap` plus direct `TreemapCell`/`HeatmapTooltip` unit tests (TEST-09, TEST-05, TEST-06)
- [x] 03-06-PLAN.md — Context-driven component tests via `PriceStreamProvider`: `TickerTape`, `Header`, `MainChart` (TEST-07, TEST-04, TEST-01)

**Wave 3** *(blocked on Waves 1-2)*

- [x] 03-07-PLAN.md — Full-suite gate (`npm test` 18 files / 0 failures + `npx tsc --noEmit`), phase invariant audit, and VALIDATION.md sign-off

### Phase 4: Deployment Verification & Quality Gate

**Goal**: The documented Docker/local-run flow works exactly as PLAN.md describes, and the full test suite (backend + frontend) is confirmed green as the final release bar for this milestone.
**Depends on**: Phase 2, Phase 3 (verifies the full built app including the backend hardening and new frontend test coverage from those phases)
**Requirements**: DEPLOY-01, DEPLOY-02, DEPLOY-03, DEPLOY-04, QUAL-01, QUAL-02
**Success Criteria** (what must be TRUE):

  1. `docker build` succeeds for the full multi-stage image with no errors
  2. A running container (via `docker run` or `scripts/start_windows.ps1`) serves the built static export at `/`, all `/api/*` REST routes, and the `/api/stream/prices` SSE endpoint — all reachable on port 8000 from one container
  3. `scripts/start_windows.ps1` and `scripts/stop_windows.ps1` are idempotent — running each twice in a row produces no errors and leaves the correct end state (container running / container stopped, data volume preserved)
  4. The `.env` flow works end-to-end: the simulator runs by default with no `MASSIVE_API_KEY` set, `LLM_MOCK=true` produces deterministic mock chat responses, and `OPENROUTER_API_KEY` is used for real LLM calls when present and `LLM_MOCK` is unset
  5. Full backend pytest suite (192+/192) and full frontend vitest suite pass together as the final combined baseline for this milestone

**Plans**: 4 plans

Plans are fully sequential: each writes into the shared evidence artifact `04-VALIDATION.md`, and every Docker-touching plan competes for the same container name, host port 8000, and daemon state.

Plans:
**Wave 1**

- [x] 04-01-PLAN.md — Host-side quality baseline: full backend pytest + ruff, full frontend vitest + `tsc --noEmit`, zero lockfile drift; creates `04-VALIDATION.md` with all six requirement sections (QUAL-01, QUAL-02)

**Wave 2** *(blocked on 04-01)*

- [x] 04-02-PLAN.md — `docker build` of the multi-stage image, then a fresh-volume container proving static export + every documented `/api/*` route + SSE on port 8000 and the $10k / 10-ticker self-seed (DEPLOY-01, DEPLOY-02)

**Wave 3** *(blocked on 04-02)*

- [x] 04-03-PLAN.md — `.env` matrix at D-03 depths: simulator-default and `LLM_MOCK=true` live, one real OpenRouter call live, Massive branch by inspection with its limitation documented (DEPLOY-04)

**Wave 4** *(blocked on 04-03)*

- [x] 04-04-PLAN.md — Double-run idempotency of `start_windows.ps1`/`stop_windows.ps1`, volume-persistence check across a stop/start cycle, `.sh`-twin divergence resolution, cleanup audit and final sign-off (DEPLOY-03)

## Progress

**Execution Order:**
Phases execute in numeric order: 1 → 2 → 3 → 4

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Repository Hygiene & Documentation Accuracy | 1/1 | Complete   | 2026-07-28 |
| 2. Data Integrity Hardening | 3/3 | Complete   | 2026-07-29 |
| 3. Frontend Test Coverage | 7/7 | Complete   | 2026-07-30 |
| 4. Deployment Verification & Quality Gate | 4/4 | Complete   | 2026-08-01 |
