# Phase 3: Frontend Test Coverage - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-30
**Phase:** 3-Frontend Test Coverage
**Areas discussed:** Chart/treemap testing strategy, Coverage rigor bar, No production refactors for testability

---

## Chart/treemap testing strategy

| Option | Description | Selected |
|--------|-------------|----------|
| Mock recharts entirely | `vi.mock("recharts")` with lightweight stand-ins; assert data/props passed, not pixel output. Matches existing pattern of mocking external deps (`@/lib/api`). | ✓ |
| Partial mock (ResponsiveContainer only) | Keep real recharts internals, stub only `ResponsiveContainer`'s width/height. More "real" but brittle/slow in jsdom. | |
| You decide | Let researcher/planner pick per-component. | |

**User's choice:** Mock recharts entirely.
**Notes:** None.

| Option | Description | Selected |
|--------|-------------|----------|
| Export and test directly | Export `TreemapCell`/`HeatmapTooltip` so color-mapping and label-threshold logic gets real assertions. | ✓ |
| Skip internal render logic | Only assert data passed to the mocked `Treemap` — treat cell coloring/thresholds as recharts' concern. | |

**User's choice:** Export and test directly.
**Notes:** With recharts mocked, these two functions are `PortfolioHeatmap`'s actual logic under test.

---

## Coverage rigor bar

| Option | Description | Selected |
|--------|-------------|----------|
| Match existing rigor everywhere | Every one of the 13 files gets `WatchlistRow.test.tsx`-level depth: multiple scenarios, edge cases, exact assertions. | ✓ |
| Scale rigor to component complexity | Logic-heavy files get full coverage; simple presentational components get a lighter but still real bar. | |

**User's choice:** Match existing rigor everywhere.
**Notes:** Applies uniformly even to presentational components (`ConnectionDot`, `Header`, `TickerTape`, `ChatMessageBubble`).

---

## No production refactors for testability

| Option | Description | Selected |
|--------|-------------|----------|
| Yes — test as-is, zero production changes | Reuse `installMockEventSource()`+`PriceStreamProvider` pattern for `MainChart`/`Header`/`TickerTape`. This phase is "add tests," not "refactor for testability." | ✓ |
| Refactor to prop-injection first | Convert the 3 components to accept prices as props (matching `WatchlistPanel`'s pattern), then test with plain objects. | |

**User's choice:** Yes — test as-is, zero production changes.
**Notes:** Prop-injection refactor is a legitimate future improvement but out of scope for a test-coverage-only phase; noted in CONTEXT.md's Deferred Ideas as considered-and-declined, not lost.

---

## Claude's Discretion

- Exact `vi.mock("recharts", ...)` stand-in shape per component.
- Fake timers vs. short `pollIntervalMs` override + `waitFor` for hook tests (`usePortfolio`, `usePortfolioHistory`, `useWatchlist`).
- Test file internal organization (single vs. multiple `describe` blocks per file).

## Deferred Ideas

- Refactoring `MainChart`/`Header`/`TickerTape` to prop-injection (codebase's stated preferred pattern for new hook-driven components) — declined for this phase, candidate for a future phase if/when those components need other changes anyway.
