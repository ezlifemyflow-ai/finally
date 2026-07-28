---
phase: 01-repository-hygiene-documentation-accuracy
plan: 01
subsystem: infra
tags: [git, gitignore, playwright, sqlite, documentation, fastapi, staticfiles]

# Dependency graph
requires: []
provides:
  - "Clean git index: no vendored test/node_modules, no runtime db/finally.db"
  - "backend/CLAUDE.md API Layer section accurately describes the StaticFiles mount of frontend/out at /"
  - "Re-confirmed green test baseline (backend 192/192, frontend 17/17) after hygiene changes"
affects: [docker-verification, db-connection-footgun, frontend-test-coverage]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Generated/vendored artifacts are untracked via `git rm --cached` only; working copies are never deleted"
    - "Backend docs are corrected against app/main.py as source of truth, not rewritten from memory"

key-files:
  created:
    - .planning/phases/01-repository-hygiene-documentation-accuracy/01-01-SUMMARY.md
  modified:
    - backend/CLAUDE.md

key-decisions:
  - "Untracked test/node_modules and db/finally.db with `git rm --cached` only -- working copies preserved so Playwright tooling needs no reinstall and the runtime DB survives"
  - "Did not modify .gitignore or test/.gitignore -- both already carry the needed rules; adding duplicates would be churn"
  - "Accepted the residual that prior commits still contain db/finally.db; it holds only simulated single-user data (no credentials, no PII), so history rewriting stays out of scope"
  - "Committed the whole plan as one hygiene commit (plan-directed) rather than per-task commits, because Task 3's acceptance criteria assert a single combined commit stat"

patterns-established:
  - "Doc-drift fixes verify with sequential exit-1 guards plus markdown-bold-tolerant grep patterns, never an && chain with an || success fallback"

requirements-completed: [HYG-01, HYG-02, HYG-03]

# Metrics
duration: 12min
completed: 2026-07-29
---

# Phase 01 Plan 01: Repository Hygiene & Documentation Accuracy Summary

**Untracked 64 vendored Playwright files and the runtime SQLite DB from the git index (working copies intact), and replaced backend/CLAUDE.md's stale "static serving isn't wired" claim with the real StaticFiles-mount behavior**

## Performance

- **Duration:** ~12 min
- **Tasks:** 3
- **Files modified:** 66 (65 index-only deletions + 1 doc edit)

## Accomplishments

- **HYG-01:** `test/node_modules/` (64 tracked files, incl. `.bin/playwright*` executables) removed from the git index. The directory is still on disk, so E2E tooling needs no reinstall, and `test/.gitignore`'s `node_modules/` rule keeps it out going forward. Dependency provenance returns to `test/package-lock.json` + `npm ci`, restoring integrity-hash verification that a git-vendored copy bypasses (threat T-01-02).
- **HYG-02:** `db/finally.db` removed from the git index while remaining on disk and fully functional. `db/.gitkeep` stays tracked as the Docker volume mount-point marker per PLAN.md section 4, protected by the `!/db/.gitkeep` negation.
- **HYG-03:** `backend/CLAUDE.md`'s `### Running the server locally` paragraph now describes what `create_app()` actually does: the `StaticFiles` mount of `frontend/out` at `/`, registered last so it never shadows `/api/*`, with the walk-up path resolution rationale and the conditional-on-build 404 behavior. The stale `# TODO` pointer is gone.
- Fixed adjacent drift in the same paragraph: `/api/chat` was missing from the served-route list despite `chat_router` being registered.
- Re-verified the test baseline: backend **192 passed**, frontend **17 passed** (5 files) — both exactly at the ROADMAP baseline.

## Task Commits

The plan explicitly directed a single commit at the end (Task 1 stages deletions, Task 2 edits the doc, Task 3 verifies then commits), and Task 3's acceptance criteria assert a single combined `git show --stat HEAD`. All three tasks therefore landed in one commit:

1. **Tasks 1-3 (untrack + doc fix + verification)** — `ec6c2da` (chore)

**Plan metadata:** committed separately with this SUMMARY.

## Files Created/Modified

- `backend/CLAUDE.md` — API Layer section corrected: `StaticFiles` mount of `frontend/out` documented, mount-last ordering rationale preserved, conditional-on-build behavior described, `/api/chat` added to the route list (+24/-7 lines, confined to one paragraph)
- `test/node_modules/**` — 64 files removed from the git index only; all still present on disk
- `db/finally.db` — removed from the git index only; still present on disk (81920 bytes)

## Decisions Made

- **`git rm --cached` exclusively.** Plain `git rm` / `rm` / `Remove-Item` were never used. Post-operation assertions confirmed `test -d test/node_modules` and `test -f db/finally.db` both still succeed (threat T-01-03 mitigation), and the DB file was re-checked after the backend suite ran.
- **No ignore-file edits.** `.gitignore` line 213 (`/db/*.db`) and `test/.gitignore` line 1 (`node_modules/`) were confirmed present *before* untracking. `git status --porcelain .gitignore test/.gitignore` is empty — both are byte-identical to their pre-task state.
- **Single commit instead of per-task commits.** Deviates from the executor's default atomic-per-task protocol, but follows the plan's explicit instruction and is required by Task 3's acceptance criteria.

## Deviations from Plan

None — plan executed exactly as written. No deviation rules (1-4) were triggered.

One environment step was required that the plan did not anticipate (see Issues Encountered), but it created no repo change and is not a plan deviation.

## Issues Encountered

- **Worktree lacked installed dependency trees.** This plan ran in an isolated git worktree, where `frontend/node_modules` and `backend/.venv` are gitignored and therefore not checked out. Task 3's suites could not run without restoring them.
  - **Resolution:** `npm ci` in `frontend/` (lockfile-pinned restore from the committed `frontend/package-lock.json`, 293 packages) and `uv run --extra dev` auto-syncing `backend/.venv` from the committed `backend/uv.lock` (72 packages). Both are lockfile-verified restores of already-declared dependencies — no package was added, upgraded, or substituted, so threat T-01-SC's "accept" disposition still holds and the Package Legitimacy Gate remains inapplicable.
  - Both restored trees are gitignored and contributed nothing to the commit (verified: 65 deletions + 1 modification, no additions).
- `npm ci` reported 8 pre-existing advisories (3 moderate, 4 high, 1 critical) in the frontend dependency tree. Out of scope for this hygiene plan — flagged here, not acted on.

## Verification Results

All 11 plan-level verification steps pass:

| # | Check | Result |
|---|-------|--------|
| 1 | `git ls-files test/node_modules \| wc -l` | `0` (was 64) |
| 2 | `git ls-files db/finally.db` | empty |
| 3 | `git ls-files db/.gitkeep` | `db/.gitkeep` (preserved) |
| 4 | `test -d test/node_modules && test -f db/finally.db` | both succeed |
| 5 | `git status --porcelain -uall <paths> \| grep '^??'` | no output (ignore rules cover both) |
| 6 | `grep -iE 'not\*{0,2} wired yet' backend/CLAUDE.md` | no matches |
| 7 | `grep -iE 'TODO.*(app/main\.py\|frontend/out)' backend/CLAUDE.md` | no matches |
| 8 | `StaticFiles` + `frontend/out` + `/api/chat` in backend/CLAUDE.md | all present (lines 97, 102, 90) |
| 9 | `git show --name-status HEAD -- backend/app backend/db frontend/src` | empty (no app code changed) |
| 10 | `cd backend && uv run --extra dev pytest -q` | **192 passed** |
| 11 | `cd frontend && npm test` | **17 passed** (5 files) |

Commit composition confirmed: 65 `D` + 1 `M`, exactly the two target paths plus `backend/CLAUDE.md`.

## Known Stubs

None.

## Threat Flags

None — this plan changed no application code and introduced no new network endpoint, auth path, file-access pattern, or schema change. All four `mitigate` dispositions in the plan's threat register (T-01-01 through T-01-04) were applied as written.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- Repo index is clean of vendored dependencies and runtime state; subsequent phases won't fight spurious diffs from `db/finally.db` mutating during local runs.
- Backend and frontend baselines are re-confirmed green, giving the remaining hardening phases (DB-connection footgun, table-growth guardrails, Docker verification, frontend test coverage) a trustworthy starting point.
- **Note for the Docker-verification phase:** `db/finally.db` is now untracked, so a fresh clone starts with no database file. This is the intended PLAN.md section 7 behavior (lazy init + seed on first request) and should be explicitly exercised there.
- **Residual, accepted:** prior commits still contain `db/finally.db`. History rewriting is out of scope for this milestone; the file holds only simulated portfolio data with no credentials or PII.

## Self-Check: PASSED

- `backend/CLAUDE.md` exists and contains the corrected prose — FOUND
- `.planning/phases/01-repository-hygiene-documentation-accuracy/01-01-SUMMARY.md` exists — FOUND
- Commit `ec6c2da` (hygiene changes) exists in `git log` — FOUND
- Commit `8b50042` (SUMMARY) exists in `git log` — FOUND
- `test/node_modules/` and `db/finally.db` present on disk, absent from `git ls-files` — CONFIRMED
- `.planning/STATE.md` and `.planning/ROADMAP.md` unmodified (orchestrator-owned) — CONFIRMED

---
*Phase: 01-repository-hygiene-documentation-accuracy*
*Completed: 2026-07-29*
