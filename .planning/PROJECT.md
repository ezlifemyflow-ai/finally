# FinAlly Hardening

## What This Is

FinAlly is an AI-powered trading workstation — a Bloomberg-terminal-style app with live simulated market data, a virtual portfolio, and an AI chat assistant that can analyze positions and execute trades on the user's behalf. It's the capstone project for an agentic AI coding course, built entirely by coding agents (Next.js static export + FastAPI + SQLite, single Docker container). The full v1 feature set from `planning/PLAN.md` is already implemented and merged into this branch. This milestone is not about building new features — it's about verifying and hardening what's already built before calling it done.

## Core Value

The app already runs end-to-end locally (live prices, trading, AI chat, visualizations). The one thing that must be true at the end of this milestone: it's demonstrably solid — tests green, repo clean, no known data-correctness footguns left unaddressed — not "mostly working."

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

### Active

<!-- This hardening milestone. -->

- [ ] Verify the Docker build/run flow end-to-end (`docker build`, `docker run`, start/stop scripts, `.env` flow) actually works as PLAN.md documents
- [ ] Keep the full test suite green (backend 208/208, frontend 151/151) through all of the above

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
- Full codebase map exists at `.planning/codebase/` (STACK, ARCHITECTURE, STRUCTURE, CONVENTIONS, TESTING, INTEGRATIONS, CONCERNS — refreshed post-merge). `CONCERNS.md` is the primary source for the Active requirements above.

## Constraints

- **Tech stack**: Locked — Next.js static export + FastAPI (uv) + SQLite, single Docker container on port 8000. Already built; this milestone works within it, not around it.
- **Scope**: Single-user, localhost-only — no auth, no multi-tenancy. Deliberate per PLAN.md and confirmed by the user for this milestone.
- **Testing**: `LLM_MOCK=true` for deterministic E2E/chat tests; the real LLM network path is intentionally excluded from the automated suite (hand-verified instead) due to cost/nondeterminism.

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Merge `agent-teams` into `finally-gsd` before mapping/planning | `agent-teams` had a full, clean implementation of PLAN.md that `finally-gsd` lacked; rebuilding from scratch would duplicate completed work | ✓ Good — clean merge, one trivial conflict |
| Reconstruct `frontend/src/lib/*` immediately rather than defer to roadmap | Missing files blocked `next build` entirely; the fix was mechanical (derivable from backend contracts + existing tests), not a design decision | ✓ Good — verified via tsc, vitest (17/17), and `next build` |
| Scope this milestone to localhost-only hardening, no auth/deployment work | User confirmed this stays a local course-completion project, not a production deployment | — Pending |
| Prioritize frontend test coverage, repo hygiene, DB footguns, and Docker verification | User selected all four gap categories from the codebase audit (`CONCERNS.md`) as priorities, aiming for a "green CI-equivalent bar" | — Pending |
| DB-connection footgun fixed via a test-based structural guard (AST source scan), not a rename or runtime guard | Research found the resurrection bug the guard was meant to prevent no longer exists (seed-gate already blocks it); the guard remains valuable as defense-in-depth, keeping `get_connection()`'s "safe to call repeatedly" contract intact | ✓ Good — 208/208 backend tests, guard proven non-vacuous by an inserted-then-reverted violation |
| `portfolio_snapshots` history capped via an API-side default limit (500) rather than DB pruning; `trades`/`chat_messages` left untouched | Call-graph analysis showed `trades` has no exposing route and `chat_messages` already defaults `limit=20` — only `portfolio_snapshots` had real unbounded exposure | ✓ Good — narrower, evidence-based scope; no data loss risk from pruning |
| Frontend test coverage: mock `recharts` wholesale (not partial) and zero production refactors, even where the codebase's stated preferred pattern (prop-injection) would have made testing easier | jsdom can't lay out `ResponsiveContainer`; user chose to test 3 context-consuming components (`MainChart`/`Header`/`TickerTape`) as-is rather than refactor them for testability in a coverage-only phase | ✓ Good — 134 new tests, 151/151 frontend green, zero production drift beyond one 2-line export edit |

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
*Last updated: 2026-07-30 after Phase 3 (Frontend Test Coverage) completion*
