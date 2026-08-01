# FinAlly Hardening

## What This Is

FinAlly is an AI-powered trading workstation — a Bloomberg-terminal-style app with live simulated market data, a virtual portfolio, and an AI chat assistant that can analyze positions and execute trades on the user's behalf. It's the capstone project for an agentic AI coding course, built entirely by coding agents (Next.js static export + FastAPI + SQLite, single Docker container). The full v1 feature set from `planning/PLAN.md` was implemented pre-milestone; v1.0 of this hardening effort verified the app end-to-end (Docker/local-run flow, data-correctness guardrails, frontend test coverage) and shipped it as demonstrably solid rather than "mostly working."

## Core Value

The app runs end-to-end locally (live prices, trading, AI chat, visualizations) and, as of v1.0, that has been verified rather than assumed: tests green (208 backend / 151 frontend), repo hygiene restored, the Docker/local-run deployment flow proven live, and the known data-correctness footguns from the pre-milestone audit closed. One item from that same "no known footguns" bar was surfaced but not closed this milestone — see Context below — and is carried forward as backlog, not silently dropped.

## Requirements

### Validated

<!-- Already implemented and test-covered as of the agent-teams merge (commit 20c7e61) + lib fix (commit e17f9dc). -->

- ✓ Live market data simulator (GBM, correlated moves, SSE streaming) — `backend/app/market/`, 192 backend tests passing
- ✓ Portfolio trading (buy/sell, cash balance, positions, P&L) — `backend/app/services/portfolio.py`, `backend/app/api/portfolio.py`
- ✓ Watchlist CRUD — `backend/app/services/watchlist.py`, `backend/app/api/watchlist.py`
- ✓ AI chat assistant with auto-executed trades/watchlist changes — `backend/app/llm/`, `backend/app/api/chat.py`
- ✓ Terminal frontend UI (watchlist, main chart, portfolio heatmap, P&L chart, positions table, chat panel, trade bar) — `frontend/src/components/`
- ✓ Docker packaging (Dockerfile, docker-compose.yml, scripts/)
- ✓ E2E test suite (Playwright, 7 spec files covering fresh-start through SSE resilience) — `test/`
- ✓ Repo hygiene: `test/node_modules/` (64 files) and `db/finally.db` untracked from git (working copies preserved, both already gitignored going forward) — Validated in Phase 1
- ✓ Stale doc comment in `backend/CLAUDE.md` fixed (claimed static frontend serving wasn't wired up; corrected to describe the actual `StaticFiles` mount) — Validated in Phase 1
- ✓ DB-connection footgun (`db.get_connection()` vs `app.db_utils.open_conn()`) closed via a structural AST-based pytest guard (`backend/tests/test_db_connection_guard.py`), plus a regression test pinning the seed-gate that already prevents default-ticker resurrection, plus corrected stale bug-claims in `backend/CLAUDE.md`/`db_utils.py`/`CONCERNS.md` — Validated in Phase 2
- ✓ `GET /api/portfolio/history` bounded to 500 snapshots by default (`DEFAULT_HISTORY_LIMIT`), explicit `?limit=N` still overrides — Validated in Phase 2
- ✓ Watchlist capped at 25 tickers, enforced once in `add_ticker_to_watchlist()`, applied uniformly to manual `POST /api/watchlist` and LLM-driven `watchlist_changes`; also fixed a pre-existing bug where the REST route 500'd instead of 400'ing on a service error — Validated in Phase 2
- ✓ Frontend unit test coverage for all 13 previously-untested components/hooks (`MainChart`, `ChatMessageBubble`, `ConnectionDot`, `Header`, `PnlChart`, `PortfolioHeatmap`, `TickerTape`, `TradeBar`, `Sparkline`, `PriceStreamContext`, `usePortfolio`, `usePortfolioHistory`, `useWatchlist`) — 134 new tests, including a regression test pinning the >264-tick array-mutation bug `PriceStreamContext` was built to fix. Production diff contained to a single 2-line export-only change in `PortfolioHeatmap.tsx`; zero refactors, zero new dependencies. Frontend suite: 5/5 → 18/18 files, 17 → 151 tests, all green; backend suite unaffected (208/208) — Validated in Phase 3
- ✓ Docker build/run flow verified end-to-end: multi-stage `docker build` succeeds; a single running container serves the static frontend, all `/api/*` REST routes, and `/api/stream/prices` SSE on port 8000; `.env` flow confirmed live for the simulator-default and `LLM_MOCK=true` states plus one real OpenRouter call, with the Massive branch verified by code inspection and its untested-live limitation documented — Validated in Phase 4
- ✓ `scripts/start_windows.ps1` / `scripts/stop_windows.ps1` proven idempotent — double-run each exits 0 with distinguishable per-run behavior, correct end state, and the `finally-data` volume preserved across a stop/start cycle (exact numeric before/after portfolio comparison); no script defects found, all three flagged `.ps1`-vs-`.sh` divergences resolved as documented non-defects — Validated in Phase 4
- ✓ Full test suite confirmed green as the milestone's final combined baseline: backend 208/208 pytest + ruff clean, frontend 18 files / 151 tests + `tsc --noEmit` clean, re-affirmed unchanged at Phase 4 sign-off via a source-change gate (no application code touched by verification work) — Validated in Phase 4

### Active

<!-- Candidate scope for the next milestone, surfaced by the v1.0 milestone audit (.planning/milestones/v1.0-MILESTONE-AUDIT.md, status: tech_debt). None of these block v1.0 -- they're backlog, not defects in what shipped. -->

- [ ] Fix the non-atomic `add_ticker_to_watchlist()` write (`backend/app/services/watchlist.py`) — DB insert commits before `await market_source.add_ticker()` with no rollback on failure; flagged by Phase 2's own code review, deferred twice already
- [ ] Run the existing Playwright suite (`test/tests/*.spec.ts`) at least once and add a 25-ticker watchlist cap case — no browser-level test executed against a live backend this milestone
- [ ] Add a direct unit test for `frontend/src/lib/api.ts`'s `request()`/`ApiError` parsing — every current consumer test mocks the module wholesale, so a backend response-shape drift would pass all 359 existing tests undetected
- [ ] Minor, from `02-REVIEW.md` (non-blocking, still open): TOCTOU race in the watchlist cap check, add/remove ordering asymmetry, stale pragma-parity claim in `db_utils.py`'s docstring
- [ ] Minor, from `03-REVIEW.md` (non-blocking, still open): `MainChart.tsx`'s `!first || !last` falsy check would misreport a genuine `$0` first tick as "flat" — untested boundary; also `TradeBar.test.tsx` prop-shape duplication and a copy-pasted `vi.mock("@/lib/api")` factory across 3 hook test files
- [ ] `npm ci` dependency advisories in `test/` (8 vulnerabilities: 3 moderate, 4 high, 1 critical), reconfirmed present through Phase 4's Docker build — left out of scope by design since fixing would change the dependency set the whole milestone measured against; revisit if `test/` deps are ever bumped
- [ ] Security enforcement is on but no `SECURITY.md` exists for any phase — `/gsd:secure-phase` (covering Phases 1-4) is available if a security review is wanted before further hardening

### Out of Scope

- Multi-user auth / login — explicit PLAN.md design choice ("no login, no signup"); stays single-user
- Real deployment beyond localhost (AWS App Runner, Render, etc.) — confirmed: this stays a local, course-completion project
- New product features beyond PLAN.md v1 (multi-user, real broker data beyond the existing Massive/simulator toggle, mobile, notifications) — explicitly chosen over "harden & verify" in initial scoping
- Rate limiting / production-grade auth hardening on `/api/chat` — deferred since the app is not going beyond localhost; acceptable per PLAN.md's stated single-user design

## Context

- Capstone project for an agentic AI coding course; built entirely by coding agents (see root `CLAUDE.md`)
- The market-data subsystem was built and hardened first; summarized in `planning/MARKET_DATA_SUMMARY.md`
- A full-stack implementation of the entire PLAN.md spec existed on a separate branch (`agent-teams`), diverged from the point this GSD project's branch (`finally-gsd`) started from. Merged into `finally-gsd` as the first action of this initialization (commit `20c7e61`) — clean merge, one trivial `.claude/settings.json` conflict.
- Post-merge codebase audit found and fixed one build-breaking bug: `frontend/src/lib/{api,format,colors}.ts` had been silently excluded from every commit by an unscoped Python-template `.gitignore` rule (`lib/`, `lib64/`). Reconstructed from the backend API contracts (`backend/app/schemas.py`, `backend/app/api/*.py`) and existing frontend usage/tests; verified via `tsc --noEmit`, `vitest` (17/17 passing), and `next build` (commit `e17f9dc`). The same gitignore bug had also been silently dropping `.claude/get-shit-done/bin/lib/` (GSD tooling source), recovered in the same fix.
- Full codebase map exists at `.planning/codebase/` (STACK, ARCHITECTURE, STRUCTURE, CONVENTIONS, TESTING, INTEGRATIONS, CONCERNS — refreshed post-merge). `CONCERNS.md` is the primary source for what became the v1.0 requirements.
- v1.0 milestone audit (`.planning/milestones/v1.0-MILESTONE-AUDIT.md`) closed with status `tech_debt`: all 25 v1 requirements satisfied, no blockers, but the audit's integration checker found the full user-facing E2E chain (fresh container → watchlist → live prices → manual trade → chat-executed trade) was only ever proven as disconnected `curl` calls across three separate throwaway Docker containers, never as one continuous session and never through the actual compiled frontend in a browser — the Playwright suite that could prove this exists (`test/tests/*.spec.ts`) but was not run this milestone. Tracked as Active backlog above, not treated as a v1.0 defect.

## Current State

**Shipped:** v1.0 FinAlly Hardening (2026-08-01) — 4 phases, 15 plans, 40 tasks, 126 commits over 5 days. Tagged `v1.0`. Full details: `.planning/MILESTONES.md`, `.planning/milestones/v1.0-ROADMAP.md`, `.planning/milestones/v1.0-REQUIREMENTS.md`.

## Next Milestone Goals

No v1.1 scoped yet. Candidate starting point is the Active backlog above (watchlist-write atomicity, Playwright execution, `api.ts` unit coverage) — all surfaced by the v1.0 audit as non-blocking tech debt rather than new feature requests. Run `/gsd:new-milestone` when ready to scope v1.1 formally (may pull from this backlog, may be a different priority entirely — course context, not committed roadmap).

## Constraints

- **Tech stack**: Locked — Next.js static export + FastAPI (uv) + SQLite, single Docker container on port 8000. Already built; this milestone works within it, not around it.
- **Scope**: Single-user, localhost-only — no auth, no multi-tenancy. Deliberate per PLAN.md and confirmed by the user for this milestone.
- **Testing**: `LLM_MOCK=true` for deterministic E2E/chat tests; the real LLM network path is intentionally excluded from the automated suite (hand-verified instead) due to cost/nondeterminism.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Merge `agent-teams` into `finally-gsd` before mapping/planning | `agent-teams` had a full, clean implementation of PLAN.md that `finally-gsd` lacked; rebuilding from scratch would duplicate completed work | ✓ Good — clean merge, one trivial conflict |
| Reconstruct `frontend/src/lib/*` immediately rather than defer to roadmap | Missing files blocked `next build` entirely; the fix was mechanical (derivable from backend contracts + existing tests), not a design decision | ✓ Good — verified via tsc, vitest (17/17), and `next build` |
| Scope this milestone to localhost-only hardening, no auth/deployment work | User confirmed this stays a local course-completion project, not a production deployment | ✓ Good — no auth/deployment scope crept in through Phase 4 |
| Prioritize frontend test coverage, repo hygiene, DB footguns, and Docker verification | User selected all four gap categories from the codebase audit (`CONCERNS.md`) as priorities, aiming for a "green CI-equivalent bar" | ✓ Good — all four delivered across Phases 1-4, full suite green (208 backend + 151 frontend) |
| DB-connection footgun fixed via a test-based structural guard (AST source scan), not a rename or runtime guard | Research found the resurrection bug the guard was meant to prevent no longer exists (seed-gate already blocks it); the guard remains valuable as defense-in-depth, keeping `get_connection()`'s "safe to call repeatedly" contract intact | ✓ Good — 208/208 backend tests, guard proven non-vacuous by an inserted-then-reverted violation |
| `portfolio_snapshots` history capped via an API-side default limit (500) rather than DB pruning; `trades`/`chat_messages` left untouched | Call-graph analysis showed `trades` has no exposing route and `chat_messages` already defaults `limit=20` — only `portfolio_snapshots` had real unbounded exposure | ✓ Good — narrower, evidence-based scope; no data loss risk from pruning |
| Frontend test coverage: mock `recharts` wholesale (not partial) and zero production refactors, even where the codebase's stated preferred pattern (prop-injection) would have made testing easier | jsdom can't lay out `ResponsiveContainer`; user chose to test 3 context-consuming components (`MainChart`/`Header`/`TickerTape`) as-is rather than refactor them for testability in a coverage-only phase | ✓ Good — 134 new tests, 151/151 frontend green, zero production drift beyond one 2-line export edit |
| Close v1.0 with `tech_debt` audit status (not `passed`) rather than inserting a closure phase for the 7 items the milestone audit found | All 25 requirements individually satisfied with direct evidence; every gap was either pre-existing debt a prior phase already deferred, or coverage debt (no requirement literally requires a Playwright run) — none blocked the milestone's own definition of done | ✓ Good — shipped on schedule; debt items carried forward as explicit Active backlog rather than silently dropped |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? → Move to Out of Scope with reason
2. Requirements validated? → Move to Validated with phase reference
3. New requirements emerged? → Add to Active
4. Decisions to log? → Add to Key Decisions
5. "What This Is" still accurate? → Update if drifted

**After each milestone** (via `/gsd:complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-08-01 after v1.0 milestone completion*
