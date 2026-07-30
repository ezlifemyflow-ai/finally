# Phase 3: Frontend Test Coverage - Context

**Gathered:** 2026-07-30
**Status:** Ready for planning

<domain>
## Phase Boundary

This phase adds unit test coverage for the 13 currently-untested frontend components and hooks (`MainChart`, `ChatMessageBubble`, `ConnectionDot`, `Header`, `PnlChart`, `PortfolioHeatmap`, `TickerTape`, `TradeBar`, `Sparkline`, `PriceStreamContext`, `usePortfolio`, `usePortfolioHistory`, `useWatchlist`). No new features, no UI changes, no production component refactors — frontend-only, independent of Phase 1 and Phase 2. Scope is fixed by ROADMAP.md and REQUIREMENTS.md (TEST-01 through TEST-13):

1. Every one of the 13 files gets a co-located `.test.tsx`/`.test.ts` file.
2. `PriceStreamContext`'s suite must include a regression test pushing >264 price ticks and asserting no crash — pinning the specific array-mutation bug (non-extensible array after `.push()`) the current fresh-array-per-tick implementation was built to fix.
3. `npm test` (vitest run) passes with 0 failures across the full suite, old and new tests combined.

</domain>

<decisions>
## Implementation Decisions

### Chart/treemap testing strategy (MainChart, PnlChart, PortfolioHeatmap, Sparkline)
- **D-01:** All four recharts-based components mock `recharts` entirely (`vi.mock("recharts", ...)` with lightweight stand-in components) rather than rendering the real library. jsdom gives `ResponsiveContainer` a 0×0 layout with no help, and real recharts SVG output in jsdom is brittle/slow. Tests assert the right data/props reach the mocked recharts components, not pixel-level output. This matches the codebase's existing pattern of mocking external dependencies (e.g. `vi.mock("@/lib/api")` in `ChatPanel.test.tsx`) rather than fighting jsdom around a third-party library's internals.
- **D-02:** `PortfolioHeatmap`'s internal `TreemapCell` and `HeatmapTooltip` functions (real business logic: color-by-P&L via `pnlToFill`, label/PnL-text show/hide thresholds at specific width/height values) must be exported and tested directly with real assertions — not skipped as "recharts' concern." With recharts mocked, these two functions are this component's actual logic under test.

### Coverage rigor bar
- **D-03:** Match the existing suite's rigor **everywhere**, not scaled down for "simple" components. All 13 new test files get the same depth as `WatchlistRow.test.tsx`/`usePriceFlash.test.ts`: multiple scenarios, edge cases, exact assertions (`toBeInTheDocument`, `toHaveBeenCalledWith`, etc.) — not "renders without crashing" smoke tests, even for presentational components like `ConnectionDot`, `Header`, `TickerTape`, `ChatMessageBubble`.

### No production refactors for testability
- **D-04:** `MainChart`, `Header`, and `TickerTape` consume `usePriceStream()` directly (context, not props) and are tested **as-is** — wrapped in `<PriceStreamProvider>` with `installMockEventSource()`, the same pattern `WatchlistRow.test.tsx` already establishes. They are **not** refactored to accept prices as a prop (the way `WatchlistPanel` does), even though that's the codebase's stated preferred pattern for hook-driven components going forward (per `CONVENTIONS.md`/`TESTING.md`). This is a test-coverage phase, not a refactor phase — changing production component APIs is out of scope and risks behavior drift this milestone isn't meant to introduce.

### Claude's Discretion
- Exact `vi.mock("recharts", ...)` stand-in shape per component (e.g., how `LineChart`/`AreaChart`/`Treemap`/`ResponsiveContainer` are stubbed) — whichever is simplest and most consistent across the 4 chart files.
- Whether hook tests (`usePortfolio`, `usePortfolioHistory`, `useWatchlist`) use fake timers or just pass a short `pollIntervalMs`/interval override plus `waitFor` — both are viable given `usePortfolio(pollIntervalMs = 15000)`'s existing DI seam; pick whichever keeps tests fast and non-flaky.
- Test file grouping/organization within each file (single `describe` vs multiple) — follow the existing `describe`/`it` convention from `TESTING.md`.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project/requirements
- `.planning/PROJECT.md` — Active requirements, constraints, milestone Core Value
- `.planning/REQUIREMENTS.md` — TEST-01 through TEST-13 (exact requirement text), QUAL-02 (full frontend suite must pass)
- `.planning/ROADMAP.md` §"Phase 3: Frontend Test Coverage" — success criteria (13 files covered, 264-tick regression test, `npm test` 0 failures)
- `planning/PLAN.md` §10 (Frontend Design), §12 (Testing Strategy — frontend unit test scope)

### Codebase analysis
- `.planning/codebase/TESTING.md` — full testing conventions: file organization, mocking patterns (DI-over-mocking for hooks, `vi.mock` for external deps, `installMockEventSource`), fixtures/factories, coverage gaps (this phase closes the "Sparse frontend component coverage" gap it documents)
- `.planning/codebase/CONVENTIONS.md` — naming, `"use client"` directive, Tailwind token usage

### Files this phase will touch (test files only, plus two exports)
- New: `frontend/src/components/chart/MainChart.test.tsx`, `frontend/src/components/chat/ChatMessageBubble.test.tsx`, `frontend/src/components/ConnectionDot.test.tsx`, `frontend/src/components/Header.test.tsx`, `frontend/src/components/portfolio/PnlChart.test.tsx`, `frontend/src/components/portfolio/PortfolioHeatmap.test.tsx`, `frontend/src/components/TickerTape.test.tsx`, `frontend/src/components/trade/TradeBar.test.tsx`, `frontend/src/components/watchlist/Sparkline.test.tsx`, `frontend/src/context/PriceStreamContext.test.tsx`, `frontend/src/hooks/usePortfolio.test.ts`, `frontend/src/hooks/usePortfolioHistory.test.ts`, `frontend/src/hooks/useWatchlist.test.ts`
- Minimal production edit (export-only, no behavior change): `frontend/src/components/portfolio/PortfolioHeatmap.tsx` — export `TreemapCell` and `HeatmapTooltip` per D-02

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `frontend/src/test/mockEventSource.ts` (`installMockEventSource()`, `MockEventSource.latest()`, `.emit()`/`.emitError()`/`.emitOpen()`) — the established fixture for any test exercising `PriceStreamContext`/`usePriceStream`; reuse for `PriceStreamContext.test.tsx`, `MainChart.test.tsx`, `Header.test.tsx`, `TickerTape.test.tsx`.
- `frontend/src/components/watchlist/WatchlistRow.test.tsx` — the direct template for context-consuming component tests (`<PriceStreamProvider>` wrapper + `installMockEventSource()` + `MockEventSource.latest().emit(...)` + `act(...)`).
- `frontend/src/components/chat/ChatPanel.test.tsx` — the template for `vi.mock("@/lib/api", ...)` module mocking, reusable for `usePortfolio.test.ts`/`usePortfolioHistory.test.ts`/`useWatchlist.test.ts` (all three call `api.*` from `@/lib/api`).
- `frontend/src/components/watchlist/WatchlistPanel.test.tsx` — template for the DI-over-mocking pattern (hook result passed as a prop) — applicable if any of the 13 components/hooks turn out to already take dependencies as props rather than importing hooks directly.
- `usePortfolio(pollIntervalMs = 15000)`'s constructor-param DI seam — same pattern likely worth checking for in `usePortfolioHistory`/`useWatchlist` during research.

### Established Patterns
- Backend/frontend money and derived-value assertions always use exact equality checks with real fixture data (frontend: literal `Position`/`Portfolio` objects), never snapshot testing.
- `PriceStreamContext.tsx` already fixed the >264-tick array-mutation bug (comment at line 70-74: builds a fresh array each tick rather than mutating in place, because a live Recharts-bound array goes non-extensible after ~264 `.push()` calls) — the regression test (ROADMAP success criterion #2) is pinning already-fixed behavior, not fixing a live bug.
- `:memory:`/real-timer patterns don't apply to frontend hook tests the way they do backend DB tests — no direct analog needed, but `usePortfolio`'s `pollIntervalMs` param is the equivalent "test seam."

### Integration Points
- `MainChart`, `Header`, `TickerTape` import `usePriceStream` directly from `@/context/PriceStreamContext` (confirmed via grep — these are the only 3 of the 13 files that consume the context directly rather than receiving data as props).
- `PortfolioHeatmap` receives `positions: Position[]` as a prop (no hook/context dependency) — simplest of the visual components to test once recharts is mocked.
- `usePortfolio`, `usePortfolioHistory`, `useWatchlist` all depend on `@/lib/api`'s `api`/`ApiError` — the same module-mock target already used in `ChatPanel.test.tsx`.

</code_context>

<specifics>
## Specific Ideas

No new visual/UX specifics — this is a test-only phase. The three main implementation decisions (recharts mocked entirely + cell logic exported for direct testing, existing-rigor bar applied uniformly across all 13 files, and zero production refactors beyond the two required exports) fully scope how the 13 files get covered.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope. Refactoring `MainChart`/`Header`/`TickerTape` to prop-injection (the codebase's stated preferred pattern for new hook-driven components) was considered and explicitly declined for this phase (D-04) — it's a legitimate future improvement, not lost, but out of scope for a test-coverage-only milestone phase.

### Reviewed Todos (not folded)
None — no pending todos matched this phase during `cross_reference_todos`.

</deferred>

---

*Phase: 3-Frontend Test Coverage*
*Context gathered: 2026-07-30*
