---
phase: 02-data-integrity-hardening
verified: 2026-07-29T00:00:00Z
status: passed
score: 4/4 roadmap success criteria verified (18/18 plan-level truths verified)
overrides_applied: 0
---

# Phase 2: Data Integrity Hardening Verification Report

**Phase Goal:** The two-DB-connection-entry-point footgun, unbounded append-only table growth, and unbounded watchlist size no longer carry latent data-correctness or scaling risk.
**Verified:** 2026-07-29T00:00:00Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths (Roadmap Success Criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | A developer reaching for a DB connection cannot easily reach for `get_connection()` by accident — the correct path is structurally favored | ✓ VERIFIED | `backend/tests/test_db_connection_guard.py` exists, AST-parses `backend/app/` + `backend/db/`, allowlists only `app/main.py`/`db/connection.py`. Live-tested by this verifier: inserted a real `get_connection()` call into `backend/app/deps.py`, ran `pytest tests/test_db_connection_guard.py -q` → `test_no_unsanctioned_get_connection_calls` FAILED naming `app/deps.py:31`; reverted via `git checkout`, guard passed again (6/6). Scanner self-tests (`TestScannerItself`, 4 tests) and anti-vacuous-scan test (`test_scan_actually_covered_the_source_tree`, asserts ≥25 files incl. both allowlisted files) all pass. |
| 2 | `trades`, `portfolio_snapshots`, `chat_messages` have a retention/pagination guardrail — `GET /api/portfolio/history` returns a bounded result set even against long-running history | ✓ VERIFIED | `backend/app/api/portfolio.py:32` defines `DEFAULT_HISTORY_LIMIT = 500`; the `/history` route's `limit: int = Query(default=DEFAULT_HISTORY_LIMIT, gt=0, ...)` (line 63-65) bounds the default response. `db.crud.get_trades()` has no calling route (no unbounded read path) and `get_recent_chat_messages()` already defaults to `limit=20` — scope narrowing to `portfolio_snapshots` only is documented and correct. Tests `test_history_default_limit_bounds_response`, `test_history_explicit_limit_overrides_default`, `test_history_rejects_non_positive_limit` exist in `backend/tests/api/test_routes.py` and pass. |
| 3 | Adding a ticker beyond a defined maximum watchlist size is rejected with a clear error, whether via `POST /api/watchlist` or LLM `watchlist_changes` | ✓ VERIFIED | `backend/app/services/watchlist.py:31` defines `MAX_WATCHLIST_SIZE = 25`; the newness-gated guard (`if len(existing) >= MAX_WATCHLIST_SIZE and not any(r["ticker"] == ticker for r in existing): raise ValueError(...)`) sits before the `with conn:` write block (line 100-104), enforced once in the shared service call site (grep confirms zero `MAX_WATCHLIST_SIZE` occurrences in `app/api/watchlist.py` — not duplicated in the route). `app/api/watchlist.py`'s `add_ticker_route` now wraps the call in `except ValueError as exc: raise HTTPException(status_code=400, detail=str(exc)) from exc` (previously this raised uncaught → 500, confirmed as a real pre-existing bug by CRITICAL FINDING #2 in 02-03-PLAN.md and reproduced by this verifier's reading of the diff). Tests confirm: cap rejection (`test_add_new_ticker_at_cap_raises`, `test_add_ticker_beyond_cap_returns_400`), idempotent re-add survives the cap (`test_add_existing_ticker_at_cap_still_succeeds`, `test_add_existing_ticker_at_cap_is_still_idempotent`), and the LLM path cannot bypass the cap (`test_llm_watchlist_add_at_cap_is_reported_failed` — asserts HTTP 200, `status="failed"`, `"full"` in `error`, watchlist did not grow). |
| 4 | Full backend pytest suite passes (192+/192, including new tests) | ✓ VERIFIED | Ran `cd backend && uv run --extra dev pytest -q` directly: **208 passed, 0 failed** (baseline was 192; +16 net new tests across the three plans). Ran `uv run --extra dev ruff check app/ db/ tests/`: `All checks passed!`. Both independently reproduced by this verifier, not taken from SUMMARY claims. |

**Score:** 4/4 roadmap success criteria verified. All 18 granular plan-level `must_haves.truths` across 02-01/02-02/02-03 were also individually checked against source and pass (guard behavior, seed-gate regression, history bounding/override/validation, watchlist cap enforcement/idempotency/no-partial-write) — see evidence above; no discrepancies found between SUMMARY claims and actual code.

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `backend/tests/test_db_connection_guard.py` | AST-based call-site guard + scanner self-tests | ✓ VERIFIED | Contains `ALLOWED_CALLERS`, `find_get_connection_calls`, `_local_names_for`, `_scan`, `SCAN_ROOTS`, `BACKEND_DIR`; no `import re`; 6/6 tests pass; live-tested as failing on a real inserted violation |
| `backend/tests/db/test_connection.py` | Seed-gate non-resurrection regression test | ✓ VERIFIED | `test_deleted_default_ticker_is_not_resurrected` present in `TestIdempotentInit`, passes |
| `backend/app/db_utils.py` | Corrected module docstring citing `users_profile` seed gate | ✓ VERIFIED | Docstring rewritten with the two-layer-protection framing; `open_conn()` body byte-identical (`:memory:` message preserved) |
| `backend/CLAUDE.md` | Corrected DB-connection convention section | ✓ VERIFIED | Names `backend/tests/test_db_connection_guard.py`; stale fragments (`silently resurrects`, `including repeatedly (e.g., once per request`) both grep to 0 |
| `backend/app/api/portfolio.py` | `DEFAULT_HISTORY_LIMIT` constant + bounded Query default | ✓ VERIFIED | `DEFAULT_HISTORY_LIMIT = 500` present with rationale comment; `Query(default=DEFAULT_HISTORY_LIMIT, gt=0)`, no `le=` |
| `backend/tests/api/test_routes.py` | Default-bound + override + validation tests | ✓ VERIFIED | All three new history tests present and passing; two cap-related watchlist tests present and passing |
| `backend/app/services/watchlist.py` | `MAX_WATCHLIST_SIZE` constant + newness-gated cap | ✓ VERIFIED | Constant present; guard raises before `with conn:`; no `fastapi` import (0 occurrences); no `WatchlistError` subclass |
| `backend/app/api/watchlist.py` | `ValueError` → `HTTPException(400)` translation | ✓ VERIFIED | `except ValueError as exc: raise HTTPException(status_code=400, detail=str(exc)) from exc` present; `MAX_WATCHLIST_SIZE` correctly absent (0 occurrences — cap not duplicated in route) |
| `backend/tests/api/test_chat.py` | LLM-path cap-bypass proof | ✓ VERIFIED | `test_llm_watchlist_add_at_cap_is_reported_failed` present and passing |
| `.planning/codebase/CONCERNS.md` | Annotated stale entries | ✓ VERIFIED | Both "Two DB connection entry points" and "Two-path DB connection convention" entries contain `Resolved in Phase 2 (DATA-01)` (2 occurrences) |

### Key Link Verification

| From | To | Via | Status | Details |
|------|-----|-----|--------|---------|
| `test_db_connection_guard.py` | `backend/app/` and `backend/db/` source files | `rglob("*.py")` + `ast` parse | ✓ WIRED | Live-tested: scanning covers ≥25 files including both allowlisted files; a real inserted call site was detected and failed the suite |
| `test_connection.py` | `db.crud.remove_watchlist_ticker` | import + call in regression test | ✓ WIRED | Import present, test passes |
| `app/api/portfolio.py` | `db.crud.get_portfolio_snapshots` | `get_portfolio_snapshots(conn, limit=limit)` | ✓ WIRED | Confirmed unchanged call shape at line 68 |
| `tests/api/test_routes.py` | `app.api.portfolio.DEFAULT_HISTORY_LIMIT` | import | ✓ WIRED | `from app.api.portfolio import DEFAULT_HISTORY_LIMIT` present, used in assertions |
| `app/api/watchlist.py` | `app.services.watchlist.add_ticker_to_watchlist` | `try/except ValueError` inside `db_conn` block | ✓ WIRED | Confirmed exact idiom match with `app/api/portfolio.py`'s `TradeError` pattern |
| `app/api/chat.py` | `app.services.watchlist.add_ticker_to_watchlist` | pre-existing broad `except Exception` → `status="failed"` | ✓ WIRED | Confirmed unmodified (`git diff --name-only backend/app/api/chat.py` empty across all phase commits); LLM-path test passes, proving the cap error surfaces correctly through this existing path |
| `app/services/watchlist.py` | `db.crud.get_watchlist` | row-count + membership read before `with conn:` | ✓ WIRED | Confirmed ordering: `existing = get_watchlist(...)` then guard then `with conn:` |

### Behavioral Spot-Checks

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Full backend suite green, no regressions | `cd backend && uv run --extra dev pytest -q` | 208 passed, 0 failed | ✓ PASS |
| Lint clean | `cd backend && uv run --extra dev ruff check app/ db/ tests/` | `All checks passed!` | ✓ PASS |
| Guard genuinely fails on a real violation (not vacuous) | Inserted `get_connection()` call into `app/deps.py`, ran guard test, reverted with `git checkout` | Failed naming `app/deps.py:31`, then passed again after revert; `git status --short backend/app/deps.py` empty | ✓ PASS |
| Cap + history + LLM-path test subset green | `pytest tests/services/test_watchlist_service.py tests/api/test_routes.py tests/api/test_chat.py -q` | 48 passed | ✓ PASS |
| No source files outside plan scope touched (`backend/db/`, `backend/app/main.py`) | `git diff --name-only HEAD~20 HEAD -- backend/db/ backend/app/main.py` | empty | ✓ PASS |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|--------------|------------|--------------|--------|----------|
| DATA-01 | 02-01-PLAN.md | Two DB connection entry points resolved structurally | ✓ SATISFIED | AST guard test live-verified to fail on misuse; seed-gate regression test pins non-resurrection; docs corrected |
| DATA-02 | 02-02-PLAN.md | Unbounded growth of `trades`/`portfolio_snapshots`/`chat_messages` has a guardrail | ✓ SATISFIED | `DEFAULT_HISTORY_LIMIT = 500` bounds `/history`; `trades` has no unbounded read path; `chat_messages` already limited to 20 (pre-existing) |
| DATA-03 | 02-03-PLAN.md | Watchlist has an enforced max size on both REST and LLM paths | ✓ SATISFIED | `MAX_WATCHLIST_SIZE = 25` enforced once in the service; both `POST /api/watchlist` (400) and `POST /api/chat` (200, `status="failed"`) surface the same rejection; idempotent re-add at cap still succeeds |

No orphaned requirements — REQUIREMENTS.md maps only DATA-01/02/03 to Phase 2, and all three appear in a plan's `requirements` frontmatter field.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `backend/app/deps.py` | 9-12 | Stale docstring claim: "calling `get_connection()` on every request would silently resurrect deleted default watchlist tickers" — this is the same stale claim Task 3 of 02-01-PLAN.md corrected in `db_utils.py`/`CLAUDE.md`/`CONCERNS.md`, but `deps.py` was not in that task's file list and was missed | ℹ️ INFO | Does not affect DATA-01's enforcement (the guard test structurally prevents misuse regardless of this prose), but is a residual documentation inaccuracy of exactly the kind this phase set out to eliminate. Non-blocking; worth a one-line follow-up. |
| `backend/app/services/watchlist.py` | 92-107 (`add_ticker_to_watchlist`) | Non-atomic two-system write: DB insert commits (`with conn:`) before `await market_source.add_ticker(ticker)`, with no rollback if the latter raises | 🛑 BLOCKER (per code review `02-REVIEW.md` CR-01) — **pre-existing, not introduced by this phase**; does not affect whether DATA-01/02/03 success criteria were met (it is an atomicity/rollback gap orthogonal to cap enforcement, which is correctly implemented and tested) | Flagged for awareness per this task's instructions; not counted against Phase 2 goal achievement since the phase's specific success criteria (cap rejection working, bounded history, connection guard) are all independently verified as true. Should be tracked as a follow-up (e.g., a Phase 4 hardening item or a new backlog entry), not re-opened as a Phase 2 gap. |
| `backend/app/services/watchlist.py` | 92-104 | TOCTOU race in cap check under concurrent requests (WR-01 in `02-REVIEW.md`) | ⚠️ WARNING — pre-existing design gap, not a Phase 2 regression | Low likelihood for a single-user localhost app; not a blocker for this phase's goal. |
| `backend/app/db_utils.py` | 25-27 | Docstring claims `open_conn()` and `get_connection()` share identical pragma configuration; not fully accurate (`journal_mode=WAL` differs) — WR-03 in `02-REVIEW.md` | ℹ️ INFO — pre-existing, harmless today (WAL is a file-level property) | Not a Phase 2 introduced defect; noted for completeness. |

No `TBD`/`FIXME`/`XXX`/`TODO`/`HACK`/`PLACEHOLDER` markers found in any file modified by this phase.

### Human Verification Required

None. This phase is backend-only, and every observable truth (guard enforcement, bounded history response, watchlist cap on both REST and LLM paths, full suite green) is verifiable programmatically and was independently reproduced by this verifier (not merely read from SUMMARY.md). No visual, real-time, or external-service-dependent behavior was introduced.

### Gaps Summary

No gaps. All four roadmap Success Criteria for Phase 2 are independently verified against the actual codebase (not SUMMARY claims): the AST connection guard was live-tested to genuinely fail on an inserted violation and pass cleanly after revert; the portfolio-history endpoint's `DEFAULT_HISTORY_LIMIT = 500` bound and Query wiring were read directly from source and confirmed by the associated tests; the watchlist's `MAX_WATCHLIST_SIZE = 25` cap was confirmed enforced exactly once in the shared service layer (absent from the route layer) with correct newness-gating and correct HTTP 400 / chat `status=failed` surfacing on both paths; and the full backend suite was independently re-run, showing 208 passed / 0 failed with ruff clean.

The code review's CR-01 finding (non-atomic watchlist-add commit ordering) is a real, pre-existing bug worth fixing, but it is orthogonal to this phase's specific success criteria (all of which concern connection-guard enforcement, response-size bounding, and cap enforcement — not add/remove atomicity) and predates this phase's changes per the review's own file-line citations. It does not block phase completion; it is flagged above for future tracking.

---

_Verified: 2026-07-29T00:00:00Z_
_Verifier: Claude (gsd-verifier)_
