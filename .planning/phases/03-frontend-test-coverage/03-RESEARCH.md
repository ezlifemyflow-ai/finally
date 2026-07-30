# Phase 3: Frontend Test Coverage - Research

**Researched:** 2026-07-30
**Domain:** Vitest 2.1.9 + React Testing Library 16.3.2 component/hook testing in jsdom, against React 19 + recharts 3.10
**Confidence:** HIGH (every mechanic below was executed live in this repo during research, not reasoned about)

## Summary

This phase adds 13 co-located test files to an existing, healthy Vitest suite. Nothing new needs installing and no new
techniques need inventing — the repo already contains working templates for all three test archetypes this phase needs:
`WatchlistRow.test.tsx` (context-consuming component via `<PriceStreamProvider>` + `installMockEventSource()`),
`ChatPanel.test.tsx` (`vi.mock("@/lib/api", …)` module mock), and `PositionsTable.test.tsx` (pure-prop component with
literal fixture objects). The one genuinely new mechanic is a full `vi.mock("recharts", …)` stub set (locked as D-01),
which I built and ran end-to-end during research against all four chart components. It works.

The research was conducted by writing five throwaway spike test files inside `frontend/`, running them with
`npx vitest run`, then deleting them. **34 spike assertions across all 13 target modules passed live.** Everything
labelled `[VERIFIED: executed in repo]` below was actually run, not inferred. Two real traps were caught this way that
would otherwise have surfaced mid-execution: (1) React 19's `ReactElement` types `props` as `unknown`, so the natural
tooltip-forwarding stub fails `tsc --noEmit` — which matters because `next build` type-checks `.test.tsx` files and
would break Phase 4's `docker build`; and (2) `TickerTape` deliberately renders every ticker **twice** for the marquee
loop, so `getByText("AAPL")` throws "found multiple elements" and every TickerTape/Header assertion must use
`getAllByText`.

Baseline confirmed live: `npm test` → **5 files / 17 tests, all passing, 2.6s**. `npx tsc --noEmit` → **exit 0**.
`frontend/src/lib/{api,format,colors}.ts` **exist on disk** (the `.gitignore` bug documented in `CLAUDE.md` and
`.planning/codebase/TESTING.md` "Known Gaps" was already fixed during init) — so `useWatchlist`/`usePortfolio`/
`usePortfolioHistory` are directly testable today, contrary to what those two stale docs claim.

**Primary recommendation:** Create one shared `frontend/src/test/rechartsStubs.tsx` module consumed by the four chart
test files via `vi.mock("recharts", async () => (await import("@/test/rechartsStubs")).rechartsStubs)`, reuse
`installMockEventSource()` verbatim for the four context-driven suites, reuse the `ChatPanel.test.tsx` `vi.mock("@/lib/api")`
shape for the three hook suites, and pin the >264-tick regression with `Object.preventExtensions()` on a handed-out
history array (a strictly stronger assertion than "no crash", and it passes against the current implementation).

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

- **D-01:** All four recharts-based components mock `recharts` entirely (`vi.mock("recharts", ...)` with lightweight stand-in components) rather than rendering the real library. jsdom gives `ResponsiveContainer` a 0×0 layout with no help, and real recharts SVG output in jsdom is brittle/slow. Tests assert the right data/props reach the mocked recharts components, not pixel-level output. This matches the codebase's existing pattern of mocking external dependencies (e.g. `vi.mock("@/lib/api")` in `ChatPanel.test.tsx`) rather than fighting jsdom around a third-party library's internals.
- **D-02:** `PortfolioHeatmap`'s internal `TreemapCell` and `HeatmapTooltip` functions (real business logic: color-by-P&L via `pnlToFill`, label/PnL-text show/hide thresholds at specific width/height values) must be exported and tested directly with real assertions — not skipped as "recharts' concern." With recharts mocked, these two functions are this component's actual logic under test.
- **D-03:** Match the existing suite's rigor **everywhere**, not scaled down for "simple" components. All 13 new test files get the same depth as `WatchlistRow.test.tsx`/`usePriceFlash.test.ts`: multiple scenarios, edge cases, exact assertions (`toBeInTheDocument`, `toHaveBeenCalledWith`, etc.) — not "renders without crashing" smoke tests, even for presentational components like `ConnectionDot`, `Header`, `TickerTape`, `ChatMessageBubble`.
- **D-04:** `MainChart`, `Header`, and `TickerTape` consume `usePriceStream()` directly (context, not props) and are tested **as-is** — wrapped in `<PriceStreamProvider>` with `installMockEventSource()`, the same pattern `WatchlistRow.test.tsx` already establishes. They are **not** refactored to accept prices as a prop (the way `WatchlistPanel` does), even though that's the codebase's stated preferred pattern for hook-driven components going forward (per `CONVENTIONS.md`/`TESTING.md`). This is a test-coverage phase, not a refactor phase — changing production component APIs is out of scope and risks behavior drift this milestone isn't meant to introduce.

### Claude's Discretion

- Exact `vi.mock("recharts", ...)` stand-in shape per component (e.g., how `LineChart`/`AreaChart`/`Treemap`/`ResponsiveContainer` are stubbed) — whichever is simplest and most consistent across the 4 chart files.
- Whether hook tests (`usePortfolio`, `usePortfolioHistory`, `useWatchlist`) use fake timers or just pass a short `pollIntervalMs`/interval override plus `waitFor` — both are viable given `usePortfolio(pollIntervalMs = 15000)`'s existing DI seam; pick whichever keeps tests fast and non-flaky.
- Test file grouping/organization within each file (single `describe` vs multiple) — follow the existing `describe`/`it` convention from `TESTING.md`.

### Deferred Ideas (OUT OF SCOPE)

None — discussion stayed within phase scope. Refactoring `MainChart`/`Header`/`TickerTape` to prop-injection (the codebase's stated preferred pattern for new hook-driven components) was considered and explicitly declined for this phase (D-04) — it's a legitimate future improvement, not lost, but out of scope for a test-coverage-only milestone phase.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| TEST-01 | `MainChart` has unit test coverage | Recharts stub set + `<PriceStreamProvider>`/`installMockEventSource()`; tooltip-forwarding stub reaches the un-exported `ChartTooltip`. Verified live. |
| TEST-02 | `ChatMessageBubble` has unit test coverage | Pure-prop component; `ChatMessage` fixture shape from `frontend/src/components/chat/types.ts`. Verified live (2 tests). |
| TEST-03 | `ConnectionDot` has unit test coverage | Pure-prop; `role="status"` + `aria-label` give a stable query surface for all 3 states. Verified live. |
| TEST-04 | `Header` has unit test coverage | Context-driven; `emitOpen()`/`emitError()` drive the dot; U+2212 minus-sign trap identified. Verified live (2 tests). |
| TEST-05 | `PnlChart` has unit test coverage | Pure-prop + recharts stubs; `ReferenceLine y={10000}` and `<2 snapshots` empty state. Verified live. |
| TEST-06 | `PortfolioHeatmap` has unit test coverage | Recharts stubs + D-02 exports of `TreemapCell`/`HeatmapTooltip`; exact `pnlToFill` values captured below. Verified live. |
| TEST-07 | `TickerTape` has unit test coverage | Context-driven; **duplicate-render trap** documented (Pitfall 2). Verified live (2 tests). |
| TEST-08 | `TradeBar` has unit test coverage | Pure-prop + `userEvent`; full `canSubmit` matrix and `onTrade` resolve-false path. Verified live (3 tests). |
| TEST-09 | `Sparkline` has unit test coverage | Pure-prop + recharts stubs; `<2` placeholder and up/down/flat `STROKE` selection. Verified live. |
| TEST-10 | `PriceStreamContext` coverage incl. >264-tick regression | `renderHook(() => usePriceStream(), { wrapper: PriceStreamProvider })` + 300 `emit()` calls + `Object.preventExtensions()` pin. Verified live (3 tests). |
| TEST-11 | `usePortfolio` has unit test coverage | `vi.mock("@/lib/api")` + `pollIntervalMs` DI seam. Verified live (2 tests). |
| TEST-12 | `usePortfolioHistory` has unit test coverage | `vi.mock("@/lib/api")`; asserts `getPortfolioHistory(200)` and the swallowed-failure contract. Verified live. |
| TEST-13 | `useWatchlist` has unit test coverage | `vi.mock("@/lib/api")`; asserts ticker normalization (`" pypl "` → `"PYPL"`). Verified live. |
</phase_requirements>

## Project Constraints (from CLAUDE.md)

| Directive | Source | Impact on this phase |
|-----------|--------|----------------------|
| Test files co-located, same base name + `.test.ts`/`.test.tsx` | CLAUDE.md § Conventions / Naming | All 13 files sit next to their subject — exact paths listed in CONTEXT.md `<canonical_refs>` |
| `@/` path alias for cross-directory imports; relative `./` only for same-directory siblings | CLAUDE.md § Code Style | `import { WatchlistRow } from "./WatchlistRow"` but `import { PriceStreamProvider } from "@/context/PriceStreamContext"` — matches every existing test file |
| TypeScript `strict: true` + `noUncheckedIndexedAccess: true` | `frontend/tsconfig.json` | Index access returns `T \| undefined`; test code must use `!` or guards (`h[h.length - 1]!.price`) |
| Named exports, never default exports, for components/hooks | CLAUDE.md § Naming | D-02's `TreemapCell`/`HeatmapTooltip` become **named** exports |
| Rationale comments over restating code; cite the plan section driving a decision | CLAUDE.md § Comments | Each new test file should carry a short header comment; the 264-tick test in particular needs a comment explaining *what bug it pins* |
| Reuse Tailwind theme tokens, not raw hex | CLAUDE.md § Code Style | Assertions on `className` should target tokens (`text-signal-up`), not colors — except `pnlToFill`'s output, which is genuinely hex |
| `"use client"` at top of interactive component/hook files | CLAUDE.md § Code Style | Production-only; test files do not need it |
| No emojis | CLAUDE.md § global | Applies to test names and comments |
| GSD workflow enforcement — no direct repo edits outside a GSD command | CLAUDE.md § GSD Workflow Enforcement | Research spikes were created and deleted; working tree left clean (verified: `git status --short` shows only pre-existing changes) |

**Project skills:** `.claude/skills/cerebras/SKILL.md` (LiteLLM/OpenRouter/Cerebras LLM calls) — **not applicable** to this phase. No frontend-specific `SKILL.md` and no `frontend/CLAUDE.md` exists (verified: `ls frontend/CLAUDE.md` → not found).

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Component rendering assertions | Browser / Client (jsdom) | — | All 13 subjects are client-side React; no server involvement |
| SSE price ingestion under test | Browser / Client | — | `MockEventSource` replaces the browser global; the FastAPI SSE route is untouched by this phase |
| REST calls in hook tests | Browser / Client | — | `vi.mock("@/lib/api")` intercepts at the client module boundary; **no** backend, no MSW, no network |
| Chart rendering | Third-party (recharts) — **stubbed out** | — | D-01: recharts is a dependency boundary, not code under test |
| Color/threshold business logic | Browser / Client (`@/lib/colors`, `TreemapCell`) | — | D-02: this is the app's own logic and must be asserted directly |
| Type safety of test files | Build tier (`next build` / `tsc`) | — | **Non-obvious:** `tsconfig.json` includes `**/*.tsx`, so test files are type-checked by `next build` → they gate Phase 4's `docker build` (DEPLOY-01) |

## Standard Stack

### Core — all already installed, nothing to add

| Library | Version (verified installed) | Purpose | Why Standard |
|---------|------------------------------|---------|--------------|
| `vitest` | **2.1.9** | Test runner (`npm test` → `vitest run`) | Already the repo's runner; `frontend/vitest.config.ts` is configured (jsdom, `globals: true`, setup file, `css: false`) |
| `@testing-library/react` | **16.3.2** | `render`, `renderHook`, `screen`, `act`, `waitFor` | Already used by all 5 existing test files |
| `@testing-library/user-event` | **14.6.1** | Realistic typing/clicking for `TradeBar` | Already used by `ChatPanel.test.tsx`, `WatchlistPanel.test.tsx` |
| `@testing-library/jest-dom` | **6.6.3** | `toBeInTheDocument`, `toBeDisabled`, `toHaveValue`, `toHaveAccessibleName` | Registered globally in `frontend/src/test/setup.ts` |
| `jsdom` | **25.0.1** | DOM environment | `environment: "jsdom"` in `vitest.config.ts` |
| `recharts` | **3.10.0** | The dependency being stubbed | Never imported for real in the 4 chart test files (D-01) |

Versions read directly from `frontend/node_modules/*/package.json`. [VERIFIED: executed in repo]

### Supporting — repo-local test assets to reuse

| Asset | Path | When to Use |
|-------|------|-------------|
| `installMockEventSource()` / `MockEventSource` | `frontend/src/test/mockEventSource.ts` | Any suite rendering `PriceStreamProvider`: `PriceStreamContext`, `MainChart`, `Header`, `TickerTape` |
| Global setup (`jest-dom` + `Element.prototype.scrollTo` shim) | `frontend/src/test/setup.ts` | Automatic — no per-file import needed |
| Context-component template | `frontend/src/components/watchlist/WatchlistRow.test.tsx` | Template for `MainChart`, `Header`, `TickerTape` |
| Module-mock template | `frontend/src/components/chat/ChatPanel.test.tsx` | Template for the 3 hook suites |
| Pure-prop-fixture template | `frontend/src/components/portfolio/PositionsTable.test.tsx` | Template for `ConnectionDot`, `ChatMessageBubble`, `TradeBar`, `PnlChart`, `Sparkline`, `PortfolioHeatmap` |
| DI-over-mocking template | `frontend/src/components/watchlist/WatchlistPanel.test.tsx` | Reference only — not needed here (no new prop-injected components) |
| **New** shared recharts stubs | `frontend/src/test/rechartsStubs.tsx` (to create) | The 4 chart suites |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Full `vi.mock("recharts")` | Partial mock via `importOriginal()` + `ResponsiveContainer` size shim | **Excluded by D-01.** Also slower and couples assertions to recharts' SVG internals |
| Per-file inline mock factory | Shared `rechartsStubs.tsx` via dynamic import in the factory | Both verified working; shared module wins on DRY across 4 files. **Recommended: shared module** |
| `pollIntervalMs` DI + real timers | `vi.useFakeTimers()` | Both viable (D-01 discretion). **Recommended: DI seam + real timers** — verified fast (hook suite ran in 406ms) and avoids the documented `userEvent` + fake-timers `advanceTimers` foot-gun |
| `vi.mock("@/lib/api")` for hooks | MSW (`msw`) request interception | MSW is a new dependency and a different mocking layer than the repo already uses; module mocking matches `ChatPanel.test.tsx`. **Recommended: `vi.mock`** |

**Installation:** None. `npm install` in `frontend/` is already satisfied; no `package.json` change is required by this phase.

## Package Legitimacy Audit

**This phase installs zero new packages.** Every library it uses is already present in `frontend/package.json` and
`frontend/package-lock.json` (both committed), and every one was verified installed on disk during research by reading
the resolved `node_modules/*/package.json` version fields.

| Package | Registry | Already in lockfile | Version on disk | slopcheck | Disposition |
|---------|----------|---------------------|-----------------|-----------|-------------|
| `vitest` | npm | yes | 2.1.9 | n/a — no install | Existing dependency, unchanged |
| `@testing-library/react` | npm | yes | 16.3.2 | n/a — no install | Existing dependency, unchanged |
| `@testing-library/user-event` | npm | yes | 14.6.1 | n/a — no install | Existing dependency, unchanged |
| `@testing-library/jest-dom` | npm | yes | 6.6.3 | n/a — no install | Existing dependency, unchanged |
| `jsdom` | npm | yes | 25.0.1 | n/a — no install | Existing dependency, unchanged |
| `recharts` | npm | yes | 3.10.0 | n/a — no install | Existing dependency, stubbed in tests |

**Packages removed due to slopcheck [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** none

The Package Legitimacy Gate was not run because no package is being added. **If the planner introduces any new
dependency (it should not need to), that install must be gated behind a `checkpoint:human-verify` task and the gate
protocol run first.** Adding a dependency would also make the frontend `package-lock.json` diverge from the committed
lockfile the Dockerfile's `npm install` relies on, creating avoidable risk for Phase 4.

## Architecture Patterns

### System Architecture Diagram

```
                    ┌──────────────────────────────────────────────┐
   npm test ───────►│  vitest run  (frontend/vitest.config.ts)      │
                    │  environment: jsdom · globals: true           │
                    │  setupFiles: src/test/setup.ts                │
                    └────────────────┬─────────────────────────────┘
                                     │ discovers **/*.test.{ts,tsx}
                                     ▼
         ┌───────────────────────────────────────────────────────────────┐
         │              Three test archetypes (13 new files)             │
         └───────────────────────────────────────────────────────────────┘
                │                      │                        │
     ┌──────────▼─────────┐  ┌─────────▼──────────┐  ┌──────────▼─────────┐
     │ A. Context-driven  │  │ B. Module-mocked   │  │ C. Pure-prop       │
     │ MainChart          │  │ usePortfolio       │  │ ConnectionDot      │
     │ Header             │  │ usePortfolioHistory│  │ ChatMessageBubble  │
     │ TickerTape         │  │ useWatchlist       │  │ TradeBar           │
     │ PriceStreamContext │  │                    │  │ PnlChart           │
     │                    │  │                    │  │ Sparkline          │
     │                    │  │                    │  │ PortfolioHeatmap   │
     └──────────┬─────────┘  └─────────┬──────────┘  └──────────┬─────────┘
                │                      │                        │
                ▼                      ▼                        ▼
   installMockEventSource()   vi.mock("@/lib/api",…)   literal typed fixtures
   vi.stubGlobal("EventSource")  api.* → vi.fn()       (Position, ChatMessage,
                │                      │                PortfolioSnapshot…)
                ▼                      ▼                        │
   <PriceStreamProvider>       renderHook(() => hook())         │
     real onmessage wiring       real setState/useEffect        │
                │                      │                        │
                └──────────────┬───────┴────────────────────────┘
                               ▼
              ┌────────────────────────────────────────┐
              │ vi.mock("recharts", async () =>        │  ← D-01, applies to the
              │   (await import(                       │     4 chart/treemap files
              │     "@/test/rechartsStubs"             │     ONLY (MainChart, PnlChart,
              │   )).rechartsStubs)                    │     Sparkline, PortfolioHeatmap)
              │                                        │
              │  <svg data-testid="area-chart"         │
              │       data-len data-json>              │  ← real recharts NEVER loads
              └────────────────────┬───────────────────┘     in those 4 files
                                   ▼
                    screen.getBy*/getAllBy* assertions
                    toHaveBeenCalledWith / exact values
                                   │
                                   ▼
                        ┌──────────────────────┐
                        │ npm test: 0 failures │  (QUAL-02 / criterion 3)
                        │ tsc --noEmit: exit 0 │  (gates Phase 4 docker build)
                        └──────────────────────┘
```

**Boundary note:** the recharts stub is scoped per test file — `vi.mock` does not leak across files. `WatchlistRow.test.tsx`
continues to render the *real* `Sparkline` with *real* recharts and keeps passing (confirmed: full suite green with
spikes present). Do not add a global recharts mock to `src/test/setup.ts`.

### Recommended Project Structure

```
frontend/src/
├── test/
│   ├── setup.ts                    # existing — unchanged
│   ├── mockEventSource.ts          # existing — unchanged, reused by 4 suites
│   └── rechartsStubs.tsx           # NEW — shared recharts stand-ins + tooltipProbe
├── context/
│   ├── PriceStreamContext.tsx      # unchanged
│   └── PriceStreamContext.test.tsx # NEW (TEST-10)
├── hooks/
│   ├── usePortfolio.test.ts        # NEW (TEST-11)
│   ├── usePortfolioHistory.test.ts # NEW (TEST-12)
│   └── useWatchlist.test.ts        # NEW (TEST-13)
└── components/
    ├── ConnectionDot.test.tsx      # NEW (TEST-03)
    ├── Header.test.tsx             # NEW (TEST-04)
    ├── TickerTape.test.tsx         # NEW (TEST-07)
    ├── chart/MainChart.test.tsx    # NEW (TEST-01)
    ├── chat/ChatMessageBubble.test.tsx  # NEW (TEST-02)
    ├── portfolio/PnlChart.test.tsx      # NEW (TEST-05)
    ├── portfolio/PortfolioHeatmap.tsx   # EDIT: export TreemapCell + HeatmapTooltip (D-02)
    ├── portfolio/PortfolioHeatmap.test.tsx  # NEW (TEST-06)
    ├── trade/TradeBar.test.tsx     # NEW (TEST-08)
    └── watchlist/Sparkline.test.tsx # NEW (TEST-09)
```

`rechartsStubs.tsx` has no `.test.` in its name, so Vitest's default `include` glob will not try to run it as a suite.
It *is* type-checked by `next build` (tsconfig includes `**/*.tsx`), which is desirable.

### Pattern 1: Shared recharts stub module (D-01)

**What:** One module exporting stand-in components for every recharts named export used anywhere in the app, plus a
mutable `tooltipProbe` that lets tests drive the un-exported `ChartTooltip`/`PnlTooltip` render paths.
**When to use:** The four chart test files — `MainChart`, `PnlChart`, `Sparkline`, `PortfolioHeatmap`.

Exact recharts named imports per component (read from source):

| Component | recharts imports |
|-----------|------------------|
| `MainChart.tsx` | `Area`, `AreaChart`, `ResponsiveContainer`, `Tooltip`, `XAxis`, `YAxis` |
| `PnlChart.tsx` | `Area`, `AreaChart`, `ReferenceLine`, `ResponsiveContainer`, `Tooltip`, `XAxis`, `YAxis` |
| `PortfolioHeatmap.tsx` | `ResponsiveContainer`, `Tooltip`, `Treemap` |
| `Sparkline.tsx` | `Line`, `LineChart`, `ResponsiveContainer`, `YAxis` |

Union = `{ Area, AreaChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, Treemap, XAxis, YAxis }` — 10
exports. One shared module covers all four.

```tsx
// frontend/src/test/rechartsStubs.tsx
// Source: verified live in this repo during phase-3 research.
import type { ReactElement, ReactNode } from "react";

/**
 * Props injected into whatever element a chart passes as recharts' `content`.
 * Mutate this from a test to exercise the component's own (un-exported)
 * tooltip renderer without touching production code (D-04: no refactors).
 */
export const tooltipProbe: { props: Record<string, unknown> } = { props: {} };

export const rechartsStubs = {
  ResponsiveContainer: ({ children }: { children?: ReactNode }) => (
    <div data-testid="responsive-container">{children}</div>
  ),
  // <svg> root, NOT <div>: the real components render SVG children
  // (<defs>/<linearGradient>/<stop>/<g>/<rect>/<text>) inside these.
  AreaChart: ({ data, children }: { data?: unknown[]; children?: ReactNode }) => (
    <svg data-testid="area-chart" data-len={data?.length} data-json={JSON.stringify(data)}>
      {children}
    </svg>
  ),
  LineChart: ({ data, children }: { data?: unknown[]; children?: ReactNode }) => (
    <svg data-testid="line-chart" data-len={data?.length} data-json={JSON.stringify(data)}>
      {children}
    </svg>
  ),
  Treemap: ({
    data,
    content,
    children,
  }: { data?: unknown[]; content?: ReactNode; children?: ReactNode }) => (
    <svg data-testid="treemap" data-json={JSON.stringify(data)}>
      {content}
      {children}
    </svg>
  ),
  Area: ({ stroke, dataKey, fill }: { stroke?: string; dataKey?: string; fill?: string }) => (
    <g data-testid="area" data-stroke={stroke} data-key={dataKey} data-fill={fill} />
  ),
  Line: ({ stroke, dataKey }: { stroke?: string; dataKey?: string }) => (
    <g data-testid="line" data-stroke={stroke} data-key={dataKey} />
  ),
  XAxis: () => <g data-testid="x-axis" />,
  YAxis: () => <g data-testid="y-axis" />,
  ReferenceLine: ({ y }: { y?: number }) => <g data-testid="reference-line" data-y={String(y)} />,
  // NOTE the generic on ReactElement -- required, see Pitfall 1.
  Tooltip: ({ content }: { content?: ReactElement<Record<string, unknown>> }) => (
    <g data-testid="tooltip">
      {content ? <content.type {...content.props} {...tooltipProbe.props} /> : null}
    </g>
  ),
};
```

Consumed from a test file:

```tsx
// frontend/src/components/chart/MainChart.test.tsx
import { tooltipProbe } from "@/test/rechartsStubs";

// A vi.mock factory cannot close over outer-scope variables, but it CAN be
// async and dynamically import -- and the dynamic import resolves to the same
// module instance the test file imported, so `tooltipProbe` is shared.
vi.mock("recharts", async () => (await import("@/test/rechartsStubs")).rechartsStubs);
```

[VERIFIED: executed in repo — spike `__spike_shared.test.tsx`, passed, `tsc --noEmit` exit 0]

### Pattern 2: >264-tick regression for `PriceStreamContext` (TEST-10 / criterion 2)

**What:** Drive 300 SSE ticks through `MockEventSource`, then prove the provider never mutates an array it already
handed out — which is precisely the bug the fresh-array-per-tick implementation fixed.
**When to use:** `PriceStreamContext.test.tsx`, exactly once.

The ROADMAP's literal criterion is ">264 ticks, assert no crash". A bare loop satisfies that but would still pass
against the *buggy* `.push()` implementation, because plain arrays are extensible — the crash only ever happened because
**recharts made the live `data` array non-extensible**. `Object.preventExtensions()` reproduces that exact condition, so
this version actually pins the bug:

```tsx
// Source: verified live in this repo during phase-3 research.
const { result } = renderHook(() => usePriceStream(), { wrapper: PriceStreamProvider });

for (let i = 0; i < 264; i++) tick(100 + i * 0.01, i);

const handedOut = result.current.getHistory("AAPL");
expect(handedOut).toHaveLength(264);
// Exactly what Recharts did to the live `data` array it was given.
Object.preventExtensions(handedOut);

expect(() => {
  for (let i = 264; i < 300; i++) tick(100 + i * 0.01, i);
}).not.toThrow();

expect(handedOut).toHaveLength(264);                       // never mutated
expect(result.current.getHistory("AAPL")).toHaveLength(300);
expect(result.current.getHistory("AAPL")).not.toBe(handedOut); // fresh array each tick
```

with

```tsx
function tick(price: number, t: number) {
  act(() => {
    MockEventSource.latest().emit({
      AAPL: { ticker: "AAPL", price, previous_price: price - 0.1, timestamp: t,
              change: 0.1, change_percent: 0.05, direction: "up" },
    });
  });
}
```

[VERIFIED: executed in repo — 264 + 36 ticks, passed. Also verified the sliding-window cap: after 500 ticks
`getHistory("AAPL")` has length **480**, `[0].price === 120`, `[479].price === 599`.]

**Runtime:** the whole 3-test `PriceStreamContext` spike (including a 500-tick case) ran in **406ms**. No perf concern.

### Pattern 3: Hook tests via `vi.mock("@/lib/api")` + the `pollIntervalMs` DI seam

**What:** Replace the API client module wholesale; drive the hook with `renderHook`; assert on `result.current` after `waitFor`.
**When to use:** `usePortfolio`, `usePortfolioHistory`, `useWatchlist`.

Exact `api` surface each hook touches (read from source):

| Hook | `@/lib/api` symbols used | Test seam |
|------|--------------------------|-----------|
| `usePortfolio(pollIntervalMs = 15000)` | `api.getPortfolio()`, `api.trade(ticker, quantity, side)`, `ApiError` | `pollIntervalMs` param |
| `usePortfolioHistory(refreshKey, pollIntervalMs = 30000)` | `api.getPortfolioHistory(200)` — **no** `ApiError` import | `refreshKey` + `pollIntervalMs` params |
| `useWatchlist()` | `api.getWatchlist()`, `api.addWatchlistTicker(t)`, `api.removeWatchlistTicker(t)`, `ApiError` | none — mount-only fetch, no interval |

```tsx
// Source: verified live in this repo during phase-3 research.
vi.mock("@/lib/api", () => ({
  api: {
    getPortfolio: vi.fn(),
    trade: vi.fn(),
    getPortfolioHistory: vi.fn(),
    getWatchlist: vi.fn(),
    addWatchlistTicker: vi.fn(),
    removeWatchlistTicker: vi.fn(),
  },
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status = 400) {
      super(message);
      this.name = "ApiError";
      this.status = status;
    }
  },
}));
```

The `ApiError` stub **must be a class**, because all three hooks branch on `err instanceof ApiError` to decide between
the server's message and a generic fallback — a plain object would silently exercise only the fallback branch and the
"surfaces the server's error message" assertion would never be reachable.

Retrieve the mocked class inside a test with `const { ApiError } = await import("@/lib/api")` and throw a real instance
to exercise the `instanceof` branch. Assert the fallback branch by rejecting with a plain `new Error("boom")`.

Polling assertion (real timers, short interval — no fake timers needed):

```tsx
const { result } = renderHook(() => usePortfolio(50));
await waitFor(() => expect(result.current.loading).toBe(false));
await waitFor(() => expect(vi.mocked(api.getPortfolio).mock.calls.length).toBeGreaterThan(1));
```

Use a deliberately huge `pollIntervalMs` (e.g. `100000`) in tests that must assert `toHaveBeenCalledTimes(1)`, so the
interval can never fire mid-assertion. [VERIFIED: executed in repo — both directions passed]

### Pattern 4: Context-driven component tests (D-04)

Copy `WatchlistRow.test.tsx` verbatim in structure: `beforeEach(() => installMockEventSource())`,
`afterEach(() => vi.unstubAllGlobals())`, render inside `<PriceStreamProvider>`, then
`act(() => { MockEventSource.latest().emit({...}) })`.

`MockEventSource` also exposes `emitOpen()` and `emitError(readyState)` — needed for `Header`'s connection dot:

| Call | Resulting `ConnectionStatus` | Dot |
|------|------------------------------|-----|
| (no calls yet) | `disconnected` | red, "Offline" |
| `emitOpen()` | `connected` | green, "Live" |
| `emit({...})` | `connected` | green, "Live" |
| `emitError(MockEventSource.CONNECTING)` | `reconnecting` | yellow + pulse, "Reconnecting" |
| `emitError(MockEventSource.CLOSED)` | `disconnected` | red, "Offline" |

[VERIFIED: `emitOpen()` → "Market data connection: Live" asserted live via `toHaveAccessibleName`]

### Anti-Patterns to Avoid

- **Global recharts mock in `src/test/setup.ts`:** would silently strip real-recharts coverage from `WatchlistRow.test.tsx`
  (which renders a real `Sparkline`). Keep `vi.mock("recharts")` file-scoped to the 4 chart suites.
- **Snapshot testing:** the repo has zero snapshots by convention (`.planning/codebase/TESTING.md`); assertions are
  behavior/DOM-content based. Do not introduce `toMatchSnapshot`.
- **`getByText` on anything rendered by `TickerTape` (or by `Header`, which embeds it):** always `getAllByText` — see Pitfall 2.
- **Asserting on real recharts SVG internals** (`.recharts-surface`, path `d` attributes): excluded by D-01 and brittle.
- **Refactoring production components for testability:** excluded by D-04. The only permitted production edit in this
  phase is adding `export` to `TreemapCell` and `HeatmapTooltip`.
- **`vi.mock` factory closing over an outer-scope variable:** Vitest hoists the factory above imports — "you cannot use
  any variables inside the factory that are defined outside the factory" [CITED: vitest.dev/api/vi.html]. Use
  `vi.hoisted()` or the dynamic-import form in Pattern 1.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| `EventSource` in jsdom | Another fake EventSource class | `frontend/src/test/mockEventSource.ts` | Already exists, already exercises the real `onmessage`/`onerror`/`onopen` wiring, already used by 2 suites |
| Getting recharts to lay out in jsdom | `ResizeObserver` polyfill + fixed-size container shim | Full `vi.mock("recharts")` | D-01; a known multi-year recharts/jsdom pain point (issues #727, #2166, #2268, #4586) |
| Waiting for async state | `setTimeout`/fixed sleeps | `waitFor` / `findBy*` | Repo convention (`.planning/codebase/TESTING.md` "never fixed setTimeout"); sleeps are the #1 source of flake |
| Intercepting REST calls | Hand-rolled `global.fetch` stub | `vi.mock("@/lib/api")` | Matches `ChatPanel.test.tsx`; mocking at the module boundary keeps assertions on `api.trade(…)` args rather than URL/body strings |
| Typed fixtures | Ad-hoc untyped object literals | `const winner: Position = {...}` style typed consts | `PositionsTable.test.tsx` precedent; strict mode catches contract drift at build time |
| Simulating "recharts froze the array" | Trying to load real recharts to reproduce | `Object.preventExtensions(arr)` | One line, deterministic, and reproduces the exact failure mode |

**Key insight:** every hard part of this phase already has a working answer inside `frontend/src/test/` or one of the
5 existing test files. The only net-new artifact worth writing is `rechartsStubs.tsx`.

## Common Pitfalls

### Pitfall 1: `ReactElement.props` is `unknown` in React 19 — breaks `tsc`, and therefore `docker build`

**What goes wrong:** The natural tooltip stub `({ content }: { content?: ReactElement }) => <content.type {...content.props} />`
compiles and *runs* fine under Vitest but fails `npx tsc --noEmit` with:

```
error TS2698: Spread types may only be created from object types.
```

**Why it happens:** React 19's `ReactElement<P = unknown>` defaults the props generic to `unknown` (React 18 defaulted
to `any`). Vitest transpiles with esbuild and never type-checks, so this is invisible until a build.

**Why it matters beyond this phase:** `frontend/tsconfig.json` has `"include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", …]`
and `frontend/next.config.js` does **not** set `typescript.ignoreBuildErrors`. So `next build` type-checks the new
`.test.tsx` files, and `next build` is Stage 1 of the `Dockerfile`. A type error in a test file **breaks
`docker build`** — i.e. it would fail Phase 4's DEPLOY-01/DEPLOY-02 with a confusing, seemingly unrelated error.

**How to avoid:** Annotate the generic — `content?: ReactElement<Record<string, unknown>>`. [VERIFIED: with the generic,
`tsc --noEmit` exits 0 and the test passes; without it, exit 2.]

**Warning signs:** `npm test` green but `npm run build` red. **Make `npx tsc --noEmit` a verification step of this phase,
not just `npm test`.** Baseline today is exit 0.

### Pitfall 2: `TickerTape` renders every ticker twice — `getByText` throws

**What goes wrong:** `screen.getByText("AAPL")` fails with *"Found multiple elements with the text: AAPL"*.

**Why it happens:** `TickerTape.tsx` calls `renderItems("a")` and `renderItems("b")` back-to-back — the list is
deliberately duplicated so the CSS `-50%` marquee loop is seamless (see its inline comment). Every ticker symbol, every
formatted price, and every percent string therefore appears **exactly twice** in the DOM. `Header` embeds `TickerTape`,
so Header tests inherit this.

**How to avoid:** Use `getAllByText(...)` and assert `.toHaveLength(2)` where the duplication is the point; scope
narrower queries with `within(...)` or a `document.querySelector(".marquee-track")` root when asserting order.

**Warning signs:** "Found multiple elements" in any TickerTape or Header test.
[VERIFIED: `expect(() => screen.getByText("AAPL")).toThrow(/multiple elements/i)` passed live.]

### Pitfall 3: SVG children rendered outside an `<svg>` root spam `console.error`

**What goes wrong:** stderr fills with *"The tag `<stop>` is unrecognized in this browser"*, *"`<linearGradient />` is
using incorrect casing"*, *"The tag `<rect>` is unrecognized"*. Tests still pass, but the output is noisy and any
`expect(console.error).not.toHaveBeenCalled()` assertion breaks.

**Why it happens:** If `AreaChart`/`Treemap` stubs render a `<div>`, React resolves the real components' `<defs>`,
`<linearGradient>`, `<stop>`, `<g>`, `<rect>`, `<text>` children in the HTML namespace instead of the SVG namespace.

**How to avoid:** Make the `AreaChart` / `LineChart` / `Treemap` stubs render `<svg>` roots and the
`Area`/`Line`/`XAxis`/`YAxis`/`ReferenceLine`/`Tooltip` leaf stubs render `<g>`. Same rule for direct `TreemapCell`
tests (D-02): wrap in `render(<svg><TreemapCell … /></svg>)`.
[VERIFIED: with `<div>` roots → warnings; with `<svg>` roots → `expect(errSpy).not.toHaveBeenCalled()` passed.]

### Pitfall 4: Two stale docs claim `frontend/src/lib/` is missing

**What goes wrong:** A planner or executor reads `CLAUDE.md` § Architectural Constraints ("Missing `frontend/src/lib/`
directory (build-breaking)") or `.planning/codebase/TESTING.md` § Known Gaps and adds an unnecessary "recreate api.ts"
task, or descopes the three hook tests as blocked.

**Why it happens:** Both documents were written on 2026-07-27 before the file was restored during init (see
`.planning/STATE.md` § Decisions: *"Init: Reconstructed `frontend/src/lib/{api,format,colors}.ts` immediately"*).

**How to avoid:** `frontend/src/lib/api.ts`, `format.ts`, and `colors.ts` **all exist on disk today**; `npx tsc --noEmit`
exits 0 and the hook spikes imported `@/lib/api` successfully. No remediation task is needed. [VERIFIED: read all three
files; glob confirms presence]

**Related:** `.planning/codebase/TESTING.md` also says "node_modules is not installed… `npm test` could not be run live"
— also stale. `npm test` runs green today (5 files / 17 tests / 2.6s).

### Pitfall 5: `Header`'s negative delta uses U+2212, not ASCII hyphen

**What goes wrong:** `expect(screen.getByText("-$800.00"))` fails even though the UI visibly shows `−$800.00`.

**Why it happens:** `Header.tsx` renders `{sessionDelta >= 0 ? "+" : "−"}` with U+2212 MINUS SIGN, and
`formatSignedCurrency`/`formatPercent` in `@/lib/format` do the same. `PositionsTable.test.tsx` already encodes this
(`screen.getByText("−$250.00")`).

**How to avoid:** Copy the exact character from `@/lib/format` or match with a regex on the numeric part
(`getByText(/\$800\.00/)`) then assert `textContent === "−$800.00"`.

**Also:** the delta is a *sibling* span inside the portfolio-value div, so `getByText(/\$800\.00/, { selector: "span" })`
is needed to disambiguate from the container. [VERIFIED live]

### Pitfall 6: `Header` with a null portfolio shows `$10,000.00` twice

**What goes wrong:** `getByText("$10,000.00")` throws "multiple elements".

**Why it happens:** `Header` falls back to `STARTING_CASH = 10000` for **both** cash balance and total value when
`portfolio` is `null`. Two matching nodes.

**How to avoid:** `expect(screen.getAllByText("$10,000.00").length).toBeGreaterThanOrEqual(2)`, or scope by the "Cash" /
"Portfolio Value" label containers. [VERIFIED live]

### Pitfall 7: Cleared `<input type="number">` asserts as `null`, not `""`

**What goes wrong:** After a successful trade `TradeBar` calls `setQuantity("")`;
`expect(qty).toHaveValue("")` fails.

**Why it happens:** `jest-dom`'s `toHaveValue` returns `number | null` for numeric inputs. An empty numeric input is `null`.

**How to avoid:** `expect(screen.getByLabelText("Quantity")).toHaveValue(null)` after success, and
`toHaveValue(3)` (a number, not `"3"`) when it should be retained. [VERIFIED live]

### Pitfall 8: `usePriceStream` outside its provider throws during render

**What goes wrong:** Testing the guard clause looks like it needs an error boundary.

**Why it happens:** `usePriceStream()` throws `"usePriceStream must be used within a PriceStreamProvider"` synchronously.

**How to avoid:** `expect(() => renderHook(() => usePriceStream())).toThrow(/must be used within a PriceStreamProvider/)`
works directly — React re-throws through `renderHook`. React logs the error to `console.error`; suppress with
`vi.spyOn(console, "error").mockImplementation(() => {})` if the noise is unwanted. [VERIFIED live — passed without
suppression]

### Pitfall 9: `PortfolioHeatmap` clamps `size` — assert `Math.max(market_value, 0.01)`

**What goes wrong:** A fixture with `market_value: 0` produces `size: 0.01`, not `0`, and an exact `toEqual` on the
treemap data fails.

**Why it happens:** `PortfolioHeatmap.tsx` maps `size: Math.max(p.market_value, 0.01)` so recharts never receives a
zero-area cell.

**How to avoid:** This is worth a dedicated `it(...)` — it is real defensive logic. Assert
`JSON.parse(screen.getByTestId("treemap").getAttribute("data-json")!)` equals
`[{ name, size: 0.01, pnlPercent, pnlAbsolute }]` for a zeroed position. [VERIFIED: the non-zero path asserted live as
`[{ name: "AAPL", size: 1900, pnlPercent: 26.67, pnlAbsolute: 400 }]`]

## Code Examples

### Exact `pnlToFill` values for `TreemapCell` assertions (D-02)

Computed live from `frontend/src/lib/colors.ts` — use these literals rather than re-deriving the lerp:

```ts
// Source: executed in repo, 2026-07-30
pnlToFill(0)   === "#232937"  // NEUTRAL (base-600)
pnlToFill(8)   === "#3fb950"  // UP, saturation cap at 8%
pnlToFill(20)  === "#3fb950"  // clamped past the cap
pnlToFill(-8)  === "#f85149"  // DOWN, saturated
pnlToFill(-20) === "#f85149"  // clamped
// NaN / Infinity -> "#232937" (Number.isFinite guard)
```

`TreemapCell`'s own thresholds (read from source, assert both sides of each):

| Behavior | Condition | Test cases |
|----------|-----------|------------|
| Show ticker label | `width > 44 && height > 28` | `(45, 29)` shows; `(44, 29)` and `(45, 28)` hide |
| Show P&L text | `width > 60 && height > 40` | `(61, 41)` shows; `(60, 41)` and `(61, 40)` hide |
| P&L text colour | `>0` `#3fb950`, `<0` `#f85149`, `0` `#8b93a7` | three cases |
| `rect` fill | `pnlToFill(pnlPercent)` | table above |

Render directly inside an `<svg>` root (Pitfall 3):

```tsx
render(<svg><TreemapCell x={0} y={0} width={100} height={60} name="AAPL" pnlPercent={26.67} /></svg>);
expect(screen.getByText("AAPL")).toBeInTheDocument();
expect(screen.getByText("+26.67%")).toBeInTheDocument();
```

### `MainChart` trend-colour selection (TEST-01)

`MainChart` picks its stroke from the **first vs last** history point, not the SSE `direction` field:

```ts
const trend = !first || !last || first === last ? "flat" : last > first ? "up" : "down";
// TREND_COLOR: up "#3fb950" · down "#f85149" · flat "#209dd7"
```

Worth three cases plus the `history.length < 2` empty state ("Accumulating live price history…") and the
`ticker === null` state ("Select a ticker from the watchlist to see its chart."). The header also renders
`Since page load · {n} ticks` — an exact, cheap assertion on accumulated history length.

[VERIFIED: two rising ticks → `data-stroke="#3fb950"`, `data-len="2"`, text `"Since page load · 2 ticks"`, price `$195.00`]

### Driving the un-exported `ChartTooltip` / `PnlTooltip` (no production change — D-04)

```tsx
tooltipProbe.props = { active: true, payload: [{ value: 190.5, payload: { t: 1_700_000_000_000 } }] };
render(<PriceStreamProvider><MainChart ticker="AAPL" /></PriceStreamProvider>);
// …emit >=2 ticks so the chart branch renders…
expect(screen.getByTestId("tooltip").textContent).toContain("$190.50");
```

`PnlChart`'s `PnlTooltip` takes `payload: [{ value, payload: PortfolioSnapshot }]` and renders
`formatTime(point.payload.recorded_at)` (ISO string branch of `formatTime`) — versus `MainChart`'s
`formatTime(point.payload.t / 1000)` (Unix-seconds branch). Reset `tooltipProbe.props = {}` in `beforeEach`.

Also assert the inactive path: with `tooltipProbe.props = {}` (or `{ active: false }`), the tooltip renders `null`.

[VERIFIED live for `MainChart`]

### `Sparkline` (TEST-09)

```ts
// STROKE: up "#3fb950" · down "#f85149" · flat "#5b6377"  (note: different flat colour to MainChart)
data.length < 2            -> renders the "…" placeholder div, NO line-chart testid
last > first               -> data-stroke "#3fb950"
last < first               -> data-stroke "#f85149"
last === first             -> data-stroke "#5b6377"
```
[VERIFIED: placeholder + down case asserted live]

### `TradeBar` submit matrix (TEST-08)

`canSubmit = effectiveTicker.length > 0 && parsedQty > 0 && !tradePending`, where
`effectiveTicker = (ticker || selectedTicker || "").trim().toUpperCase()`.

| Scenario | Expected |
|----------|----------|
| `selectedTicker="AAPL"`, qty empty | both buttons disabled |
| `selectedTicker="AAPL"`, qty `"5"` | enabled; Buy → `onTrade("AAPL", 5, "buy")` |
| typed ticker `"tsla"` overrides `selectedTicker` | `onTrade("TSLA", 2, "sell")` |
| `onTrade` resolves `true` | qty cleared (`toHaveValue(null)`), `"Filled: buy 5 AAPL"` shown |
| `onTrade` resolves `false` | qty retained, no `Filled:` line |
| `tradePending={true}` | both buttons disabled |
| `tradeError="…"` | error shown; `Filled:` suppressed even after a success (`{!tradeError && lastResult}`) |
| qty `"0"` or negative | disabled (`parsedQty > 0`) |

Labels are wired via `htmlFor`/`id`, so `screen.getByLabelText("Ticker")` and `screen.getByLabelText("Quantity")` work.
[VERIFIED: 3 spike tests covering the matrix passed live]

### `ConnectionDot` (TEST-03)

```tsx
render(<ConnectionDot status="connected" />);
expect(screen.getByRole("status")).toHaveAccessibleName("Market data connection: Live");
expect(screen.getByRole("status").firstElementChild!.className).toContain("bg-signal-up");
```

| status | label | dot class |
|--------|-------|-----------|
| `connected` | `Live` | `bg-signal-up` |
| `reconnecting` | `Reconnecting` | `bg-accent-yellow animate-pulse-dot` |
| `disconnected` | `Offline` | `bg-signal-down` |

[VERIFIED live]

### `ChatMessageBubble` (TEST-02)

Distinct branches worth an `it(...)` each: user vs assistant alignment (`justify-end` / `justify-start`), `isError`
border (`border-signal-down`), executed trade with price (`buy 5 AAPL @ $190.50`), failed trade (`ZZZZ: Insufficient cash`),
watchlist add (`Added PYPL to watchlist`), watchlist remove (`Removed X from watchlist`), failed watchlist change
(`NFLX: not found`), and the no-actions case (no `<ul>` rendered). Note trades with `status: "executed"` but
`price: null` skip the `@ $…` suffix — an explicit `typeof t.price === "number"` guard worth its own case.

[VERIFIED: 2 spike tests covering the action lists and alignment passed live]

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `ReactElement<P = any>` | `ReactElement<P = unknown>` | React 19 (`@types/react` 19.x) | Spreading `element.props` now needs an explicit generic — Pitfall 1 |
| `ReactDOM.act` / `react-dom/test-utils` act | `act` re-exported from `@testing-library/react` | RTL 16 / React 19 | Existing tests already import `act` from `@testing-library/react` — keep doing that |
| Jest + `jest.mock` | Vitest + `vi.mock` (hoisted, no outer-scope closure) | repo-wide | Use `vi.hoisted()` or the async dynamic-import factory form |
| Recharts 2 `ResponsiveContainer` warn on `width(-1)` | Recharts 3 still lays out 0×0 in jsdom | recharts 3.x | Confirms D-01 — mock it out entirely |

**Deprecated/outdated in project docs (do not act on):**
- `CLAUDE.md` § Architectural Constraints — "Missing `frontend/src/lib/` directory (build-breaking)". Fixed during init.
- `.planning/codebase/TESTING.md` § Known Gaps — same claim, plus "node_modules not installed". Both stale.
- `.planning/codebase/TESTING.md` says "Only 6 test files currently exist" then lists 5; the real count is **5**.

## Runtime State Inventory

**Omitted — not applicable.** This is an additive, greenfield-within-an-existing-codebase test phase. No rename, no
refactor, no migration. The only production edit is adding the `export` keyword to two functions in
`PortfolioHeatmap.tsx`, which changes no runtime behavior, no stored data, no service config, no OS registration, no
secrets, and no build artifacts.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Node.js + npm | `npm test`, `npx tsc` | ✓ | npm resolves; `next` 15.5.21 builds | — |
| `frontend/node_modules` | entire phase | ✓ | installed (vitest 2.1.9 resolved on disk) | `npm install` in `frontend/` |
| `vitest` binary | `npm test` | ✓ | 2.1.9 | — |
| `typescript` / `tsc` | `npx tsc --noEmit` verification | ✓ | 5.7.x (`npx tsc --noEmit` → exit 0) | — |
| `frontend/src/lib/{api,format,colors}.ts` | hook + component tests | ✓ | present on disk | — (docs claiming otherwise are stale) |
| Docker | **not needed** — E2E/`docker build` is Phase 4 | n/a | — | — |
| Backend / FastAPI running | **not needed** — everything is mocked | n/a | — | — |
| Network access | **not needed** | n/a | — | — |

**Missing dependencies with no fallback:** none.
**Missing dependencies with fallback:** none.

This phase is fully self-contained inside `frontend/` and requires no running services.

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Vitest 2.1.9 + @testing-library/react 16.3.2 (jsdom 25.0.1) |
| Config file | `frontend/vitest.config.ts` (exists — jsdom, `globals: true`, `setupFiles: ["./src/test/setup.ts"]`, `css: false`, `@` → `./src` alias) |
| Quick run command | `cd frontend && npx vitest run <path/to/file.test.tsx>` |
| Full suite command | `cd frontend && npm test` |
| Extra gate (this phase) | `cd frontend && npx tsc --noEmit` — see Pitfall 1; guards Phase 4's `docker build` |

**Baseline measured 2026-07-30:** `npm test` → 5 files / 17 tests / 0 failures / 2.6s. `npx tsc --noEmit` → exit 0.

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| TEST-01 | `MainChart` null-ticker state, <2-tick state, trend colour (up/down/flat), tick counter, tooltip content | component (recharts stubbed + provider) | `npx vitest run src/components/chart/MainChart.test.tsx` | ❌ Wave 1 |
| TEST-02 | `ChatMessageBubble` role alignment, error border, executed/failed trades, watchlist add/remove/fail, no-action case | component (pure prop) | `npx vitest run src/components/chat/ChatMessageBubble.test.tsx` | ❌ Wave 1 |
| TEST-03 | `ConnectionDot` 3 statuses × (accessible name, label text, dot class) | component (pure prop) | `npx vitest run src/components/ConnectionDot.test.tsx` | ❌ Wave 1 |
| TEST-04 | `Header` null-portfolio fallback, cash/total rendering, positive/negative/zero delta + colour, status dot reacts to `emitOpen`/`emitError` | component (provider) | `npx vitest run src/components/Header.test.tsx` | ❌ Wave 1 |
| TEST-05 | `PnlChart` <2-snapshot empty state, data passthrough, `ReferenceLine y=10000`, tooltip ISO-time branch | component (recharts stubbed) | `npx vitest run src/components/portfolio/PnlChart.test.tsx` | ❌ Wave 1 |
| TEST-06 | `PortfolioHeatmap` empty state, cell-data mapping incl. `Math.max(mv, 0.01)`, legend; `TreemapCell` colour + both label thresholds; `HeatmapTooltip` active/inactive + up/down class | component (recharts stubbed) + unit | `npx vitest run src/components/portfolio/PortfolioHeatmap.test.tsx` | ❌ Wave 1 |
| TEST-07 | `TickerTape` waiting state, duplicate render (×2), alphabetical sort, direction arrows/colours, price + percent formatting | component (provider) | `npx vitest run src/components/TickerTape.test.tsx` | ❌ Wave 1 |
| TEST-08 | `TradeBar` submit matrix (8 rows above) | component (pure prop + user-event) | `npx vitest run src/components/trade/TradeBar.test.tsx` | ❌ Wave 1 |
| TEST-09 | `Sparkline` <2-point placeholder, up/down/flat stroke, data passthrough | component (recharts stubbed) | `npx vitest run src/components/watchlist/Sparkline.test.tsx` | ❌ Wave 1 |
| TEST-10 | `PriceStreamContext` status transitions, malformed-JSON tolerance, history accumulation, **>264-tick regression**, 480 cap, provider-guard throw, `source.close()` on unmount | context/integration | `npx vitest run src/context/PriceStreamContext.test.tsx` | ❌ Wave 1 |
| TEST-11 | `usePortfolio` initial load, poll via `pollIntervalMs`, `executeTrade` success/`ApiError`/generic-error, `tradePending` lifecycle | hook (api mocked) | `npx vitest run src/hooks/usePortfolio.test.ts` | ❌ Wave 1 |
| TEST-12 | `usePortfolioHistory` `getPortfolioHistory(200)`, `refreshKey` re-fetch, failure retains last-known series, interval cleanup | hook (api mocked) | `npx vitest run src/hooks/usePortfolioHistory.test.ts` | ❌ Wave 1 |
| TEST-13 | `useWatchlist` load + mapping, add normalization + dedupe, remove, `ApiError` vs generic on both actions, `actionError` reset | hook (api mocked) | `npx vitest run src/hooks/useWatchlist.test.ts` | ❌ Wave 1 |
| QUAL-02 (Phase 4) | Whole frontend suite green | suite | `cd frontend && npm test` | ✅ exists (5 files today) |

### Sampling Rate

- **Per task commit:** `cd frontend && npx vitest run <the file just written>` (each spike file ran in 1.4–2.1s)
- **Per wave merge:** `cd frontend && npm test` **and** `cd frontend && npx tsc --noEmit`
- **Phase gate:** `npm test` → 0 failures across all 18 files, `npx tsc --noEmit` → exit 0, before `/gsd:verify-work`

### Wave 0 Gaps

- [ ] `frontend/src/test/rechartsStubs.tsx` — shared recharts stand-ins + `tooltipProbe`; blocks TEST-01, TEST-05, TEST-06, TEST-09
- [ ] `frontend/src/components/portfolio/PortfolioHeatmap.tsx` — add `export` to `TreemapCell` and `HeatmapTooltip` (D-02); blocks TEST-06

No framework install and no `vitest.config.ts` / `setup.ts` change is needed — both already support everything this phase
does (verified by running 34 spike assertions against the unmodified config).

## Security Domain

`security_enforcement` is not set in `.planning/config.json`, so it is treated as enabled. This phase adds test files
only; it introduces no runtime code path, no network surface, no user input handling, and no data persistence.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | Project is single-user, localhost-only, no auth by design (PLAN.md §3) — unchanged by this phase |
| V3 Session Management | no | No sessions exist |
| V4 Access Control | no | No authorization layer exists |
| V5 Input Validation | no (indirectly reinforced) | No new input paths. Tests *assert* existing client-side normalization (`useWatchlist` uppercases/trims; `TradeBar` uppercases) — but the authoritative validation stays server-side in `app/schemas.normalize_ticker` and `execute_trade`, unchanged |
| V6 Cryptography | no | None used or added |
| V14 Configuration (supply chain) | yes | Zero new dependencies — the strongest available control. `package.json`/`package-lock.json` must remain byte-identical through this phase |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Malicious/typosquatted test dependency | Tampering | No new dependencies added; lockfile unchanged (see Package Legitimacy Audit) |
| Test-only code leaking into the production bundle | Tampering / Information disclosure | `rechartsStubs.tsx` lives under `src/test/` and is imported only by `.test.tsx` files, so Next's tree-shaking never reaches it from `app/page.tsx`. **Verify** `npm run build` output does not grow — and never import anything from `src/test/` in production code |
| Mock masking a real regression (false confidence) | Repudiation | Recharts is stubbed *only* in the 4 chart files; the real library still renders in `WatchlistRow.test.tsx`, and Playwright E2E (`test/tests/05-visualization.spec.ts`) exercises real charts in a real browser |
| Secrets in test fixtures | Information disclosure | All fixtures are synthetic tickers/prices; no `.env`, no API keys touched (`LLM_MOCK`/`OPENROUTER_API_KEY` are backend-only) |

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | Testing `TreemapCell` via a direct `render(<svg><TreemapCell …/></svg>)` after exporting it behaves identically to my verified equivalent (rendering `content.type` with explicit props) | Code Examples / D-02 | Low — I verified the rendering path and the SVG-namespace requirement, but did not edit `PortfolioHeatmap.tsx` to add the export during research (production edits are out of scope for a researcher). The export itself is a one-keyword change. |
| A2 | `next build` inside the Docker frontend stage type-checks `.test.tsx` files and would fail on a type error there | Pitfall 1 | Medium — inferred from `tsconfig.json`'s `include` globs plus the absence of `typescript.ignoreBuildErrors` in `next.config.js`. I verified `npx tsc --noEmit` catches the error (exit 2), but did not run a full `next build` (slow, and Phase 4 owns that). Mitigation is the same either way: gate on `npx tsc --noEmit`. |
| A3 | Real timers with a short `pollIntervalMs` will stay non-flaky in CI as well as locally | Pattern 3 | Low — verified locally (hook suite 406ms). If flake appears, switch that one test to `vi.useFakeTimers()`; D-01 leaves this to discretion. |
| A4 | React 19's `ReactElement<P = unknown>` (rather than an `@types/react` quirk) is the root cause of TS2698 | Pitfall 1 / State of the Art | Very low — the error and the fix were both verified empirically; only the *explanation* is from training knowledge. The fix is what matters. |

## Open Questions (RESOLVED)

1. **RESOLVED — Should `PriceStreamContext.test.tsx` also assert `source.close()` on unmount?**
   - What we know: the effect returns `() => source.close()` and `MockEventSource.close()` sets `readyState = CLOSED`.
   - What's unclear: nothing blocking — `MockEventSource` exposes everything needed
     (`unmount(); expect(MockEventSource.latest().readyState).toBe(MockEventSource.CLOSED)`).
   - Recommendation: include it. D-03's rigor bar implies covering the cleanup path, and it costs three lines.
   - Resolution: implemented verbatim in `03-04-PLAN.md` Task 1.

2. **RESOLVED — How exhaustively should `TickerTape`'s formatting be asserted given the ×2 duplication?**
   - What we know: `getAllByText(...)` works and `toHaveLength(2)` is a meaningful assertion about the marquee contract.
   - What's unclear: whether asserting arrow glyphs (`▲`/`▼`/`·`) per direction is over-testing.
   - Recommendation: assert the duplication contract once explicitly, then scope remaining assertions to the first half
     of `.marquee-track` — this keeps direction/colour coverage without doubling every expectation.
   - Resolution: implemented verbatim in `03-06-PLAN.md` Task 1.

3. **RESOLVED — Does the phase want a coverage threshold added to `vitest.config.ts`?**
   - What we know: `.planning/codebase/TESTING.md` flags "no coverage threshold enforcement" as a gap; no requirement
     (TEST-01…13, QUAL-02) asks for one, and `@vitest/coverage-v8` is **not** installed.
   - What's unclear: whether the milestone's "demonstrably solid" Core Value implies gating.
   - Recommendation: **do not add it.** It would require a new dependency (contradicting the zero-install property and
     this phase's strongest supply-chain control) and is not in any requirement. Note it as a follow-up instead.
   - Resolution: no plan modifies `vitest.config.ts` or adds `@vitest/coverage-v8` — honored as a deferred follow-up.

## Sources

### Primary (HIGH confidence)
- **Live execution in this repository, 2026-07-30** — five throwaway spike files (`__spike_recharts`, `__spike_context_hooks`,
  `__spike_simple`, `__spike_svg`, `__spike_types`/`__spike_shared`) written under `frontend/src/test/`, run with
  `npx vitest run`, type-checked with `npx tsc --noEmit`, then deleted. 34 assertions across all 13 target modules.
  Working tree verified clean afterwards (`git status --short` shows only pre-existing changes).
- Repo source read directly: `frontend/src/context/PriceStreamContext.tsx`, `components/chart/MainChart.tsx`,
  `components/portfolio/{PnlChart,PortfolioHeatmap,PositionsTable.test}.tsx`, `components/watchlist/{Sparkline,WatchlistRow,WatchlistRow.test,WatchlistPanel.test}.tsx`,
  `components/{ConnectionDot,Header,TickerTape}.tsx`, `components/trade/TradeBar.tsx`,
  `components/chat/{ChatMessageBubble,ChatPanel.test,types}.tsx`, `hooks/{usePortfolio,usePortfolioHistory,useWatchlist,usePriceFlash.test}.ts`,
  `lib/{api,format,colors}.ts`, `types/api.ts`, `test/{setup,mockEventSource}.ts`, `vitest.config.ts`, `tsconfig.json`,
  `next.config.js`, `package.json`, root `Dockerfile`.
- Installed type definitions read on disk: `node_modules/vitest/dist/chunks/mocker.*.d.ts` —
  `MockFactoryWithHelper<M = unknown> = (importOriginal) => Promisable<Partial<M>>`, confirming the string-path
  `vi.mock` overload places **no** type constraint tying the factory to the real `recharts` module shape.

### Secondary (MEDIUM confidence)
- [Vitest API — `vi.mock` / `vi.hoisted`](https://vitest.dev/api/vi.html) — "The call to `vi.mock` is hoisted…
  it will always be executed before all imports"; "you cannot use any variables inside the factory that are defined
  outside the factory"; `vi.hoisted` as the sanctioned workaround. [CITED]
- Recharts + jsdom layout limitation, corroborated across multiple long-lived issues:
  [#2268](https://github.com/recharts/recharts/issues/2268), [#2166](https://github.com/recharts/recharts/issues/2166),
  [#727](https://github.com/recharts/recharts/issues/727), [#4586](https://github.com/recharts/recharts/issues/4586),
  [#6716](https://github.com/recharts/recharts/issues/6716) — supports D-01's premise (0×0 container in jsdom).
- `.planning/codebase/TESTING.md`, `.planning/codebase/CONVENTIONS.md` — repo conventions. **Partially stale**
  (see Pitfall 4); superseded by live verification where they conflict.

### Tertiary (LOW confidence)
- None. Every recommendation above was either executed in this repo or cited to official documentation.

**Note on unavailable tooling:** Context7 MCP tools were not exposed to this agent and the `ctx7` CLI is not installed
(`command -v ctx7` → not found). I did **not** use `npx --yes` to auto-download it. Documentation lookups fell back to
`WebFetch` against `vitest.dev`, and — more importantly — every library behaviour that mattered was verified by executing
the installed versions directly rather than by reading docs about them.

## Metadata

**Confidence breakdown:**
- Standard stack: **HIGH** — zero new packages; every version read off disk from resolved `node_modules`
- Architecture / mock shapes: **HIGH** — the recharts stub set, the shared-module dynamic-import factory, the
  `tooltipProbe` forwarding trick, and all three test archetypes were executed and passed
- Regression test (TEST-10): **HIGH** — 264 + 36 ticks with `Object.preventExtensions()` passed live; the 480-point
  sliding-window cap was verified with exact boundary values
- Pitfalls: **HIGH** — 7 of 9 were reproduced live (TS2698, ×2 duplication, SVG namespace warnings, U+2212, double
  `$10,000.00`, `toHaveValue(null)`, provider-guard throw); Pitfall 4 verified by reading files; Pitfall 9 verified
  on the non-zero path
- `next build` type-check impact (A2): **MEDIUM** — `tsc` behaviour verified, full `next build` not run

**Research date:** 2026-07-30
**Valid until:** 2026-08-29 (30 days — stable stack, all dependencies pinned by a committed lockfile; nothing here
depends on a fast-moving external service)
