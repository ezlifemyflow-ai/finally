# Phase 3: Frontend Test Coverage - Pattern Map

**Mapped:** 2026-07-30
**Files analyzed:** 15 (14 new, 1 modified)
**Analogs found:** 15 / 15 (5 exact, 9 role-match, 1 partial)

Every file in this phase is a test file or a test fixture. The codebase already contains a working
template for all three test archetypes, so no file in this phase is without an analog. The single
net-new artifact (`rechartsStubs.tsx`) has a direct structural precedent in `mockEventSource.ts`.

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `frontend/src/test/rechartsStubs.tsx` | test-fixture (utility) | transform (props -> stub DOM) | `frontend/src/test/mockEventSource.ts` | role-match |
| `frontend/src/components/ConnectionDot.test.tsx` | test (component) | transform (props -> DOM) | `frontend/src/components/portfolio/PositionsTable.test.tsx` | exact |
| `frontend/src/components/chat/ChatMessageBubble.test.tsx` | test (component) | transform (props -> DOM) | `frontend/src/components/portfolio/PositionsTable.test.tsx` | exact |
| `frontend/src/components/trade/TradeBar.test.tsx` | test (component) | event-driven (user input -> callback) | `frontend/src/components/watchlist/WatchlistPanel.test.tsx` | exact |
| `frontend/src/components/Header.test.tsx` | test (component) | streaming (SSE via context) | `frontend/src/components/watchlist/WatchlistRow.test.tsx` | exact |
| `frontend/src/components/TickerTape.test.tsx` | test (component) | streaming (SSE via context) | `frontend/src/components/watchlist/WatchlistRow.test.tsx` | exact |
| `frontend/src/components/chart/MainChart.test.tsx` | test (component) | streaming (SSE) + stubbed recharts | `frontend/src/components/watchlist/WatchlistRow.test.tsx` + new `rechartsStubs` | role-match |
| `frontend/src/components/portfolio/PnlChart.test.tsx` | test (component) | transform (props -> stubbed chart) | `frontend/src/components/portfolio/PositionsTable.test.tsx` + new `rechartsStubs` | role-match |
| `frontend/src/components/portfolio/PortfolioHeatmap.test.tsx` | test (component + unit) | transform (props -> stubbed treemap) | `frontend/src/components/portfolio/PositionsTable.test.tsx` + new `rechartsStubs` | role-match |
| `frontend/src/components/watchlist/Sparkline.test.tsx` | test (component) | transform (props -> stubbed chart) | `frontend/src/components/portfolio/PositionsTable.test.tsx` + new `rechartsStubs` | role-match |
| `frontend/src/context/PriceStreamContext.test.tsx` | test (context/provider) | streaming (SSE, pub-sub) | `frontend/src/components/watchlist/WatchlistRow.test.tsx` + `frontend/src/hooks/usePriceFlash.test.ts` | role-match |
| `frontend/src/hooks/usePortfolio.test.ts` | test (hook) | request-response (REST + poll) | `frontend/src/hooks/usePriceFlash.test.ts` + `frontend/src/components/chat/ChatPanel.test.tsx` | role-match |
| `frontend/src/hooks/usePortfolioHistory.test.ts` | test (hook) | request-response (REST + poll) | `frontend/src/hooks/usePriceFlash.test.ts` + `frontend/src/components/chat/ChatPanel.test.tsx` | role-match |
| `frontend/src/hooks/useWatchlist.test.ts` | test (hook) | request-response (REST + CRUD) | `frontend/src/hooks/usePriceFlash.test.ts` + `frontend/src/components/chat/ChatPanel.test.tsx` | role-match |
| `frontend/src/components/portfolio/PortfolioHeatmap.tsx` **(MODIFY)** | component | transform | itself (add `export` keyword only) | partial |

**Archetype grouping** (drives the per-file sections below):

| Archetype | Canonical analog | Files |
|-----------|------------------|-------|
| A. Context-driven component | `WatchlistRow.test.tsx` | Header, TickerTape, MainChart, PriceStreamContext |
| B. Module-mocked hook | `ChatPanel.test.tsx` (mock shape) + `usePriceFlash.test.ts` (renderHook shape) | usePortfolio, usePortfolioHistory, useWatchlist |
| C. Pure-prop component | `PositionsTable.test.tsx` | ConnectionDot, ChatMessageBubble, TradeBar, PnlChart, Sparkline, PortfolioHeatmap |
| D. Test fixture module | `mockEventSource.ts` | rechartsStubs.tsx |

---

## Shared Patterns

These apply to **every** file in this phase. Copy them first; the per-file sections only note deltas.

### Explicit vitest imports (do NOT rely on `globals: true`)

**Source:** `frontend/src/components/watchlist/WatchlistRow.test.tsx:1-5`
**Apply to:** all 14 test files

```tsx
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PriceStreamProvider } from "@/context/PriceStreamContext";
import { installMockEventSource, MockEventSource } from "@/test/mockEventSource";
import { WatchlistRow } from "./WatchlistRow";
```

`vitest.config.ts` sets `globals: true`, but every existing test file still imports
`describe`/`it`/`expect`/`vi` explicitly. Match this — do not use bare globals.

**Import order convention** (observed in 4 of 5 existing files): `@testing-library/react` ->
`@testing-library/user-event` -> `vitest` -> `@/...` alias imports -> relative `./Sibling` import last.
Per CLAUDE.md, use `@/` for anything cross-directory and `./` only for the same-directory subject.

### Typed literal fixtures at module scope (never ad-hoc untyped objects)

**Source:** `frontend/src/components/portfolio/PositionsTable.test.tsx:6-26`
**Apply to:** every file needing `Position` / `ChatMessage` / `PortfolioSnapshot` / `PriceUpdate` data

```tsx
import type { Position } from "@/types/api";

const winner: Position = {
  ticker: "AAPL",
  quantity: 10,
  avg_cost: 150,
  current_price: 190,
  has_live_price: true,
  market_value: 1900,
  unrealized_pnl: 400,
  pnl_percent: 26.67,
};

const loser: Position = {
  ticker: "TSLA",
  quantity: 5,
  avg_cost: 300,
  current_price: 250,
  has_live_price: true,
  market_value: 1250,
  unrealized_pnl: -250,
  pnl_percent: -16.67,
};
```

The explicit `: Position` annotation is load-bearing under `strict` — it makes contract drift a
build error rather than a silent test pass. Reuse these exact `winner`/`loser` numbers where a
position fixture is needed (`PortfolioHeatmap`, `Header`), so assertions line up with the values
already documented in RESEARCH.md (`size: 1900`, `pnlPercent: 26.67`, `pnlAbsolute: 400`).

### Factory function for parameterized fixtures

**Source:** `frontend/src/hooks/usePriceFlash.test.ts:6-16` and `frontend/src/components/watchlist/WatchlistPanel.test.tsx:9-20`

```tsx
function makeUpdate(price: number, direction: PriceUpdate["direction"]): PriceUpdate {
  return {
    ticker: "AAPL",
    price,
    previous_price: price - 1,
    timestamp: Date.now() / 1000,
    change: 1,
    change_percent: 1,
    direction,
  };
}
```

```tsx
function makeWatchlist(overrides: Partial<ReturnType<typeof useWatchlist>> = {}): ReturnType<typeof useWatchlist> {
  return {
    tickers: ["AAPL", "GOOGL"],
    loading: false,
    error: null,
    addTicker: vi.fn().mockResolvedValue(true),
    removeTicker: vi.fn().mockResolvedValue(true),
    refresh: vi.fn().mockResolvedValue(undefined),
    actionError: null,
    ...overrides,
  };
}
```

Note the `Partial<...> = {}` overrides parameter plus spread-last — copy this shape for any
fixture with more than two variants (`ChatMessage` in `ChatMessageBubble.test.tsx`,
`PortfolioSnapshot` in `PnlChart.test.tsx`, `TradeBar` props).

### Local `renderX()` helper wrapping the subject

**Source:** `frontend/src/components/watchlist/WatchlistRow.test.tsx:7-17`, `ChatPanel.test.tsx:18-27`, `WatchlistPanel.test.tsx:22-28`

```tsx
function renderRow() {
  return render(
    <PriceStreamProvider>
      <table>
        <tbody>
          <WatchlistRow ticker="AAPL" selected={false} onSelect={vi.fn()} onRemove={vi.fn()} />
        </tbody>
      </table>
    </PriceStreamProvider>
  );
}
```

Every existing test file defines a module-level `renderX()` helper that supplies required props
and any DOM/context wrapper, then calls it inside each `it`. Do the same in all 14 files —
`return render(...)` so callers can destructure `unmount` (needed by the
`PriceStreamContext` cleanup test).

### Class assertions use `.className).toContain(...)`, not `toHaveClass`

**Source:** `frontend/src/components/portfolio/PositionsTable.test.tsx:34-46`, `WatchlistRow.test.tsx:55-56`

```tsx
const pnlCell = screen.getByText("+$400.00");
expect(pnlCell.className).toContain("text-signal-up");
```

```tsx
const priceCell = await screen.findByText("$195.00");
expect(priceCell.className).toContain("animate-flash-up");
```

Assert on Tailwind **theme tokens** (`text-signal-up`, `bg-signal-down`, `animate-flash-up`), never
raw hex — except `pnlToFill`'s return value and the recharts stub `data-stroke` attributes, which
are genuinely hex strings.

### Money and sign assertions use the exact rendered glyph

**Source:** `frontend/src/components/portfolio/PositionsTable.test.tsx:41-45`

```tsx
it("renders a losing position in red with a − sign", () => {
  render(<PositionsTable positions={[loser]} />);
  const pnlCell = screen.getByText("−$250.00");
  expect(pnlCell.className).toContain("text-signal-down");
  expect(screen.getByText("−16.67%")).toBeInTheDocument();
});
```

That is U+2212 MINUS SIGN, not an ASCII hyphen — this file is the precedent for RESEARCH.md
Pitfall 5. Copy the character from `@/lib/format` or from this file; never retype it.

### `describe` / `it` naming

**Source:** all five existing files

- `describe("PositionsTable")` — bare subject name, or a scoped variant when the file covers one
  behavior area: `describe("WatchlistRow price flash")`.
- `it("...")` names are full lowercase behavioral sentences, frequently carrying the *rationale* in
  parentheses: `it("does not flash on the very first observed price (no prior baseline to compare)")`.
  Match this depth (D-03) — no `it("renders")` smoke names.

### No manual cleanup, no snapshots

No existing file calls `cleanup()` (RTL auto-cleanup is active) and there are zero
`toMatchSnapshot` calls in the repo. `afterEach` appears **only** to undo global stubs
(`vi.unstubAllGlobals()`).

---

## Pattern Assignments

### Archetype D — `frontend/src/test/rechartsStubs.tsx` (test-fixture, transform)

**Analog:** `frontend/src/test/mockEventSource.ts` (role-match — same directory, same purpose class:
a hand-written stand-in for an untestable-in-jsdom dependency, exported for use by multiple suites)

**Build this first — it blocks TEST-01, TEST-05, TEST-06, TEST-09 (Wave 0 gap).**

**Module docstring pattern** (`mockEventSource.ts:3-8`):

```ts
/**
 * A minimal EventSource stand-in for jsdom (which has no native
 * implementation). Tests grab the most recently constructed instance and
 * call `.emit(data)` / `.emitError()` to simulate server pushes, exercising
 * the exact `onmessage`/`onerror`/`onopen` wiring `PriceStreamContext` uses.
 */
```

Copy this rationale-comment style: state *why the stand-in exists* (jsdom gives recharts a 0x0
layout) and *how tests drive it* (`tooltipProbe`). Per CLAUDE.md, rationale over restatement.

**Mutable module-level test handle pattern** (`mockEventSource.ts:13`, `45-53`):

```ts
static instances: MockEventSource[] = [];

static reset() {
  MockEventSource.instances = [];
}

static latest(): MockEventSource {
  const instance = MockEventSource.instances[MockEventSource.instances.length - 1];
  if (!instance) throw new Error("No MockEventSource has been constructed yet");
  return instance;
}
```

Note the `noUncheckedIndexedAccess` guard on the index access — the `if (!instance) throw` is
required by tsconfig, not optional politeness. `tooltipProbe` in `rechartsStubs.tsx` is the same
idea (module-level mutable handle the test writes before rendering); reset it in `beforeEach` the
way `installMockEventSource()` calls `MockEventSource.reset()`.

**Install/entry-point export** (`mockEventSource.ts:56-59`):

```ts
export function installMockEventSource() {
  MockEventSource.reset();
  vi.stubGlobal("EventSource", MockEventSource);
}
```

`rechartsStubs.tsx` has no global to stub, so its equivalent entry point is the plain
`export const rechartsStubs = { ... }` object consumed by the `vi.mock` factory. Full verified
stub body is in RESEARCH.md "Pattern 1" — use it as written, including
`content?: ReactElement<Record<string, unknown>>` (Pitfall 1) and `<svg>`/`<g>` roots (Pitfall 3).

---

### Archetype A — Context-driven components

Applies to: `Header.test.tsx` (TEST-04), `TickerTape.test.tsx` (TEST-07), `MainChart.test.tsx` (TEST-01),
`PriceStreamContext.test.tsx` (TEST-10).

**Analog:** `frontend/src/components/watchlist/WatchlistRow.test.tsx` (exact for Header/TickerTape;
role-match for MainChart which adds the recharts mock, and for PriceStreamContext which uses
`renderHook` instead of `render`)

**Imports + provider wrapper** (lines 1-17) — see Shared Patterns above.

**Global-stub lifecycle** (lines 20-21):

```tsx
describe("WatchlistRow price flash", () => {
  beforeEach(() => installMockEventSource());
  afterEach(() => vi.unstubAllGlobals());
```

This exact pair is mandatory in all four Archetype-A files. `installMockEventSource()` must run
**before** `render`, because `PriceStreamProvider`'s effect constructs `EventSource` on mount.

**Tick emission inside `act`** (lines 25-53) — the core pattern:

```tsx
renderRow();
const source = MockEventSource.latest();

act(() => {
  source.emit({
    AAPL: {
      ticker: "AAPL",
      price: 190,
      previous_price: 189,
      timestamp: 1,
      change: 1,
      change_percent: 0.5,
      direction: "flat",
    },
  });
});

act(() => {
  source.emit({
    AAPL: {
      ticker: "AAPL",
      price: 195,
      previous_price: 190,
      timestamp: 2,
      change: 5,
      change_percent: 2.6,
      direction: "up",
    },
  });
});

const priceCell = await screen.findByText("$195.00");
expect(priceCell.className).toContain("animate-flash-up");
```

Three things to copy exactly:
1. `MockEventSource.latest()` is grabbed **after** render, not before.
2. Each tick is its own `act(() => { ... })` block — one emit per `act`, never batched, so each
   state update flushes independently (this is what makes the flash/history sequencing observable).
3. The emit payload is the full SSE frame shape: `Record<ticker, PriceUpdate>` with all seven
   fields. Extract this into a `tick(price, t)` helper when a file needs many ticks (RESEARCH.md
   Pattern 2 shows the exact helper for the 264-tick test).

**Per-file deltas:**

| File | Delta from the analog |
|------|----------------------|
| `Header.test.tsx` | Also drive `emitOpen()` / `emitError(MockEventSource.CONNECTING \| CLOSED)` for the connection dot (RESEARCH.md Pattern 4 table). Header embeds `TickerTape` -> **`getAllByText` only** (Pitfall 2). Null portfolio renders `$10,000.00` twice (Pitfall 6). Negative delta uses U+2212 and needs `{ selector: "span" }` (Pitfall 5). |
| `TickerTape.test.tsx` | Every ticker/price/percent appears exactly twice (marquee `renderItems("a")` + `("b")`) -> `getAllByText(...)` with `toHaveLength(2)` as an explicit contract assertion; scope order assertions with `within(...)` on `.marquee-track`. |
| `MainChart.test.tsx` | Adds `vi.mock("recharts", async () => (await import("@/test/rechartsStubs")).rechartsStubs)` at module top, plus `tooltipProbe.props = {}` reset in `beforeEach` alongside `installMockEventSource()`. |
| `PriceStreamContext.test.tsx` | Uses `renderHook(() => usePriceStream(), { wrapper: PriceStreamProvider })` (from `usePriceFlash.test.ts`) instead of `render`; keeps the identical `beforeEach`/`afterEach` global-stub pair; captures `unmount` from the return for the `source.close()` cleanup assertion. |

---

### Archetype B — Module-mocked hooks

Applies to: `usePortfolio.test.ts` (TEST-11), `usePortfolioHistory.test.ts` (TEST-12),
`useWatchlist.test.ts` (TEST-13).

**Analogs:** `frontend/src/components/chat/ChatPanel.test.tsx` (the `vi.mock("@/lib/api")` shape) +
`frontend/src/hooks/usePriceFlash.test.ts` (the `renderHook` shape). Composite role-match — no
single existing file does both.

**Module mock** — `ChatPanel.test.tsx:1-16`:

```tsx
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChatPanel } from "./ChatPanel";
import { api } from "@/lib/api";

vi.mock("@/lib/api", () => ({
  api: { chat: vi.fn() },
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status = 400) {
      super(message);
      this.status = status;
    }
  },
}));
```

Copy this verbatim, widening the `api` object to the symbols each hook actually calls
(`getPortfolio`, `trade`, `getPortfolioHistory`, `getWatchlist`, `addWatchlistTicker`,
`removeWatchlistTicker` — full list in RESEARCH.md Pattern 3). Two non-negotiables:

- `ApiError` **must stay a real class** — all three hooks branch on `err instanceof ApiError`, and a
  plain object silently exercises only the fallback branch.
- The factory must not close over outer-scope variables (Vitest hoists it). This analog is already
  compliant: the class is declared inline inside the factory.

**Mock reset in `beforeEach`** — `ChatPanel.test.tsx:30-32`:

```tsx
describe("ChatPanel", () => {
  beforeEach(() => {
    vi.mocked(api.chat).mockReset();
  });
```

Reset every mocked `api.*` fn used by the file. `vi.mocked(...)` (not a cast) is the repo's typed
accessor — used at lines 31, 41, 62, 82.

**Deferred-promise pattern for asserting in-flight state** — `ChatPanel.test.tsx:39-58`.
Directly reusable for `usePortfolio`'s `tradePending` lifecycle and every hook's `loading` flag:

```tsx
let resolveChat: (value: { message: string }) => void = () => {};
vi.mocked(api.chat).mockReturnValue(
  new Promise((resolve) => {
    resolveChat = resolve;
  })
);

renderPanel();
// ... assert the pending state is visible ...
expect(await screen.findByText("Thinking…")).toBeInTheDocument();

resolveChat({ message: "You're up 4% today." });

await waitFor(() => expect(screen.queryByText("Thinking…")).not.toBeInTheDocument());
```

**Rejection paths** — `ChatPanel.test.tsx:82`:

```tsx
vi.mocked(api.chat).mockRejectedValue(new Error("network down"));
```

Use `mockRejectedValue(new Error("boom"))` for the generic-fallback branch and
`mockRejectedValue(new ApiError("...", 400))` (via `const { ApiError } = await import("@/lib/api")`)
for the server-message branch. Assert both per hook (D-03).

**`renderHook` + `rerender` with typed `initialProps`** — `usePriceFlash.test.ts:24-37`:

```tsx
it("bumps the flash token and records the direction when the price actually changes", () => {
  const { result, rerender } = renderHook(({ update }) => usePriceFlash(update), {
    initialProps: { update: makeUpdate(100, "up") as PriceUpdate | undefined },
  });
  expect(result.current.token).toBe(0);

  rerender({ update: makeUpdate(101, "up") });
  expect(result.current.token).toBe(1);
  expect(result.current.direction).toBe("up");
```

This is the exact shape for `usePortfolioHistory`'s `refreshKey` re-fetch test — bump the key via
`rerender` and assert `api.getPortfolioHistory` was called again. Note the `as T | undefined`
annotation on `initialProps`: without it, TS infers the narrow first-value type and the `rerender`
call fails `tsc` — a strict-mode trap this analog already solved.

**Test seam (no fake timers)** — per RESEARCH.md Pattern 3, pass the interval explicitly:
`usePortfolio(50)` to observe polling, `usePortfolio(100000)` when asserting
`toHaveBeenCalledTimes(1)`. `useWatchlist()` has no interval (mount-only fetch).

**Async settling** — always `await waitFor(...)`, never a fixed `setTimeout`
(`ChatPanel.test.tsx:57` is the precedent).

---

### Archetype C — Pure-prop components

Applies to: `ConnectionDot.test.tsx` (TEST-03), `ChatMessageBubble.test.tsx` (TEST-02),
`TradeBar.test.tsx` (TEST-08), `PnlChart.test.tsx` (TEST-05), `Sparkline.test.tsx` (TEST-09),
`PortfolioHeatmap.test.tsx` (TEST-06).

**Analog:** `frontend/src/components/portfolio/PositionsTable.test.tsx` (exact for ConnectionDot /
ChatMessageBubble; role-match for the three recharts-stubbed files), plus
`frontend/src/components/watchlist/WatchlistPanel.test.tsx` for the interactive TradeBar.

**Whole-file shape** — `PositionsTable.test.tsx:1-4, 28-39`:

```tsx
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Position } from "@/types/api";
import { PositionsTable } from "./PositionsTable";

// ... typed fixtures at module scope (see Shared Patterns) ...

describe("PositionsTable", () => {
  it("shows an empty state with no positions", () => {
    render(<PositionsTable positions={[]} />);
    expect(screen.getByText(/No open positions/)).toBeInTheDocument();
  });

  it("renders a profitable position in green with a + sign", () => {
    render(<PositionsTable positions={[winner]} />);
    const pnlCell = screen.getByText("+$400.00");
    expect(pnlCell.className).toContain("text-signal-up");
    expect(screen.getByText("+26.67%")).toBeInTheDocument();
  });
```

Note: no `beforeEach`, no `afterEach`, `render(...)` inline in each `it` (no wrapper needed), and
**an empty-state test first**. Every Archetype-C subject here has an empty/degenerate state worth
leading with: `PnlChart` (<2 snapshots), `Sparkline` (<2 points -> "…" placeholder),
`PortfolioHeatmap` (`positions=[]`), `MainChart` (null ticker), `TradeBar` (empty quantity).

**Interaction pattern** — `WatchlistPanel.test.tsx:41-59` (the template for `TradeBar.test.tsx`):

```tsx
it("submits a new ticker via the add form", async () => {
  const watchlist = makeWatchlist();
  renderPanel(watchlist);
  const user = userEvent.setup();

  await user.type(screen.getByLabelText("Add ticker to watchlist"), "pypl");
  await user.click(screen.getByRole("button", { name: "Add" }));

  expect(watchlist.addTicker).toHaveBeenCalledWith("pypl");
});
```

Copy exactly: `const user = userEvent.setup()` **after** render, `getByLabelText` for inputs
(TradeBar wires `htmlFor`/`id`, so `getByLabelText("Ticker")` / `getByLabelText("Quantity")` work),
`getByRole("button", { name: ... })` for buttons, and a `toHaveBeenCalledWith(...)` assertion on the
`vi.fn()` prop — i.e. `expect(onTrade).toHaveBeenCalledWith("AAPL", 5, "buy")`.

**Callback-prop error surface** — `WatchlistPanel.test.tsx:62-65`:

```tsx
it("surfaces an action error from the watchlist hook", () => {
  renderPanel(makeWatchlist({ actionError: "Ticker not found" }));
  expect(screen.getByText("Ticker not found")).toBeInTheDocument();
});
```

Reuse for `TradeBar`'s `tradeError` prop (which also suppresses the `Filled:` line) and for
`ChatMessageBubble`'s `isError` branch.

**Regex vs exact matchers** — `PositionsTable.test.tsx:31` uses `getByText(/No open positions/)` for
prose and exact strings for formatted numbers (`"$150.00"`, `"+26.67%"`). Follow the same split.

**Per-file deltas:**

| File | Delta from the analog |
|------|----------------------|
| `ConnectionDot.test.tsx` | Query via `screen.getByRole("status")` + `toHaveAccessibleName("Market data connection: Live")`; class assertion on `.firstElementChild!.className` (note the `!` — `noUncheckedIndexedAccess`). Three statuses = three `it`s. |
| `ChatMessageBubble.test.tsx` | Fixture type is `ChatMessage` from `@/components/chat/types`; `ChatPanel.test.tsx:62-68` already shows the exact trade/action payload shape to reuse (`{ ticker, side, quantity, price, status, error }`). |
| `TradeBar.test.tsx` | Add `userEvent` (WatchlistPanel analog). Cleared numeric input asserts `toHaveValue(null)`, retained asserts `toHaveValue(3)` as a **number** (Pitfall 7). |
| `PnlChart.test.tsx` / `Sparkline.test.tsx` | Prepend `vi.mock("recharts", ...)`; assert on stub `data-*` attributes (`data-len`, `data-stroke`, `data-json`, `data-y`) instead of DOM text. |
| `PortfolioHeatmap.test.tsx` | Same recharts mock, **plus** direct unit tests of the newly-exported `TreemapCell`/`HeatmapTooltip`, each rendered inside an `<svg>` root (Pitfall 3): `render(<svg><TreemapCell ... /></svg>)`. Exact `pnlToFill` literals and threshold boundary pairs are in RESEARCH.md "Code Examples". |

---

### `frontend/src/components/portfolio/PortfolioHeatmap.tsx` (component — MODIFY, export-only)

**Analog:** the file itself; the convention source is CLAUDE.md § Naming ("named exports, never
default exports") and every sibling component. Partial match — this is a one-keyword edit with no
behavioral analog needed.

**Exact edit (D-02), two lines, nothing else in this file changes:**

- Line 26: `function TreemapCell({ x = 0, ... })` -> `export function TreemapCell({ x = 0, ... })`
- Line 63: `function HeatmapTooltip({ active, payload })` -> `export function HeatmapTooltip({ active, payload })`

Current line 26 and line 63 signatures for reference:

```tsx
function TreemapCell({ x = 0, y = 0, width = 0, height = 0, name, pnlPercent = 0 }: TreemapContentProps) {
```

```tsx
function HeatmapTooltip({ active, payload }: { active?: boolean; payload?: { payload: CellDatum }[] }) {
```

**Constraints on this edit:**
- Do **not** change signatures, defaults, or bodies (D-04 — no refactors for testability).
- Do **not** export `CellDatum` / `TreemapContentProps` unless the test needs the type; if it does,
  export the `interface` too rather than re-declaring it in the test file.
- The `HeatmapTooltip` `payload` type is `{ payload: CellDatum }[]` — the test fixture must nest
  (`[{ payload: { name, size, pnlPercent, pnlAbsolute } }]`), not flatten.

**Verification-relevant logic already in this file** (assert these, per D-02 / Pitfall 9):
- Line 27-28: `showLabel = width > 44 && height > 28`, `showPnl = width > 60 && height > 40`
- Line 54: P&L text fill `pnlPercent > 0 ? "#3fb950" : pnlPercent < 0 ? "#f85149" : "#8b93a7"`
- Line 89: `size: Math.max(p.market_value, 0.01)` — the zero-area clamp
- Line 71: tooltip class `d.pnlAbsolute >= 0 ? "text-signal-up" : "text-signal-down"` (note `>=`, so
  zero is "up")

---

## No Analog Found

None. All 15 files have at least a role-match analog in the existing suite.

The closest thing to a gap is `rechartsStubs.tsx`, whose *content* is net-new but whose *structure*
(a hand-written dependency stand-in living in `frontend/src/test/`, exported for reuse across
suites) is precisely `mockEventSource.ts`. The verified stub body is in RESEARCH.md Pattern 1 and
should be copied from there rather than re-derived.

## Metadata

**Analog search scope:** `frontend/src/**` (components, hooks, context, test fixtures), plus
`frontend/vitest.config.ts` and `frontend/src/test/setup.ts` for runner conventions.
**Files scanned:** 5 existing test files, 2 test-support modules, 1 production component (the modify
target), 2 signature greps across `frontend/src/hooks/` and `frontend/src/context/`.
**Existing test suite baseline:** 5 files / 17 tests / 0 failures.
**Project skills checked:** `.claude/skills/cerebras/SKILL.md` — LLM/LiteLLM only, not applicable to
this phase (no `rules/*.md`, no frontend skill, no `frontend/CLAUDE.md`).
**Pattern extraction date:** 2026-07-30
