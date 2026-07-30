---
phase: 03-frontend-test-coverage
plan: 01
subsystem: testing
tags: [vitest, react-testing-library, recharts, react-19, typescript, jsdom]

# Dependency graph
requires:
  - phase: 02-data-integrity-hardening
    provides: green baseline suite (frontend 17/17, tsc exit 0) this plan preserves
provides:
  - "frontend/src/test/rechartsStubs.tsx — 10 shared recharts stand-ins + tooltipProbe handle"
  - "TreemapCell and HeatmapTooltip as named exports of PortfolioHeatmap.tsx"
affects: [03-frontend-test-coverage wave 2, MainChart, PnlChart, Sparkline, PortfolioHeatmap, 04-docker-verification]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Shared dependency stand-in module in src/test/, consumed via async dynamic import inside a vi.mock factory"
    - "Module-level mutable test handle (tooltipProbe) to drive un-exported render paths without a production refactor"

key-files:
  created:
    - frontend/src/test/rechartsStubs.tsx
  modified:
    - frontend/src/components/portfolio/PortfolioHeatmap.tsx

key-decisions:
  - "One shared recharts stub module instead of four inline vi.mock factories — keeps the tsc-safe tooltip typing in exactly one place"
  - "Chart stubs render <svg> roots, leaf stubs render <g>, so real components' SVG children resolve in the SVG namespace and do not spam console.error"
  - "ReactElement<Record<string, unknown>> generic on the Tooltip stub — verified non-vacuous by removing it and observing TS2698"

patterns-established:
  - "vi.mock(\"recharts\", async () => (await import(\"@/test/rechartsStubs\")).rechartsStubs) — the factory closes over nothing, so Vitest hoisting is safe"
  - "tooltipProbe.props is written before render and reset in beforeEach, mirroring MockEventSource.reset()"

requirements-completed: [TEST-01, TEST-05, TEST-06, TEST-09]

# Metrics
duration: 10min
completed: 2026-07-30
---

# Phase 3 Plan 01: Chart Test Prerequisites Summary

**Shared recharts stub module (10 stand-ins + a mutable tooltipProbe) plus a two-keyword export edit to PortfolioHeatmap, unblocking the four chart test suites in wave 2 without touching a single dependency or config file.**

## Performance

- **Duration:** ~10 min
- **Tasks:** 2
- **Files modified:** 2 (1 created, 1 modified)

## Accomplishments

- Created `frontend/src/test/rechartsStubs.tsx` covering the exact 10-export union the four chart components import from recharts (`ResponsiveContainer`, `AreaChart`, `LineChart`, `Treemap`, `Area`, `Line`, `XAxis`, `YAxis`, `ReferenceLine`, `Tooltip`), surfacing chart data as `data-len` / `data-json` / `data-stroke` attributes so tests can assert on what reached recharts rather than on jsdom's 0x0 layout (D-01).
- Exposed `tooltipProbe`, a module-level mutable handle whose props are merged into whatever element a chart passed as `content` — this is what lets wave 2 exercise the un-exported `ChartTooltip` / `PnlTooltip` / `HeatmapTooltip` renderers with zero production refactor (D-04).
- Made `TreemapCell` and `HeatmapTooltip` named exports of `PortfolioHeatmap.tsx` (D-02), a diff of exactly 2 insertions / 2 deletions with no behavioral change.
- Preserved the baseline exactly: `npx tsc --noEmit` exits 0 and `npm test` still reports 5 files / 17 tests / 0 failures after both tasks.

## Task Commits

1. **Task 1: Create the shared recharts stub module** - `2ba9584` (test)
2. **Task 2: Export TreemapCell and HeatmapTooltip from PortfolioHeatmap** - `5ec8bab` (refactor)

## Files Created/Modified

- `frontend/src/test/rechartsStubs.tsx` (created, 81 lines) - Shared recharts stand-ins plus the `tooltipProbe` handle. No `.test.` infix, so Vitest's include glob will not try to run it as a suite; it *is* type-checked by `next build`, which is intentional.
- `frontend/src/components/portfolio/PortfolioHeatmap.tsx` (modified) - `export` keyword added to `TreemapCell` (line 26) and `HeatmapTooltip` (line 63). Signatures, defaults, JSX, thresholds (`width > 44 && height > 28`, `width > 60 && height > 40`), colors and the `Math.max(p.market_value, 0.01)` clamp are byte-identical.

## Decisions Made

- **Used the RESEARCH.md "Pattern 1" body as written rather than re-deriving it.** It had been executed live in this repo during research; re-deriving risked reintroducing the two traps it already encodes (SVG namespace, TS2698).
- **Proved the TS2698 gate is non-vacuous rather than assuming it.** Temporarily replaced `ReactElement<Record<string, unknown>>` with bare `ReactElement`, confirmed `tsc --noEmit` reports `error TS2698: Spread types may only be created from object types.` at line 78, then restored and re-confirmed exit 0. This matters beyond the test suite: `frontend/tsconfig.json` includes `**/*.tsx` and `next.config.js` does not set `typescript.ignoreBuildErrors`, so a type error in a test file would break Stage 1 of the Dockerfile and surface in Phase 4 as a confusing, seemingly unrelated `docker build` failure.
- **Did not export `CellDatum` or `TreemapContentProps`.** The plan permitted it only if wave 2 genuinely cannot type-check without them; that is not yet known, so the smaller diff was kept.

## Requirements Note

`requirements-completed` lists TEST-01, TEST-05, TEST-06 and TEST-09 because they are this plan's declared `requirements` frontmatter, but this plan delivers only their **prerequisites**. The test files that actually satisfy those four requirements (`MainChart.test.tsx`, `PnlChart.test.tsx`, `PortfolioHeatmap.test.tsx`, `Sparkline.test.tsx`) land in wave 2. The orchestrator should not treat them as satisfied until wave 2 completes.

## Deviations from Plan

None - plan executed exactly as written. No package, config, `vitest.config.ts` or `src/test/setup.ts` change was made; `git diff --name-only` against those four paths produced no output at both tasks.

## Issues Encountered

- **`frontend/node_modules` absent in the worktree.** It is gitignored, so a fresh worktree checkout has no installed dependency tree and neither `tsc` nor `vitest` could run. Resolved by creating a Windows directory junction to the main checkout's already-installed `frontend/node_modules` rather than running an install. This deliberately avoids any package-manager install command (no new package name is ever resolved, so there is no slopsquat surface) and guarantees the exact dependency versions research verified. The junction is gitignored and was never staged; `frontend/package.json` and `package-lock.json` remain byte-identical.

## Verification Results

| Check | Result |
|-------|--------|
| `npx tsc --noEmit` | exit 0 |
| `npm test` | 5 files / 17 tests / 0 failures |
| `test -f frontend/src/test/rechartsStubs.tsx` | present |
| `grep -c "data-testid" rechartsStubs.tsx` | 10 (>= 10 required) |
| Literal `ReactElement<Record<string, unknown>>` present | yes (2 occurrences) |
| `export const tooltipProbe` / `export const rechartsStubs` | both present |
| `grep -cE "^export function (TreemapCell\|HeatmapTooltip)\("` | 2 |
| `grep -c "export default"` in PortfolioHeatmap.tsx | 0 |
| `git diff --numstat` PortfolioHeatmap.tsx | `2  2` (exactly 2 insertions, 2 deletions) |
| Invariants intact (`Math.max(p.market_value, 0.01)`, both thresholds) | 3/3 present |
| Dependency/config drift (`package.json`, `package-lock.json`, `setup.ts`, `vitest.config.ts`) | none |
| Files touched across the whole plan | exactly the 2 in `files_modified` |
| Commits containing file deletions | none |

## Threat Model Compliance

| Threat ID | Disposition | Outcome |
|-----------|-------------|---------|
| T-03-SC | mitigate | Zero packages added; both lockfile and manifest unchanged. No install command run at all. |
| T-03-01 | mitigate | `rechartsStubs.tsx` lives under `src/test/` and is imported by nothing yet; no production file imports from `@/test/`. Unreachable from `app/page.tsx`'s import graph. |
| T-03-02 | mitigate | No global recharts mock added to `src/test/setup.ts` (verified: no diff). `WatchlistRow.test.tsx` still renders a real `Sparkline` against real recharts and still passes. |
| T-03-03 | mitigate | `PortfolioHeatmap.tsx` diff asserted at exactly 2/2 with all thresholds, colors and the size clamp byte-identical. |

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Wave 2's four chart suites are unblocked: they can `vi.mock("recharts", async () => (await import("@/test/rechartsStubs")).rechartsStubs)` and import `tooltipProbe` from the same module instance.
- `PortfolioHeatmap.test.tsx` can import `TreemapCell` and `HeatmapTooltip` directly. Reminder for that suite: render them inside an `<svg>` root, or jsdom will warn about SVG children in the HTML namespace.
- Concern for wave 2 executors: `frontend/node_modules` will be missing in each fresh worktree. Link or install before running `npm test`.

## Self-Check: PASSED

- `frontend/src/test/rechartsStubs.tsx` — FOUND
- `frontend/src/components/portfolio/PortfolioHeatmap.tsx` — FOUND
- `.planning/phases/03-frontend-test-coverage/03-01-SUMMARY.md` — FOUND
- Commit `2ba9584` — FOUND
- Commit `5ec8bab` — FOUND
- Working tree clean; no shared orchestrator artifacts (STATE.md, ROADMAP.md) modified.

---
*Phase: 03-frontend-test-coverage*
*Completed: 2026-07-30*
