---
phase: 03-frontend-test-coverage
reviewed: 2026-07-30T00:00:00Z
depth: standard
files_reviewed: 15
files_reviewed_list:
  - frontend/src/components/ConnectionDot.test.tsx
  - frontend/src/components/Header.test.tsx
  - frontend/src/components/TickerTape.test.tsx
  - frontend/src/components/chart/MainChart.test.tsx
  - frontend/src/components/chat/ChatMessageBubble.test.tsx
  - frontend/src/components/portfolio/PnlChart.test.tsx
  - frontend/src/components/portfolio/PortfolioHeatmap.test.tsx
  - frontend/src/components/portfolio/PortfolioHeatmap.tsx
  - frontend/src/components/trade/TradeBar.test.tsx
  - frontend/src/components/watchlist/Sparkline.test.tsx
  - frontend/src/context/PriceStreamContext.test.tsx
  - frontend/src/hooks/usePortfolio.test.ts
  - frontend/src/hooks/usePortfolioHistory.test.ts
  - frontend/src/hooks/useWatchlist.test.ts
  - frontend/src/test/rechartsStubs.tsx
findings:
  critical: 0
  warning: 2
  info: 3
  total: 5
status: issues_found
---

# Phase 03: Code Review Report

**Reviewed:** 2026-07-30T00:00:00Z
**Depth:** standard
**Files Reviewed:** 15
**Status:** issues_found

## Summary

This phase adds a large batch of frontend component/hook unit tests plus one production file (`PortfolioHeatmap.tsx`, which also exports `TreemapCell`/`HeatmapTooltip` for direct testing). To go beyond pattern-matching, every test file was cross-referenced against the production module it exercises (`ConnectionDot.tsx`, `Header.tsx`, `TickerTape.tsx`, `MainChart.tsx`, `ChatMessageBubble.tsx`, `PnlChart.tsx`, `Sparkline.tsx`, `TradeBar.tsx`, `PriceStreamContext.tsx`, `usePortfolio.ts`, `usePortfolioHistory.ts`, `useWatchlist.ts`, `lib/api.ts`, `lib/format.ts`, `lib/colors.ts`) to verify assertions actually match implementation behavior rather than merely mirroring it. All 134 tests in this file set were also executed (`vitest run`) and pass cleanly with no `console.log`/`debugger`/`TODO`/`.only`/`.skip` artifacts found.

The suite is well-constructed: boundary values (pixel thresholds in `TreemapCell`, the 480-point history cap, the `<2`-point chart thresholds) are pinned exactly at and one unit past their edges, and a real regression (the non-extensible-array bug in `PriceStreamContext`) is reproduced faithfully with `Object.preventExtensions`. No critical bugs, security issues, or hardcoded secrets were found in the reviewed files.

Two maintainability concerns and three test-coverage gaps are worth addressing before calling this phase fully hardened; none are blocking.

## Warnings

### WR-01: TradeBar test re-derives the component's prop shape by hand instead of from the type system

**File:** `frontend/src/components/trade/TradeBar.test.tsx:12-19`
**Issue:** `TradeBarTestProps` is manually duplicated to avoid exporting `TradeBarProps` from `TradeBar.tsx` (per the file's own D-04 comment). This achieves the "don't touch production for test convenience" goal, but it also throws away all compile-time protection against prop-shape drift: if `TradeBar.tsx`'s inline props type ever changes (a field renamed, a new required prop added), this hand-copied interface will silently continue to compile and the test will keep passing against a stale contract, right up until the mismatch causes a real runtime failure in production.

A structurally-equivalent type can be derived from the component itself without exporting anything new:
```ts
import type { ComponentProps } from "react";
import { TradeBar } from "./TradeBar";

type TradeBarTestProps = ComponentProps<typeof TradeBar>;
```
This keeps the "no production export added for tests" property (D-04) while eliminating the drift risk entirely -- the test file now fails to compile the moment the real prop shape changes, which is what the interface was trying to protect against in the first place.

**Fix:** Replace the hand-copied `TradeBarTestProps` interface with `ComponentProps<typeof TradeBar>` as shown above.

### WR-02: The `api` mock factory (including the entire `ApiError` re-implementation) is copy-pasted verbatim across three hook test files

**File:** `frontend/src/hooks/usePortfolio.test.ts:12-30`, `frontend/src/hooks/usePortfolioHistory.test.ts:10-28`, `frontend/src/hooks/useWatchlist.test.ts:11-29`
**Issue:** All three files declare an identical `vi.mock("@/lib/api", () => ({ api: {...7 methods}, ApiError: class ApiError extends Error {...} }))` block. Each comment explains *why* a real `ApiError` class (not a plain stub) is required for the `instanceof` check the hooks perform -- but that rationale doesn't require the whole factory to be duplicated three times. Because `vi.mock` factories are hoisted and cannot close over outer-scope bindings, this is a real constraint, but it can still be centralized behind a shared helper that each file calls from inside its own (still-required) inline `vi.mock` call, e.g. a `frontend/src/test/mockApi.ts` exporting a `createApiMock()` function returning the object literal, imported and invoked inside each file's factory. As written, every future `api` method addition/rename must be manually kept in sync across three files with no compiler check tying them together -- exactly the kind of drift this review is meant to catch.

**Fix:** Extract the shared `{ api: {...}, ApiError: class {...} }` object into a single exported factory function (e.g. `frontend/src/test/mockApi.ts`), and call it from each file's `vi.mock("@/lib/api", () => createApiMock())`.

## Info

### IN-01: ChatMessageBubble.test.tsx never exercises the optional-field fallback branches on trade results

**File:** `frontend/src/components/chat/ChatMessageBubble.test.tsx`
**Issue:** `ChatTradeResult.side` and `.quantity` are typed as optional in `frontend/src/types/api.ts` (`side?: TradeSide; quantity?: number;`), and `ChatMessageBubble.tsx` has explicit fallback rendering for both (`t.side ?? "trade"`, `t.quantity ?? ""`). No test in this file supplies a trade result missing `side` or `quantity`, so those two fallback expressions are dead code from the test suite's perspective. Likewise, a failed trade with `error: null` (a value the `ActionStatus`/`error: string | null` contract explicitly allows) is untested -- only the watchlist-change equivalent (`falls back to 'failed' when a rejected watchlist change carries no reason`) has coverage; the analogous trade case does not.
**Fix:** Add cases such as:
```ts
it("falls back to the generic 'trade' label when a trade result carries no side", () => {
  const { container } = render(
    <ChatMessageBubble
      message={makeMessage({
        trades: [{ ticker: "AAPL", quantity: undefined, price: null, status: "executed", error: null }],
      })}
    />
  );
  expect(container.querySelector("li")!.textContent).toContain("trade");
});
```
plus an equivalent for a failed trade with `error: null`.

### IN-02: MainChart's trend calculation uses a falsy check (`!first || !last`) rather than a null check, and the test suite never exercises the boundary that distinguishes them

**File:** `frontend/src/components/chart/MainChart.test.tsx` (production logic at `frontend/src/components/chart/MainChart.tsx:39`)
**Issue:** The file's own docstring stresses that the trend color's derivation from first-vs-last history (as opposed to the SSE `direction` field) is important enough to assert independently. However, `trend = !first || !last || first === last ? "flat" : ...` treats a price of exactly `0` identically to "no price yet" -- a real (if unlikely) tick sequence like `tick(0, 1); tick(5, 2)` would report "flat" (blue) instead of "up" (green), because `!first` is `true` when `first === 0`. No test in this file distinguishes "no data" from "a zero-valued first price," so this latent bug is not currently protected against by the suite that explicitly calls out ownership of this exact logic path.
**Fix:** In production this should be `first == null || last == null` instead of `!first || !last`; from the test side, add a case pinning current (or corrected) behavior explicitly:
```ts
it("does not conflate a $0 first tick with 'no data yet'", () => {
  renderChart("AAPL");
  tick(0, 1);
  tick(5, 2);
  expect(screen.getByTestId("area")).toHaveAttribute("data-stroke", "#3fb950"); // up
});
```

### IN-03: `usePortfolioHistory.test.ts`'s unmount-interval test couples to the alignment of `mock.calls`/`mock.results` array indices

**File:** `frontend/src/hooks/usePortfolioHistory.test.ts:101-120`
**Issue:** The test locates the hook's own `setInterval` call by `findIndex` on `setSpy.mock.calls`, then reads `setSpy.mock.results[hookCallIndex]?.value` assuming the two arrays are index-aligned. This is true for Vitest's current spy implementation, but it is an implementation detail of the mocking library rather than a documented public contract, so the test is more brittle than it needs to be for what it's verifying (that `clearInterval` was called with the hook's specific interval id on unmount).
**Fix:** Consider tagging the return value at the source instead of inferring alignment, e.g. spy on `clearInterval` only and assert it was called at all after filtering out calls attributable to Testing Library's own polling (by checking the call happens only post-unmount and exactly once for this hook), or expose a way to capture the id directly via `setSpy.mockImplementation` capturing the id at call time in a local variable keyed by delay. Not blocking, but worth hardening if Vitest's mock bookkeeping ever changes.

---

_Reviewed: 2026-07-30T00:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
