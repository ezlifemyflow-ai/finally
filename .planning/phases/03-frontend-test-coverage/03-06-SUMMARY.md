---
phase: 03-frontend-test-coverage
plan: 06
subsystem: testing
tags: [vitest, react-testing-library, sse, recharts, jsdom, typescript]

# Dependency graph
requires:
  - phase: 03-frontend-test-coverage
    plan: 01
    provides: "frontend/src/test/rechartsStubs.tsx + tooltipProbe (consumed by MainChart.test.tsx)"
  - phase: 02-data-integrity-hardening
    provides: "green baseline suite this plan extends without breaking"
provides:
  - "frontend/src/components/TickerTape.test.tsx — TEST-07 coverage (7 tests)"
  - "frontend/src/components/Header.test.tsx — TEST-04 coverage (10 tests)"
  - "frontend/src/components/chart/MainChart.test.tsx — TEST-01 coverage (9 tests)"
affects: [03-07 verification plan, 04-docker-verification]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Archetype A (context-driven component): render inside <PriceStreamProvider> + installMockEventSource(), one emit per act()"
    - "File-scoped vi.mock('recharts') via async dynamic import of the shared stub module"
    - "tooltipProbe.props written before render to drive an un-exported tooltip renderer with zero production refactor"

key-files:
  created:
    - frontend/src/components/TickerTape.test.tsx
    - frontend/src/components/Header.test.tsx
    - frontend/src/components/chart/MainChart.test.tsx
  modified: []

key-decisions:
  - "Waiting-state assertion in TickerTape.test.tsx uses getAllByText(...).toHaveLength(1) rather than getByText, keeping the file's single getByText occurrence inside the deliberate throws-on-ambiguity assertion"
  - "MainChart trend-color tests emit every tick with direction 'flat', so a green/red stroke can only come from first-vs-last history — the SSE direction field is pinned separately by the percent-badge test"
  - "frontend/node_modules restored with `npm ci` (lockfile-only) rather than a directory junction, so no cross-worktree filesystem link could survive worktree removal"

patterns-established:
  - "Marquee duplication asserted in both directions: getAllByText(...).toHaveLength(2) AND expect(() => getByText(...)).toThrow(/multiple elements/i)"
  - "Money-sign assertions copy the U+2212 glyph from @/lib/format rather than retyping an ASCII hyphen"

requirements-completed: [TEST-01, TEST-04, TEST-07]

# Metrics
duration: 15min
completed: 2026-07-30
---

# Phase 3 Plan 06: Price-Stream Component Test Coverage Summary

**Three co-located test suites (26 tests) covering the only components that read `usePriceStream()` directly, each driven through a real `<PriceStreamProvider>` with `MockEventSource` and zero production source changes.**

## Performance

- **Duration:** ~15 min (including a `npm ci` dependency restore in the fresh worktree)
- **Tasks:** 3
- **Files created:** 3 (477 lines total)
- **Files modified:** 0

## Accomplishments

- **`TickerTape.test.tsx` (TEST-07, 7 tests, 155 lines)** — pins the deliberate x2 marquee duplication contract from both sides (`getAllByText("AAPL")` has length exactly 2 **and** `getByText("AAPL")` throws `/multiple elements/i`), so a future change that renders the list once breaks the seamless `-50%` CSS loop loudly rather than silently. Also covers the pre-stream waiting state, alphabetical sort under non-alphabetical arrival order (scoped to the first half of `.marquee-track`), USD price formatting, and all three direction arrow/color pairs against `text-signal-up` / `text-signal-down` / `text-ink-dim`.
- **`Header.test.tsx` (TEST-04, 10 tests, 158 lines)** — pins the `?? STARTING_CASH` fallback on *both* the cash and portfolio-value cells (the null-portfolio case renders `$10,000.00` twice), all three session-delta signs including the U+2212 MINUS SIGN on a loss, and that break-even is signed `+` (pinning the `>= 0` comparison). Drives all four reachable connection-dot states off the live stream: initial `Offline`, `emitOpen()` to `Live`, `emitError(CONNECTING)` to `Reconnecting`, `emitError(CLOSED)` back to `Offline`. Finally asserts the embedded `TickerTape` shares the same stream.
- **`MainChart.test.tsx` (TEST-01, 9 tests, 164 lines)** — file-scoped `vi.mock("recharts", …)` against plan 03-01's shared stubs. Covers the null-ticker prompt, the `history.length < 2` accumulating branch at both 0 and 1 ticks (pinning `< 2` rather than `< 1`), all three trend literals (`#3fb950` / `#f85149` / `#209dd7`), the tick counter at 0/1/2, the SSE-direction percent badge, and both branches of the un-exported `ChartTooltip` via `tooltipProbe`.
- **Suite grew from 82 to 108 passing tests** with `tsc --noEmit` still exiting 0.

## Task Commits

1. **Task 1: TickerTape test coverage (TEST-07)** — `695bc82` (test)
2. **Task 2: Header test coverage (TEST-04)** — `82214b1` (test)
3. **Task 3: MainChart test coverage (TEST-01)** — `1ba338d` (test)

## Files Created/Modified

- `frontend/src/components/TickerTape.test.tsx` (created, 155 lines) — Archetype-A suite. The only `screen.getByText(` occurrence in the file is inside `expect(() => …).toThrow(/multiple elements/i)`; everything else uses `getAllByText` or a `.marquee-track`-scoped `document.querySelector`.
- `frontend/src/components/Header.test.tsx` (created, 158 lines) — Archetype-A suite with the connection-state matrix. Delta assertions disambiguate the sibling span from its container via `{ selector: "span" }` plus an exact `textContent` check.
- `frontend/src/components/chart/MainChart.test.tsx` (created, 164 lines) — Archetype-A suite plus the recharts stub mock and `tooltipProbe`.

No production source file, config file, `package.json`, `package-lock.json`, `vitest.config.ts` or `src/test/setup.ts` was touched — `git diff --stat` against the plan's base commit lists exactly the three new test files.

## Decisions Made

- **Traded `getByText` for `getAllByText(...).toHaveLength(1)` on TickerTape's waiting state.** The plan's acceptance criteria set a file-wide rule that `screen.getByText` appears only inside the deliberate throws-on-ambiguity assertion. The waiting-state branch is genuinely single-instance, so asserting a length of 1 both honors the rule and adds a real claim: the empty branch is not the duplicated marquee branch.
- **Emitted every tick in the MainChart trend tests with `direction: "flat"`.** This makes the green/red/blue stroke assertions non-vacuous — a green stroke can only have come from first-vs-last history comparison, never from the SSE `direction` field. The badge test then covers `direction` independently. The 190 to 200 to 190 case additionally pins that an intermediate move does not change a flat verdict.
- **Restored `frontend/node_modules` with `npm ci` instead of a directory junction.** Plan 03-01 used a junction successfully, but a junction that outlives the agent can cause `git worktree remove --force` to recurse into the main checkout's real `node_modules`. `npm ci` is lockfile-only — it resolves no new package name, so it carries no slopsquat surface and satisfies the phase's zero-new-dependency constraint — and everything it writes is confined to (and disposed of with) this worktree.

## Deviations from Plan

None — plan executed exactly as written. All three files landed at the specified paths with no production refactor, no dependency added, and no config change.

## Issues Encountered

- **`frontend/node_modules` absent in the fresh worktree** (the known issue flagged in the executor prompt; gitignored, so not carried over). Resolved with `cd frontend && npm ci --no-audit --no-fund`, exit 0. `frontend/package.json` and `frontend/package-lock.json` remain byte-identical (`git status --porcelain` on both produces no output).

## Verification Results

| Check | Result |
|-------|--------|
| `npx vitest run src/components/TickerTape.test.tsx` | 1 file / 7 tests / 0 failures (>= 7 required) |
| `npx vitest run src/components/Header.test.tsx` | 1 file / 10 tests / 0 failures (>= 10 required) |
| `npx vitest run src/components/chart/MainChart.test.tsx` | 1 file / 9 tests / 0 failures (>= 9 required) |
| `npx tsc --noEmit` | exit 0 |
| `npm test` (whole suite) | 15 files / 108 tests / 0 failures |
| `git status --porcelain` on TickerTape.tsx / Header.tsx / MainChart.tsx | no output |
| `git status --porcelain` on setup.ts / vitest.config.ts / package.json / package-lock.json | no output |
| `grep -c "screen.getByText(" TickerTape.test.tsx` | 1, and it is the `toThrow(/multiple elements/i)` line |
| Ordering assertion scoped via `.marquee-track` | present (`firstPassTickers` helper) |
| All three direction classes asserted in TickerTape.test.tsx | `text-signal-up`, `text-signal-down`, `text-ink-dim` |
| U+2212 negative-delta assertion in Header.test.tsx | present, not an ASCII hyphen |
| All three connection accessible names asserted | Offline, Live, Reconnecting |
| `emitError(MockEventSource.CLOSED)` / `emitError(MockEventSource.CONNECTING)` | both present |
| All three trend literals in MainChart.test.tsx | `#3fb950`, `#f85149`, `#209dd7` |
| Tick-counter strings `0 ticks` / `1 ticks` / `2 ticks` | all three asserted |
| `tooltipProbe.props = {}` in `beforeEach` + an `active: true` test set before render | both present |
| `installMockEventSource()` + `<PriceStreamProvider>` in all three files | 3/3 (no prop-injection refactor) |
| Artifact minimum line counts (70 / 80 / 90) | 155 / 158 / 164 |
| `git diff --stat` vs base commit | exactly the 3 new test files, 477 insertions, 0 deletions |
| Commits containing file deletions | none |

## Threat Model Compliance

| Threat ID | Disposition | Outcome |
|-----------|-------------|---------|
| T-03-02 | mitigate | `vi.mock("recharts", …)` is file-scoped to `MainChart.test.tsx`. `src/test/setup.ts` is unchanged (no diff), and `WatchlistRow.test.tsx` still renders a real `Sparkline` against real recharts — both of its tests still pass in the full run. |
| T-03-01 | mitigate | `@/test/rechartsStubs` is imported by `MainChart.test.tsx` only. A grep for `@/test/` across `frontend/src` excluding test files returns a single hit: the stub module's own docstring example, inside `src/test/` itself. No production file imports from `@/test/`. |
| T-03-13 | mitigate | The exact U+2212 glyph is pinned on the losing-delta assertion plus an exact `textContent` equality check, so a sign-formatting regression on a financial figure fails the suite rather than shipping. |
| T-03-11 | mitigate | Four connection-state assertions guarantee a dropped or retrying SSE connection stays visible; the UI cannot silently present stale prices as live. |
| T-03-SC | mitigate | Zero packages added. `npm ci` installs strictly from the committed lockfile and resolves no new package name; `package.json` and `package-lock.json` are unchanged. |
| T-03-05 | mitigate | Zero production edits — `git diff --stat` against the base commit lists only the three new test files. |
| T-03-04 | mitigate | Synthetic AAPL/GOOGL/TSLA fixtures only. No `.env` access, no secrets, no network. |

## Known Stubs

None. All three files are complete test suites with no placeholder assertions, no `.skip`/`.todo`, and no snapshots.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- TEST-01, TEST-04 and TEST-07 now have co-located suites at the `WatchlistRow.test.tsx` rigor bar (D-03). TEST-01's prerequisite from plan 03-01 is now genuinely consumed, not just available.
- Plan 07's verification sweep can rely on: no production tree import of `@/test/`, no global recharts mock, and a 108-test green baseline.
- Note for whoever runs the phase-level verification: `frontend/node_modules` must be restored (`npm ci`) in any fresh worktree before `npm test` or `tsc` will run.

## Self-Check: PASSED

- `frontend/src/components/TickerTape.test.tsx` — FOUND
- `frontend/src/components/Header.test.tsx` — FOUND
- `frontend/src/components/chart/MainChart.test.tsx` — FOUND
- `.planning/phases/03-frontend-test-coverage/03-06-SUMMARY.md` — FOUND
- Commit `695bc82` — FOUND
- Commit `82214b1` — FOUND
- Commit `1ba338d` — FOUND
- No shared orchestrator artifacts (STATE.md, ROADMAP.md) modified.

---
*Phase: 03-frontend-test-coverage*
*Completed: 2026-07-30*
