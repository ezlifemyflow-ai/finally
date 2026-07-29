---
phase: 02-data-integrity-hardening
plan: 02
subsystem: api
tags: [fastapi, pagination, sqlite, pytest, dos-hardening]

# Dependency graph
requires:
  - phase: 01-repository-hygiene-and-documentation-accuracy
    provides: Clean, green backend test baseline (192 tests) to regress against
provides:
  - Bounded default response size on `GET /api/portfolio/history` (500 snapshots)
  - `DEFAULT_HISTORY_LIMIT` policy constant as the single source of truth for history page size
  - Three regression tests pinning the default bound, the explicit-override behavior, and the `gt=0` validation
affects: [frontend-test-coverage, e2e-and-docker-verification]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Response-size policy expressed as a public module-level constant in the route layer, never in `db/crud.py`"
    - "FastAPI `Query(default=<CONST>, gt=0)` as the pagination default mechanism (no hand-rolled `if limit is None` branch)"

key-files:
  created: []
  modified:
    - backend/app/api/portfolio.py
    - backend/tests/api/test_routes.py

key-decisions:
  - "Default history page size is 500 snapshots (~4.2h at the 30s snapshot cadence) — D-05"
  - "Policy lives in `app/api/portfolio.py`, not `db/crud.py` (policy-free) and not a new `app/services/history.py` (pure indirection)"
  - "No `le=` ceiling added — an explicit `?limit=N` overrides in both directions by design (D-05); a hard cap remains a one-token change if the posture changes"
  - "`limit` annotation narrowed from `int | None` to `int` so the type cannot lie and no dead `limit is None` branch can be reintroduced (RESEARCH Pitfall 6)"

patterns-established:
  - "Module-level policy constant: public `UPPER_SNAKE`, placed after imports and before the router, preceded by a `#:` rationale comment citing the driving decision"
  - "Negative-control verification: temporarily revert the production change to prove the new test actually fails, then restore"

requirements-completed: [DATA-02]

# Metrics
duration: 14min
completed: 2026-07-29
---

# Phase 2 Plan 02: Bounded Portfolio History Responses Summary

**`GET /api/portfolio/history` now defaults to the most recent 500 snapshots via a `DEFAULT_HISTORY_LIMIT` route-layer policy constant, closing the unbounded-response DoS path on a long-running container while leaving explicit `?limit` overrides intact.**

## Performance

- **Duration:** ~14 min
- **Started:** 2026-07-29T00:00:00Z (approx.)
- **Completed:** 2026-07-29
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments

- Added `DEFAULT_HISTORY_LIMIT = 500` to `backend/app/api/portfolio.py` with a rationale comment citing the 30s snapshot cadence, the ~4.2h coverage math, why the policy is not in `db/crud.py`, and decision D-05.
- Changed the `/history` route's `limit` parameter from `int | None = Query(default=None, ...)` to `int = Query(default=DEFAULT_HISTORY_LIMIT, ...)`, preserving `gt=0` and adding no `le=` ceiling.
- OpenAPI now advertises `{'type': 'integer', 'exclusiveMinimum': 0, 'default': 500}` for the parameter.
- Added three route tests that seed 600 snapshots and pin: the 500-row default bound (asserting the **most recent** window, not the oldest), explicit-override behavior in both directions, and the preserved 422 on `?limit=0`.
- Backend suite grew from 192 to **195 passing**, ruff clean.

## Task Commits

1. **Task 1: Add DEFAULT_HISTORY_LIMIT and bound the GET /history Query default** — `805ec37` (feat)
2. **Task 2: Add default-bound and explicit-override tests** — `8f437bc` (test)

## Files Created/Modified

- `backend/app/api/portfolio.py` — Added the `DEFAULT_HISTORY_LIMIT` policy constant with rationale comment; bounded the `/history` `limit` Query default and narrowed its annotation to `int`. Route body, `db_conn` wrapper, and `get_portfolio_snapshots(conn, limit=limit)` call unchanged.
- `backend/tests/api/test_routes.py` — Added a `_seed_snapshots` module-level helper (own connection against the fixture's temp-file DB, explicit `commit()` since `insert_portfolio_snapshot` does not commit) plus `test_history_default_limit_bounds_response`, `test_history_explicit_limit_overrides_default`, and `test_history_rejects_non_positive_limit`. The two pre-existing history tests are untouched.

## Decisions Made

None beyond the plan — D-03, D-04, and D-05 were followed exactly. Specifically honored:

- No pruning, downsampling, or retention deletion job; rows still accumulate in SQLite indefinitely. Only the API response is bounded (D-03).
- Scope limited to `portfolio_snapshots`. `db.crud.get_trades()` has no calling route and `get_recent_chat_messages()` already defaults to `limit=20`, so neither needed a change (D-04).
- No `le=` clamp. `?limit=999999999` intentionally still returns everything (D-05); this is recorded as accepted threat `T-02-06`.
- `backend/db/crud.py` and `backend/app/services/` untouched — verified via `git diff --name-only backend/db/` returning nothing.

## Deviations from Plan

None — plan executed exactly as written.

## Issues Encountered

- **Worktree base drift (pre-execution):** the worktree spawned with HEAD at `1f8b365` ("Ready for teams"), not the expected base `06fef47`. The mandated `<worktree_branch_check>` detected this via `git merge-base` and corrected it with `git reset --hard 06fef47` before any file was touched. HEAD was on `worktree-agent-aa5e4e43a479f5c9b` (correct namespace, not a protected ref), so no halt was required.
- **Snapshot ordering determinism (anticipated, did not materialize):** `db.crud.get_portfolio_snapshots` orders by `recorded_at`, and `_now()` is `datetime.now(UTC).isoformat()`. 600 rapid inserts could in principle tie on the timestamp and make the "first element is `10_000.0 + 100`" assertion order-dependent. It did not occur here (Python 3.14 on Windows uses `GetSystemTimePreciseAsFileTime`; Linux/CI uses `clock_gettime`), and the tests pass deterministically across repeated runs. Flagged so a future flake in `test_history_default_limit_bounds_response` is diagnosed quickly rather than re-derived.

## Verification

All plan verification steps executed and green:

1. `pytest tests/api/test_routes.py -k history -q` — **5 passed** (2 pre-existing + 3 new).
2. `pytest tests/db/test_crud.py -q` — 0 failed; the policy-free `limit=None` "fetch everything" branch is intact.
3. `pytest -q` — **195 passed**, 0 failed (baseline was 192; strictly greater as required).
4. `ruff check app/ db/ tests/` — `All checks passed!`.
5. `git diff --name-only HEAD~2 HEAD` — exactly `backend/app/api/portfolio.py` and `backend/tests/api/test_routes.py`; no deletions (`--diff-filter=D` empty), no untracked files.
6. OpenAPI parameter schema: `{'type': 'integer', 'exclusiveMinimum': 0, 'description': 'Most recent N snapshots (default 500)', 'default': 500, 'title': 'Limit'}`.
7. **Negative control:** with the route default temporarily reverted to `default=None`, `test_history_default_limit_bounds_response` failed with `AssertionError: assert 600 == 500`, proving the assertion is genuinely tied to the route default. The Task 1 edit was then re-applied by hand and `git status --short` confirmed `backend/app/api/portfolio.py` byte-identical to its committed state.

## Threat Model Coverage

| Threat ID | Disposition | Status |
|-----------|-------------|--------|
| T-02-05 (unbounded default response) | mitigate | **Mitigated** — `Query(default=DEFAULT_HISTORY_LIMIT, gt=0)`, regression-tested against 600 seeded snapshots |
| T-02-06 (explicit `?limit=999999999`) | accept | Accepted per D-05; localhost-only, single-user, no auth surface. `Query(..., le=5000)` is the one-token change if the posture changes |
| T-02-07 (`?limit=0` / negative) | mitigate | **Mitigated** — `gt=0` preserved, pinned by `test_history_rejects_non_positive_limit` |
| T-02-08 (SQL injection via `limit`) | accept | Already mitigated — `db/crud.py` uses `?` placeholders; FastAPI coerces to `int`. This plan adds no SQL |
| T-02-SC (supply chain) | accept | No packages installed. `backend/pyproject.toml` and `backend/uv.lock` unchanged; only the already-imported `fastapi.Query` was used |

No new security-relevant surface (endpoints, auth paths, file access, schema changes) was introduced beyond what the plan's threat model already covers.

## Known Stubs

None — no placeholder values, empty returns, or unwired data paths were introduced.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- DATA-02 is closed; Phase 2 Success Criterion 2 ("`GET /api/portfolio/history` returns a bounded result set even against a long-running container's history") is satisfied for the default path, with the explicit-override carve-out documented and accepted.
- Zero frontend/E2E blast radius: `frontend/src/hooks/usePortfolioHistory.ts` always sends `?limit=200` and never exercises the default; `test/tests/05-visualization.spec.ts` asserts `snapshots.length >= 2`, far under 500. Neither needed a change, but Phase 4 should still re-run the E2E suite after the phase merges.
- No blockers.

## Self-Check: PASSED

- `backend/app/api/portfolio.py` — FOUND
- `backend/tests/api/test_routes.py` — FOUND
- `.planning/phases/02-data-integrity-hardening/02-02-SUMMARY.md` — FOUND
- Commit `805ec37` (Task 1, feat) — FOUND
- Commit `8f437bc` (Task 2, test) — FOUND
- Commit `1823495` (metadata, docs) — FOUND
- Working tree clean; no uncommitted or untracked files.
- No shared orchestrator artifacts touched (`STATE.md`, `ROADMAP.md`, `REQUIREMENTS.md` all unmodified — worktree mode).

---
*Phase: 02-data-integrity-hardening*
*Completed: 2026-07-29*
