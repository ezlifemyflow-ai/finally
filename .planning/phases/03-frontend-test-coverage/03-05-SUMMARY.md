---
phase: 03-frontend-test-coverage
plan: 05
subsystem: testing
tags: [vitest, react-testing-library, recharts, svg, jsdom, typescript]

# Dependency graph
requires:
  - phase: 03-frontend-test-coverage
    plan: 01
    provides: "frontend/src/test/rechartsStubs.tsx + tooltipProbe; TreemapCell/HeatmapTooltip named exports"
provides:
  - "frontend/src/components/watchlist/Sparkline.test.tsx — TEST-09"
  - "frontend/src/components/portfolio/PnlChart.test.tsx — TEST-05"
  - "frontend/src/components/portfolio/PortfolioHeatmap.test.tsx — TEST-06 (incl. direct TreemapCell + HeatmapTooltip units)"
affects: [03-06 verification, 03-07 leak audit, 04-docker-verification]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "File-scoped vi.mock('recharts') via async dynamic import — never global, so real-recharts suites keep their coverage"
    - "tooltipProbe.props written before render and reset in beforeEach, to drive an un-exported tooltip renderer with zero production refactor"
    - "Direct SVG-subcomponent unit tests wrapped in an <svg> root to keep React in the SVG namespace"
    - "Threshold logic asserted on BOTH sides of each boundary (n and n-1), not just the passing side"

key-files:
  created:
    - frontend/src/components/watchlist/Sparkline.test.tsx
    - frontend/src/components/portfolio/PnlChart.test.tsx
    - frontend/src/components/portfolio/PortfolioHeatmap.test.tsx
  modified: []

key-decisions:
  - "Did not need CellDatum exported — its index signature makes a plain object literal structurally assignable, so plan 03-01's smaller diff held"
  - "Replaced an obscure getByText(/\\(/) query for the tooltip's P&L row with a positional last-div lookup, for readability"
  - "Restored node_modules with `npm ci` (lockfile-only) rather than a directory junction, avoiding any risk to the main checkout's node_modules"

requirements-completed: [TEST-05, TEST-06, TEST-09]

# Metrics
duration: 12min
completed: 2026-07-30
---

# Phase 3 Plan 05: Chart Component Test Coverage Summary

**43 new tests across the three prop-driven recharts components — trend/stroke selection, both empty-state thresholds, the `Math.max(market_value, 0.01)` clamp, all six `pnlToFill` values, and both `TreemapCell` visibility thresholds asserted at their exact boundaries — with recharts stubbed file-scoped and zero production edits.**

## Performance

- **Duration:** ~12 min
- **Tasks:** 3
- **Files created:** 3 (all test files; no production or config file touched)
- **Tests added:** 43 (7 + 8 + 28); full frontend suite went from 82 to 125

## Accomplishments

- **`Sparkline.test.tsx` (TEST-09, 7 tests, 68 lines).** Pins the placeholder threshold at `< 2` (both the empty and single-point cases), asserts all three literal `STROKE` values — `#3fb950` up, `#f85149` down, `#5b6377` flat — and deep-equals the history array that reached `LineChart`. The flat color is asserted as a literal precisely because it differs from `MainChart`'s flat color (`#209dd7`), which a shared constant would have hidden.
- **`PnlChart.test.tsx` (TEST-05, 8 tests, 85 lines).** Covers both empty-state thresholds, snapshot passthrough, the `ReferenceLine y={10000}` break-even marker, the `Area` wiring (`total_value` / `#209dd7` / `url(#pnl-gradient)`), both axes, and both branches of the un-exported `PnlTooltip` — driven through `tooltipProbe` rather than by exporting it (D-04: no production refactor).
- **`PortfolioHeatmap.test.tsx` (TEST-06, 28 tests, 246 lines).** Three sibling describe blocks. The component block covers the empty state, cell mapping in input order with a negative P&L preserved, the size clamp, and the legend. `TreemapCell` gets all six verified `pnlToFill` outputs plus both visibility thresholds asserted on *both* sides of each boundary (45x29 shows / 44x29 and 45x28 hide; 61x41 shows / 60x41 and 61x40 hide), the P&L text color ternary, and the 2px separator stroke. `HeatmapTooltip` gets its three null paths plus the `>= 0` boundary where a zero P&L is deliberately an uptick.
- **Proved the stub did not leak.** `WatchlistRow.test.tsx` still renders a real `Sparkline` against real recharts and still passes (2/2) — the mitigation for T-03-02, re-verified after task 1 rather than assumed.

## Task Commits

1. **Task 1: Sparkline test coverage (TEST-09)** - `715f648` (test)
2. **Task 2: PnlChart test coverage (TEST-05)** - `344f6bf` (test)
3. **Task 3: PortfolioHeatmap / TreemapCell / HeatmapTooltip coverage (TEST-06)** - `49cd464` (test)

## Files Created/Modified

- `frontend/src/components/watchlist/Sparkline.test.tsx` (created, 68 lines) — module-scope `points(...prices)` helper builds `HistoryPoint[]` with ascending `t`.
- `frontend/src/components/portfolio/PnlChart.test.tsx` (created, 85 lines) — imports `formatPrice`/`formatTime` from `@/lib/format` rather than hardcoding a formatted clock string, so the tooltip assertion is timezone-independent.
- `frontend/src/components/portfolio/PortfolioHeatmap.test.tsx` (created, 246 lines) — a `renderCell()` helper is the single path for every direct `TreemapCell` render, so the `<svg>` root can never be forgotten in a future addition.

## Decisions Made

- **`CellDatum` did not need exporting.** The plan flagged this as a possible follow-on ask to plan 03-01. It turned out unnecessary: `CellDatum`'s `[key: string]: unknown` index signature makes a plain `{ name, size, pnlPercent, pnlAbsolute }` object literal structurally assignable to `{ payload: CellDatum }[]`. `tsc --noEmit` exits 0 without it, so 03-01's minimal 2-line diff stands unchanged.
- **Boundary assertions are structured to be non-vacuous.** For the P&L-text threshold cases (60x41, 61x40) the ticker *label* is still rendered — only the percent text is absent. A blanket "nothing renders" assertion would have passed for the wrong reason; asserting specifically on `formatPercent(...)` means these tests fail if the two thresholds are ever accidentally merged into one.
- **`renderCell()` returns the container, not `screen`.** Several `TreemapCell` describes render more than once per file, and `screen` queries span the whole document body across all containers mounted in a test. Container-scoped queries keep each assertion unambiguous.
- **Used `npm ci` rather than a directory junction to restore `node_modules`.** Lockfile-only, so no package name or version is ever newly resolved (T-03-SC holds — `package.json` and `package-lock.json` are byte-identical). This also sidesteps the junction hazard 03-01 flagged, where `git worktree remove --force` can recurse through a junction into the main checkout's real `node_modules`.

## Deviations from Plan

None — plan executed exactly as written. One readability refinement inside task 3 (swapping a `getByText(/\(/, { selector: "div" })` query for a positional last-div lookup) was made before that task's commit; it changes no assertion semantics and both forms passed.

## Issues Encountered

- **`frontend/node_modules` absent in the fresh worktree** (the known issue flagged in the prompt; gitignored, so not carried over). Resolved with `cd frontend && npm ci --no-audit --no-fund`, exit 0. No junction was created, so no cleanup step is required and the main checkout's `node_modules` was never touched.

## Verification Results

| Check | Result |
|-------|--------|
| `npx vitest run src/components/watchlist/Sparkline.test.tsx` | 1 file / 7 tests / 0 failures (>= 7 required) |
| `npx vitest run src/components/portfolio/PnlChart.test.tsx` | 1 file / 8 tests / 0 failures (>= 8 required) |
| `npx vitest run src/components/portfolio/PortfolioHeatmap.test.tsx` | 1 file / 28 tests / 0 failures (>= 15 required) |
| `npx tsc --noEmit` | exit 0 (re-run after each task) |
| `npm test` (full suite) | 15 files / 125 tests / 0 failures |
| `WatchlistRow.test.tsx` (real recharts) | 2/2 passing — mock did not leak |
| Config drift (`setup.ts`, `vitest.config.ts`, `package.json`, `package-lock.json`) | none |
| Production source drift (`Sparkline.tsx`, `PnlChart.tsx`, `PortfolioHeatmap.tsx`) | none — `git diff --numstat` empty for all three |
| Files touched across the whole plan | exactly the 3 in `files_modified` |
| File deletions in any commit | none |
| Artifact min_lines (45 / 55 / 110) | 68 / 85 / 246 — all satisfied |
| `<svg>` root present in heatmap suite | yes; every `TreemapCell` render routes through `renderCell()` |

## Threat Model Compliance

| Threat ID | Disposition | Outcome |
|-----------|-------------|---------|
| T-03-02 | mitigate | Every `vi.mock("recharts")` is file-scoped; `src/test/setup.ts` untouched. `WatchlistRow.test.tsx` re-run after task 1 and still renders real recharts (2/2). |
| T-03-01 | mitigate | `@/test/rechartsStubs` imported only from the three new `*.test.tsx` files; no production file imports from `@/test/`. Plan 07's leak grep will confirm repo-wide. |
| T-03-SC | mitigate | Zero packages added. `npm ci` is lockfile-only — no new package name is resolved. `package.json` / `package-lock.json` byte-identical. |
| T-03-04 | mitigate | Fixtures reuse `PositionsTable.test.tsx`'s synthetic AAPL/TSLA positions. No secrets, no real data. |
| T-03-05 | mitigate | Zero production edits; all three subject components show an empty `git diff --numstat`. |
| T-03-12 | mitigate | `frontend/src/test/setup.ts` unmodified (`git status --porcelain` empty). |

## Known Stubs

None — every test asserts against real computed values (`formatPrice`, `formatTime`, `formatPercent`, `formatSignedCurrency`, `pnlToFill` literals). No placeholder, TODO, or skipped test was introduced.

## User Setup Required

None.

## Next Phase Readiness

- TEST-05, TEST-06 and TEST-09 now have co-located suites at the `PositionsTable.test.tsx` rigor bar (D-03). Combined with plan 03-01's prerequisites, the recharts-stub pattern is now proven across three of the four chart suites.
- Plan 03-07's audit can expect `@/test/rechartsStubs` imports in exactly these three files plus whatever `MainChart.test.tsx` (sibling wave-2 plan) adds.
- Note for the orchestrator: this worktree's `npm test` reports 125 tests, which counts wave-1 files plus this plan only. The post-merge total will be higher once the sibling wave-2 worktrees land.

## Self-Check: PASSED

- `frontend/src/components/watchlist/Sparkline.test.tsx` — FOUND
- `frontend/src/components/portfolio/PnlChart.test.tsx` — FOUND
- `frontend/src/components/portfolio/PortfolioHeatmap.test.tsx` — FOUND
- Commit `715f648` — FOUND
- Commit `344f6bf` — FOUND
- Commit `49cd464` — FOUND
- No shared orchestrator artifacts (STATE.md, ROADMAP.md, REQUIREMENTS.md) modified.

---
*Phase: 03-frontend-test-coverage*
*Completed: 2026-07-30*
