---
phase: 03-frontend-test-coverage
plan: 04
subsystem: frontend-testing
tags: [testing, vitest, react-context, sse, regression]
requires:
  - frontend/src/context/PriceStreamContext.tsx
  - frontend/src/test/mockEventSource.ts
  - frontend/src/types/api.ts
provides:
  - TEST-10 unit coverage for PriceStreamContext
  - ">264-tick array-mutation regression test (ROADMAP Phase 3 success criterion 2)"
affects:
  - frontend unit test suite (17 -> 33 tests)
tech-stack:
  added: []
  patterns:
    - "renderHook(() => usePriceStream(), { wrapper: PriceStreamProvider })"
    - "installMockEventSource() in beforeEach / vi.unstubAllGlobals() in afterEach"
    - "one emit per act() block"
    - "Object.preventExtensions on a handed-out array to reproduce Recharts' freeze"
key-files:
  created:
    - frontend/src/context/PriceStreamContext.test.tsx
  modified: []
decisions:
  - "Proved the regression test non-vacuous by temporarily reverting the provider to the historical in-place .push() implementation, confirming the exact TypeError, then restoring — rather than asserting only structural presence of Object.preventExtensions"
  - "Ran npm ci in the worktree from the committed lockfile because the worktree had no frontend/node_modules; no new package was added"
metrics:
  duration: ~14m
  completed: 2026-07-30
requirements: [TEST-10]
---

# Phase 3 Plan 04: PriceStreamContext Test Coverage Summary

Sixteen Vitest tests pin `PriceStreamContext`'s SSE connection lifecycle, malformed-frame tolerance, and client-accumulated history — including a `Object.preventExtensions`-based regression that fails against the historical in-place `.push()` implementation.

## What Was Built

`frontend/src/context/PriceStreamContext.test.tsx` (259 lines, 16 tests, ~73ms), structured as one outer `describe("PriceStreamContext")` with a nested `describe("history volume regressions")` so both blocks share the mandatory `beforeEach(() => installMockEventSource())` / `afterEach(() => vi.unstubAllGlobals())` pair.

**Task 1 — connection, payload, history, guard, cleanup (13 tests, commit `d2c1170`)**

- All four connection-status transitions from RESEARCH.md Pattern 4: no events -> `disconnected`; `emitOpen()` -> `connected`; a bare `emit()` with no prior open -> `connected`; `emitError(CONNECTING)` -> `reconnecting`; `emitError(CLOSED)` -> `disconnected`. Plus a transition test (connected -> CLOSED -> disconnected), not just initial states.
- Per-ticker `prices` population from a two-ticker frame.
- Malformed-frame tolerance driven through `MockEventSource.latest().onmessage?.({ data: "not json" })` directly — `emit()` JSON.stringifies its argument and therefore physically cannot produce an invalid frame. Asserts the `prices` object is the *same reference* as before (proving `setPrices` never ran), that `historyVersion` did not advance, that history length is unchanged, and that nothing threw.
- History accumulates one point per accepted frame in emission order; `getHistory` returns `[]` for a never-seen ticker; `historyVersion` increments 0 -> 1 -> 2.
- `usePriceStream` outside its provider throws `/must be used within a PriceStreamProvider/`, with `console.error` suppressed inside a `try/finally` so the deliberate render failure does not pollute suite output.
- `unmount()` leaves `MockEventSource.latest().readyState === CLOSED`.

**Task 2 — tick-volume regressions (3 tests, commit `bc38570`)**

- **The >264-tick array-mutation regression (ROADMAP Phase 3 success criterion 2).** 264 ticks, capture the handed-out array, `Object.preventExtensions(handedOut)` — reproducing exactly what Recharts does to a live `data` array — then 36 more ticks inside `.not.toThrow()`. Asserts the handed-out reference is still length 264 (never mutated), that `getHistory` now returns length 300, and that it is `not.toBe(handedOut)` (a fresh array each tick).
- **480-point cap.** 500 ticks at `price = 100 + i` -> length 480, index 0 price 120, index 479 price 599, pinning both the cap value and the drop-oldest direction.
- **Cap boundary.** Exactly 480 ticks keeps the first point at index 0; the 481st drops it (index 0 becomes the second emitted price). This distinguishes `>= MAX_HISTORY_POINTS` from `> MAX_HISTORY_POINTS`.

## Non-Vacuity Evidence

The regression test was validated against the bug it pins, not just written to look right. The provider's history append was temporarily reverted to the historical implementation:

```tsx
prevPoints.push(point);
if (prevPoints.length > MAX_HISTORY_POINTS) prevPoints.shift();
history[ticker] = prevPoints;
```

The suite then failed with `TypeError: Cannot add property 264, object is not extensible` — the exact failure mode described in the `PriceStreamContext.tsx` rationale comment (lines 70-78). The 15 other tests still passed, confirming the failure is specific to the regression test. `git checkout -- frontend/src/context/PriceStreamContext.tsx` restored the file; `git status --porcelain` on it is empty and it is not part of either commit.

## Verification

| Check | Result |
|-------|--------|
| `npx vitest run src/context/PriceStreamContext.test.tsx` | 1 file, **16 tests, 0 failures**, 1.38s total |
| `npx tsc --noEmit` | exit 0 |
| `npx vitest run` (full frontend suite) | 6 files, **33 tests, 0 failures**, 2.60s |
| `grep -c "Object.preventExtensions"` | 2 (1 in the assertion, 1 in the rationale comment) |
| `grep -c "toMatchSnapshot"` | 0 |
| `git status --porcelain frontend/src/context/PriceStreamContext.tsx` | empty (no production edits) |

Frontend unit suite grew from 5 files / 17 tests to 6 files / 33 tests. Runtime is well under the 15s acceptance bound.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `frontend/node_modules` absent in the parallel-execution worktree**

- **Found during:** Task 1 verification
- **Issue:** The first `npx vitest run` failed at config load — `Cannot find module '@vitejs/plugin-react'`. Git worktrees do not carry gitignored directories, so the worktree had no `frontend/node_modules` and neither the test command nor `tsc --noEmit` could run.
- **Fix:** `npm ci --no-audit --no-fund` in `frontend/` (17s, 293 packages). This installs strictly from the committed `package-lock.json` — no new package was added and no package name was substituted, so the Rule 3 package-install exclusion (which targets slopsquatting risk on *new* named installs) does not apply.
- **Files modified:** none tracked (`node_modules/` is gitignored; `git status --short` stayed clean apart from the intended test file)
- **Commit:** n/a (no tracked change)

### Design Choices Within Plan Latitude

- The nested `describe("history volume regressions")` was placed *inside* the outer describe rather than as a sibling, so it inherits the `installMockEventSource` / `vi.unstubAllGlobals` lifecycle and the module-scope `makeUpdate` / `renderStream` helpers, per the plan's "reuse its helpers and its beforeEach/afterEach pair".
- The malformed-frame test asserts `toBe(pricesBefore)` (reference identity) in addition to the value check the plan asked for. Reference identity is the stronger claim: it proves `setPrices` was never called at all, not merely that it was called with an equal value.
- The provider-guard test wraps the assertion in `try/finally` around the `console.error` spy so the spy is restored even if the assertion fails, keeping later tests in the file clean.

## Threat Model Coverage

All `mitigate` dispositions in the plan's threat register are now backed by an assertion:

| Threat ID | Covered by |
|-----------|-----------|
| T-03-09 (DoS — unbounded history buffer) | The 480-cap and boundary tests; removing the window becomes a test failure |
| T-03-10 (Tampering — hostile SSE frame) | The direct-`onmessage` malformed-frame test asserting untouched state |
| T-03-11 (DoS — leaked EventSource) | The unmount test asserting `readyState === CLOSED` |
| T-03-SC (Supply chain) | Zero packages added; `npm ci` installs only the committed lockfile |
| T-03-04 (Info disclosure) | Synthetic AAPL/GOOGL fixtures only; no `.env`, no secrets |
| T-03-05 (Tampering — production source) | `git status --porcelain` on `PriceStreamContext.tsx` verified empty after both tasks |

No new security-relevant surface was introduced — this plan adds a test file only.

## Known Stubs

None. All 16 tests assert real behavior against the real provider; no placeholder or skipped tests.

## Commits

| Task | Commit | Description |
|------|--------|-------------|
| 1 | `d2c1170` | connection status, payload handling, history accumulation, provider guard, unmount cleanup (13 tests) |
| 2 | `bc38570` | >264-tick array-mutation regression + 480-point sliding-window cap (3 tests) |

## Self-Check: PASSED

- `frontend/src/context/PriceStreamContext.test.tsx` — FOUND
- Commit `d2c1170` — FOUND
- Commit `bc38570` — FOUND
