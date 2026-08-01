# Requirements: FinAlly Hardening

**Defined:** 2026-07-28
**Core Value:** The app already runs end-to-end locally — the one thing that must be true at the end of this milestone is that it's demonstrably solid (tests green, repo clean, no known data-correctness footguns left unaddressed), not just "mostly working."

## v1 Requirements

Requirements for this hardening milestone. Each maps to roadmap phases. Source: `.planning/codebase/CONCERNS.md` (post-merge codebase audit) plus user priority selection during initialization.

### Frontend Test Coverage

- [x] **TEST-01**: `MainChart` component has unit test coverage
- [x] **TEST-02**: `ChatMessageBubble` component has unit test coverage
- [x] **TEST-03**: `ConnectionDot` component has unit test coverage
- [x] **TEST-04**: `Header` component has unit test coverage
- [x] **TEST-05**: `PnlChart` component has unit test coverage
- [x] **TEST-06**: `PortfolioHeatmap` component has unit test coverage
- [x] **TEST-07**: `TickerTape` component has unit test coverage
- [x] **TEST-08**: `TradeBar` component has unit test coverage
- [x] **TEST-09**: `Sparkline` component has unit test coverage
- [x] **TEST-10**: `PriceStreamContext` has unit test coverage, including a regression test for the >264-tick array-mutation bug it was built to fix
- [x] **TEST-11**: `usePortfolio` hook has unit test coverage
- [x] **TEST-12**: `usePortfolioHistory` hook has unit test coverage
- [x] **TEST-13**: `useWatchlist` hook has unit test coverage

### Repository Hygiene

- [x] **HYG-01**: `test/node_modules/` is removed from git tracking (already gitignored going forward; no functional change)
- [x] **HYG-02**: `db/finally.db` is removed from git tracking (a runtime SQLite file, not source)
- [x] **HYG-03**: `backend/CLAUDE.md`'s stale claim that static frontend serving "is not wired yet" is corrected to match `backend/app/main.py`

### Data Integrity

- [x] **DATA-01**: The two DB connection entry points (`db.get_connection()` vs `app.db_utils.open_conn()`) are resolved so misusing the wrong one post-startup is structurally harder, not just documented
- [x] **DATA-02**: Unbounded growth of `trades`, `portfolio_snapshots`, and `chat_messages` has a retention or pagination guardrail
- [x] **DATA-03**: The watchlist has an enforced maximum size, applied to both manual `POST /api/watchlist` and LLM-driven `watchlist_changes`

### Deployment Verification

- [x] **DEPLOY-01**: `docker build` succeeds for the full multi-stage app image
- [x] **DEPLOY-02**: `docker run` serves the full app correctly on port 8000 — static frontend, `/api/*` routes, and `/api/stream/prices` SSE all reachable from a single running container
- [x] **DEPLOY-03**: `scripts/start_windows.ps1` and `scripts/stop_windows.ps1` work as PLAN.md documents (idempotent, correct volume/port mapping)
- [x] **DEPLOY-04**: The `.env` flow (`OPENROUTER_API_KEY`, `MASSIVE_API_KEY`, `LLM_MOCK`) works end-to-end as documented — simulator-by-default, Massive when keyed, mock LLM when flagged

### Quality Bar

- [x] **QUAL-01**: Full backend test suite passes (192/192 baseline maintained through every change in this milestone)
- [x] **QUAL-02**: Full frontend test suite passes, including all new coverage added under TEST-01 through TEST-13

## v2 Requirements

None. Items explicitly deferred beyond this milestone (multi-user auth, real deployment, new product features, `/api/chat` rate limiting) are tracked in `.planning/PROJECT.md`'s Out of Scope section with rationale, not as a future v2 — they're excluded by design for this course project, not merely postponed.

## Out of Scope

See `.planning/PROJECT.md` — Out of Scope section (multi-user auth, real deployment beyond localhost, new v1+ features, production rate limiting).

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| TEST-01 | Phase 3 | Complete |
| TEST-02 | Phase 3 | Complete |
| TEST-03 | Phase 3 | Complete |
| TEST-04 | Phase 3 | Complete |
| TEST-05 | Phase 3 | Complete |
| TEST-06 | Phase 3 | Complete |
| TEST-07 | Phase 3 | Complete |
| TEST-08 | Phase 3 | Complete |
| TEST-09 | Phase 3 | Complete |
| TEST-10 | Phase 3 | Complete |
| TEST-11 | Phase 3 | Complete |
| TEST-12 | Phase 3 | Complete |
| TEST-13 | Phase 3 | Complete |
| HYG-01 | Phase 1 | Complete |
| HYG-02 | Phase 1 | Complete |
| HYG-03 | Phase 1 | Complete |
| DATA-01 | Phase 2 | Complete |
| DATA-02 | Phase 2 | Complete |
| DATA-03 | Phase 2 | Complete |
| DEPLOY-01 | Phase 4 | Complete |
| DEPLOY-02 | Phase 4 | Complete |
| DEPLOY-03 | Phase 4 | Complete |
| DEPLOY-04 | Phase 4 | Complete |
| QUAL-01 | Phase 4 | Complete |
| QUAL-02 | Phase 4 | Complete |

**Coverage:**
- v1 requirements: 25 total
- Mapped to phases: 25 (roadmap created)
- Unmapped: 0

---
*Requirements defined: 2026-07-28*
*Last updated: 2026-07-28 after roadmap creation (4 phases, 100% coverage)*
