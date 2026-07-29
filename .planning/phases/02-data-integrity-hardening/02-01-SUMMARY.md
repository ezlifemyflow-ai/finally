---
phase: 02-data-integrity-hardening
plan: 01
subsystem: backend-db
tags: [architecture-test, ast, sqlite, seeding, documentation]
requires: []
provides:
  - "backend/tests/test_db_connection_guard.py — AST call-site guard for db.get_connection"
  - "Seed-gate non-resurrection regression coverage in tests/db/test_connection.py"
  - "Corrected DB-connection rationale in backend/CLAUDE.md, app/db_utils.py, CONCERNS.md"
affects:
  - "Any future module under backend/app/ or backend/db/ that needs a DB connection"
tech-stack:
  added: []
  patterns:
    - "Architectural/static-analysis test using stdlib ast + pathlib.rglob (first of its kind in this repo)"
    - "Anti-vacuous-pass assertions: scan-coverage floor + scanner positive/negative controls"
key-files:
  created:
    - backend/tests/test_db_connection_guard.py
  modified:
    - backend/tests/db/test_connection.py
    - backend/app/db_utils.py
    - backend/CLAUDE.md
    - .planning/codebase/CONCERNS.md
decisions:
  - "Enforced the DB-connection convention as a pytest test (D-01), not a rename, custom ruff rule, or CI script"
  - "No runtime guard added to get_connection() (D-02) — it keeps its 'safe to call repeatedly' contract, which two test conftests depend on"
  - "Documented the resurrection scenario as unreachable rather than deleting the concern — the call-site split is retained as defense-in-depth"
metrics:
  duration: ~25 min
  completed: 2026-07-29
  tasks: 3
  commits: 3
  tests-added: 7
requirements: [DATA-01]
---

# Phase 2 Plan 1: DB Connection Guard & Seed-Gate Pinning Summary

AST-based pytest guard that fails the suite on any `db.get_connection()` call site outside `app/main.py` and `db/connection.py`, plus a regression test pinning the `users_profile` seed gate that makes default-ticker resurrection unreachable — and three document corrections replacing a confidently-described live bug with what the code actually does.

## What Was Built

**Task 1 — `backend/tests/test_db_connection_guard.py` (new, 140 lines, commit `3ca0e12`)**

Parses every `.py` file under `backend/app/` and `backend/db/` with stdlib `ast` and reports any `get_connection(...)` call expression outside the allowlist `{app/main.py, db/connection.py}`. `ast` rather than a regex because this codebase discusses `get_connection()` in many docstrings — a text search yields nine false positives to one real call site.

Three call forms are detected: direct import (`from db import get_connection`), module attribute (`db.get_connection(p)`), and aliased import (`from db import get_connection as gc`). Docstring and `#` comment mentions are ignored.

Two anti-vacuous-pass safeguards, both required by the plan's threat register (T-02-02):
- `test_scan_actually_covered_the_source_tree` asserts `len(scanned) >= 25` and that both `app/main.py` and `db/connection.py` are in the scanned set — a silently-empty `rglob` cannot pass.
- `TestScannerItself` holds four positive/negative controls feeding synthetic source strings to `find_get_connection_calls`, proving the scanner can still fail.

Allowlist membership is compared as `Path` objects derived from `relative_to(BACKEND_DIR)`, never raw strings — on Windows `"app\main.py" != "app/main.py"`, which would have silently disabled the allowlist.

**Task 2 — seed-gate regression test (commit `4a45bac`)**

`TestIdempotentInit::test_deleted_default_ticker_is_not_resurrected` in `backend/tests/db/test_connection.py`: delete AAPL, commit, close, reconnect via `get_connection()`, assert AAPL is still gone and 9 tickers remain. Passes against the current unmodified `backend/db/seed.py`, as the plan required.

**Task 3 — prose corrections (commit `054e85a`)**

`backend/app/db_utils.py`, `backend/CLAUDE.md` (two sections), and `.planning/codebase/CONCERNS.md` (two entries) all asserted that a post-startup `get_connection()` call *would silently resurrect* a deleted default ticker. It would not. All three now describe the actual two-layer protection: the `users_profile` seed gate (data level, already correct) plus the call-site split (now guard-enforced), with the real cost of a stray call stated as redundant `executescript` + `SELECT` work per request.

## Key Finding Confirmed

The plan's `<critical_context>` was correct and load-bearing: **the documented bug cannot occur today.** `seed_default_data()` returns early when a `users_profile` row exists (`backend/db/seed.py:38-42`), so `INSERT OR IGNORE` never re-runs after first init. The regression test was written to assert *non*-resurrection and passed on first run with zero source changes. No file under `backend/db/` was touched.

## Verification Evidence

| Check | Result |
|-------|--------|
| `pytest tests/test_db_connection_guard.py -q` | 6 passed |
| `pytest tests/db/test_connection.py -q` | 20 passed (baseline 19, +1) |
| `pytest -q` (full backend suite) | **199 passed**, 0 failed (baseline 192) |
| `ruff check app/ db/ tests/` | `All checks passed!` |
| `git diff --name-only backend/db/ backend/app/main.py` | empty — both untouched |
| `git diff -U0 backend/app/db_utils.py` hunks | single hunk `@@ -4,16 +4,28 @@` — confined to the module docstring; `open_conn` byte-identical |

**Wiring proof (the guard is not vacuously green).** A real violation was temporarily inserted into `backend/app/deps.py` (`from db import get_connection` + `get_connection(request.app.state.db_path)`). `test_no_unsanctioned_get_connection_calls` FAILED with `AssertionError: ... app/deps.py:31`. Reverted via `git checkout -- backend/app/deps.py`; `git status --porcelain backend/app/deps.py` returned empty and the 6 tests passed again.

**Acceptance-criteria greps.** Stale fragments all return 0: `"that constraint no longer blocks the"` (db_utils.py), `"silently resurrects"` and `"including repeatedly (e.g., once per request"` (CLAUDE.md). New markers present: `users_profile` in db_utils.py (1), `test_db_connection_guard` in backend/CLAUDE.md (2), `Resolved in Phase 2 (DATA-01)` in CONCERNS.md (2). Preserved: `does not support ':memory:'` in db_utils.py (1).

## Deviations from Plan

None — plan executed exactly as written. No Rule 1-4 deviations were triggered; no auto-fixes were needed. The plan's prohibitions (do not edit `backend/db/seed.py`, `backend/db/connection.py`, or `backend/app/main.py`) were all honored and verified by `git diff --name-only`.

One plan-anticipated ambiguity resolved silently: the plan's acceptance criteria drafted the wiring proof with a false start (`append a line \`_ = get_connection\` -> no; instead ...`). The instruction's actual intent — insert a real call in a function body — was followed.

## Known Stubs

None. No placeholder values, empty returns, or TODO markers were introduced.

## Threat Flags

None. This plan added no network endpoints, auth paths, or schema changes. The one new file-access surface (`rglob` under `BACKEND_DIR`) is the `T-02-03` disposition already accepted in the plan's threat register: a fixed, code-controlled root derived from `Path(__file__)` with no user input and no traversal vector, executed at test time only.

## What Future Plans Need to Know

- **Adding a new backend module that needs a DB connection?** Use `app.deps.db_conn(request)` in routes or `app.db_utils.open_conn()` in background tasks. Reaching for `db.get_connection()` now fails `pytest`, with an error message naming the file, the line, and the correct alternative.
- **The allowlist is `ALLOWED_CALLERS` in `backend/tests/test_db_connection_guard.py`.** Adding an entry is a deliberate, reviewable act — which is the point. `tests/` is outside `SCAN_ROOTS` entirely, so test fixtures calling `get_connection()` per-test remain unaffected.
- **`get_connection()` was not changed.** It is still safe to call repeatedly. `tests/db/conftest.py` and `tests/services/conftest.py` both call it per-test by design (D-02); a runtime guard would have broken them.
- **RESEARCH.md Open Question 1** (swapping `app/main.py:89`'s `get_connection` for `open_conn`) remains deliberately unaddressed — D-01 sanctions that call site, and the plan ruled the edit out as gratuitous risk near the order-sensitive static mount.

## Self-Check: PASSED

- `backend/tests/test_db_connection_guard.py` — FOUND
- `backend/tests/db/test_connection.py` contains `test_deleted_default_ticker_is_not_resurrected` — FOUND (1 match)
- `backend/tests/test_db_connection_guard.py` contains `ALLOWED_CALLERS` — FOUND (2 matches)
- Commit `3ca0e12` — FOUND in `git log`
- Commit `4a45bac` — FOUND in `git log`
- Commit `054e85a` — FOUND in `git log`
- Working tree clean after final task commit (`git status --short` empty)
