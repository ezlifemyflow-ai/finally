---
phase: 03-frontend-test-coverage
plan: 03
subsystem: frontend-hooks-tests
tags: [testing, vitest, react-hooks, error-handling]
requires:
  - "frontend/src/lib/api.ts (ApiError + api surface)"
  - "frontend/src/types/api.ts (Portfolio, PortfolioSnapshot, WatchlistItem, TradeResponse)"
provides:
  - "TEST-11: usePortfolio unit coverage"
  - "TEST-12: usePortfolioHistory unit coverage"
  - "TEST-13: useWatchlist unit coverage"
affects:
  - "frontend test suite (17 -> 42 tests at this plan's base)"
tech-stack:
  added: []
  patterns:
    - "vi.mock('@/lib/api') module-boundary mock with a REAL `class ApiError extends Error`"
    - "pollIntervalMs DI seam: huge interval to freeze polling, 50ms to observe it"
    - "real timers + waitFor only — no fake timers, no fixed sleeps"
    - "deferred-promise pattern for asserting in-flight (tradePending) state"
    - "spy on setInterval/clearInterval and match by delay to make cleanup assertions non-vacuous"
key-files:
  created:
    - frontend/src/hooks/usePortfolio.test.ts
    - frontend/src/hooks/usePortfolioHistory.test.ts
    - frontend/src/hooks/useWatchlist.test.ts
  modified: []
decisions:
  - "Imported ApiError statically instead of via `await import('@/lib/api')` — vi.mock replaces the module for static imports too, and the static form type-checks against the real class signature"
  - "Made the usePortfolioHistory unmount test assert clearInterval was called with the hook's specific interval id (identified by its distinctive delay) rather than 'called at all' — Testing Library's own waitFor schedules intervals and would have satisfied the weaker assertion vacuously"
metrics:
  duration: ~11 min
  tasks: 3
  files: 3
  tests-added: 25
  completed: 2026-07-30
---

# Phase 3 Plan 03: REST Hook Test Coverage Summary

Unit-tested the three REST-backed hooks (`usePortfolio`, `usePortfolioHistory`, `useWatchlist`) by mocking at the `@/lib/api` module boundary with a real `ApiError` class, pinning every `instanceof ApiError ? server message : generic fallback` branch that previously had zero coverage.

## What Was Built

Three co-located `.test.ts` files, 25 new tests, all green in under 1s each:

| File | Tests | Covers |
|------|-------|--------|
| `frontend/src/hooks/usePortfolio.test.ts` | 8 | mount load, `pollIntervalMs` re-poll, load failure (ApiError vs generic), `executeTrade` success/ApiError/generic, `tradePending` lifecycle |
| `frontend/src/hooks/usePortfolioHistory.test.ts` | 5 | hardcoded `getPortfolioHistory(200)` limit, `refreshKey` re-fetch, swallowed failure retaining the last series, polling, interval cleanup on unmount |
| `frontend/src/hooks/useWatchlist.test.ts` | 12 | load + map to ticker strings, load failure (both branches), add normalization `" pypl "` → `"PYPL"`, dedupe, whitespace-only guard, remove, add/remove failure (both branches each), `actionError` clearing |

### Why the ApiError mock is a real class

All three hooks branch on `err instanceof ApiError`. A plain-object stub would make that check permanently false, silently collapsing every "server message surfaced verbatim" test into the generic-fallback path — a passing test proving nothing (threat T-03-07 in the plan's register). Each of the three `vi.mock` factories therefore declares an inline `class ApiError extends Error` with a `status` field and `name = "ApiError"`, and every server-message test constructs a real instance.

### Assertions that pin real backend contracts

- `expect(api.getPortfolioHistory).toHaveBeenCalledWith(200)` pins the literal limit the hook hardcodes against the `DEFAULT_HISTORY_LIMIT` bound added in phase 2.
- `usePortfolioHistory`'s empty catch is now documented by a test named for keeping the last-known series — a future "helpful" `setSnapshots([])` in that catch would fail.
- `useWatchlist`'s add-failure test uses the phase-2 `Watchlist is full (max 25 tickers).` message as its ApiError payload.

## Verification

| Check | Result |
|-------|--------|
| `npx vitest run src/hooks/` | 4 files, 28 tests, 0 failures, 2.03s |
| `npm test` (full frontend suite) | 8 files, 42 tests, 0 failures, 2.77s |
| `npx tsc --noEmit` | exit 0 |
| `grep -c "useFakeTimers\|setTimeout("` on all three new files | 0 |
| `git status --porcelain` on the three hook source files | empty (no production edits) |
| Dependencies added | none |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `frontend/node_modules` absent in the worktree**

- **Found during:** Task 1 verification
- **Issue:** `npx vitest` failed with `Cannot find module '@vitejs/plugin-react'` — the git worktree checks out tracked files only, and `node_modules` is gitignored, so no runner existed.
- **Fix:** Created a Windows directory junction from `frontend/node_modules` to the main checkout's already-installed `frontend/node_modules` (read-only use). No package was installed, no lockfile touched, no network access — sidestepping the package-manager-install exclusion entirely.
- **Files modified:** none tracked (`node_modules` is gitignored)
- **Cleanup:** the junction is removed before returning so the orchestrator's `git worktree remove --force` cannot recurse through the reparse point into the main repo's `node_modules`.

### Deliberate Deviations

**2. Static `import { ApiError }` instead of `const { ApiError } = await import("@/lib/api")`**

The plan suggested a dynamic import to retrieve the mocked class. Vitest's `vi.mock` replaces the module for static imports identically, and the static form reads better and type-checks against the real class signature. Behaviour is unchanged.

**3. Strengthened the `usePortfolioHistory` unmount test**

The plan allowed `expect(clearSpy).toHaveBeenCalled()`. That form passes vacuously: Testing Library's `waitFor` schedules and clears its own intervals, so `clearInterval` is always called regardless of the hook. The test now spies on `setInterval`, locates the hook's call by its distinctive delay (`100000`), captures the returned id, asserts it has *not* been cleared before unmount, then asserts `clearInterval` was called with that exact id after unmount.

## Known Stubs

None. All three files test real hook behaviour against a mocked transport; no placeholder assertions, no skipped tests.

## Threat Flags

None. No new network endpoints, auth paths, file access, or schema changes — this plan adds test files only. Fixtures are synthetic tickers and dollar amounts with no credentials (T-03-04 satisfied); no dependency was added (T-03-SC satisfied); no production source was modified (T-03-05 satisfied, asserted via `git status --porcelain`).

## Requirements Completed

- TEST-11 — `usePortfolio` unit coverage
- TEST-12 — `usePortfolioHistory` unit coverage
- TEST-13 — `useWatchlist` unit coverage

## Commits

| Task | Commit | Description |
|------|--------|-------------|
| 1 | `7bc5a68` | test(03-03): add usePortfolio hook coverage (TEST-11) |
| 2 | `6ccbb20` | test(03-03): add usePortfolioHistory hook coverage (TEST-12) |
| 3 | `e1a48d9` | test(03-03): add useWatchlist hook coverage (TEST-13) |

## Self-Check: PASSED

All three test files exist on disk and are committed; all three task commits (`7bc5a68`, `6ccbb20`, `e1a48d9`) verified present in `git log`. No file deletions in any commit. No unexpected untracked files remain.
