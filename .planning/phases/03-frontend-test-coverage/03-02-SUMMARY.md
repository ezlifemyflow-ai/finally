---
phase: 03-frontend-test-coverage
plan: 02
subsystem: frontend-tests
tags: [testing, vitest, react-testing-library, frontend]

requires:
  - "frontend/src/components/ConnectionDot.tsx"
  - "frontend/src/components/chat/ChatMessageBubble.tsx"
  - "frontend/src/components/trade/TradeBar.tsx"
  - "frontend/src/lib/format.ts"
provides:
  - "TEST-02: ChatMessageBubble unit test coverage"
  - "TEST-03: ConnectionDot unit test coverage"
  - "TEST-08: TradeBar unit test coverage"
affects: []

tech-stack:
  added: []
  patterns:
    - "Archetype-C pure-prop component tests (PositionsTable.test.tsx shape): explicit vitest imports, no beforeEach, inline render per it"
    - "Fixture factory with Partial<T> = {} overrides spread last (makeMessage, renderBar)"
    - "Class assertions via .className).toContain(token), never toHaveClass"
    - "Local props-mirror interface in the test file instead of exporting a production props type"

key-files:
  created:
    - "frontend/src/components/ConnectionDot.test.tsx"
    - "frontend/src/components/chat/ChatMessageBubble.test.tsx"
    - "frontend/src/components/trade/TradeBar.test.tsx"
  modified: []

decisions:
  - "Mirrored TradeBarProps as a local TradeBarTestProps interface in the test file rather than exporting it from TradeBar.tsx, honoring D-04 (zero production edits outside PortfolioHeatmap.tsx this phase)"
  - "Asserted trade/watchlist action rows via container.querySelector('li').textContent rather than screen.getByText, because the JSX interpolation splits the rendered string across sibling text nodes"

metrics:
  duration: "~10 min"
  tasks: 3
  files-created: 3
  tests-added: 24
  completed: 2026-07-30
---

# Phase 3 Plan 02: Pure-Prop Component Test Coverage Summary

Added 24 multi-scenario Vitest/RTL tests across `ConnectionDot`, `ChatMessageBubble` and `TradeBar` — the three prop-only components needing no context wrapper or recharts stub — bringing the frontend suite from 17 to 41 passing tests with zero production source changes.

## What Was Built

### Task 1 — `frontend/src/components/ConnectionDot.test.tsx` (TEST-03) — commit `a989876`

4 tests. One per `ConnectionStatus` value asserting the `role="status"` accessible name
(`Market data connection: Live` / `Reconnecting` / `Offline`), the visible label text, and the
dot's Tailwind token (`bg-signal-up` / `bg-accent-yellow` + `animate-pulse-dot` / `bg-signal-down`).
A fourth structural test pins `aria-hidden` on the color dot so screen readers get the status once,
as text.

### Task 2 — `frontend/src/components/chat/ChatMessageBubble.test.tsx` (TEST-02) — commit `2bc83e4`

11 tests driven by a `makeMessage(overrides)` fixture factory. Covers user vs assistant alignment
(`justify-end` / `justify-start` plus the bubble tint), the `isError` border branch, executed trades
with a fill price (`buy 5 AAPL @ $190.50`, `✓`, `text-signal-up`), the `typeof t.price === "number"`
guard (an executed trade with `price: null` renders no `@` at all), failed trades
(`ZZZZ: Insufficient cash`, `✕`, `text-signal-down`), watchlist add (`Added PYPL to watchlist`, `+`,
`text-accent-blue`), watchlist remove (`Removed NFLX from watchlist`, U+2212 minus glyph), failed
watchlist changes with and without an error (the `?? "failed"` fallback), and the no-actions case
(`querySelectorAll("ul")` length 0).

### Task 3 — `frontend/src/components/trade/TradeBar.test.tsx` (TEST-08) — commit `ec8cfc4`

9 tests via a `renderBar(overrides)` helper that returns both the render result and the `onTrade`
mock. Covers the full `canSubmit` matrix (empty quantity, `"0"` quantity, `selectedTicker: null`
with an empty ticker field, `tradePending: true` — all disable both buttons), the happy paths
(`onTrade("AAPL", 5, "buy")` with a numeric quantity; a typed `"tsla"` overriding
`selectedTicker="AAPL"` and uppercasing to `onTrade("TSLA", 2, "sell")`), and both resolution paths
(success clears the numeric input to `toHaveValue(null)` and renders `Filled: buy 5 AAPL`; failure
retains `toHaveValue(5)` and renders no fill line). A final test pins the
`{!tradeError && lastResult}` suppression — with `tradeError` set, a successful submit still shows
no `Filled:` line.

## Key Implementation Detail

`TradeBarProps` is not exported from `TradeBar.tsx`, and D-04 forbids production edits for test
convenience. The test file declares a local `TradeBarTestProps` interface mirroring the four fields,
plus a `TradeBarOverrides` type that narrows `onTrade` to vitest's `Mock` so `toHaveBeenCalledWith`
type-checks under `strict`.

## Verification

| Check | Result |
|-------|--------|
| `npx vitest run` on the three new files | 3 files, 24 tests, 0 failures |
| `npx tsc --noEmit` | exit 0 |
| `npm test` (full frontend suite) | 8 files, 41 tests, 0 failures (17 baseline + 24 new) |
| `git status --porcelain` on all three subject components | no output — zero production edits |
| `grep -c "setTimeout\|toMatchSnapshot"` on TradeBar test | 0 |
| `frontend/package.json` / `package-lock.json` | unchanged (T-03-SC) |

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Installed frontend dependencies in the worktree**
- **Found during:** Task 1 verification
- **Issue:** The git worktree had no `frontend/node_modules` (gitignored, not carried over from the
  main checkout), so `npx vitest run` failed at startup with
  `Cannot find module '@vitejs/plugin-react'`.
- **Fix:** Ran `npm ci --no-audit --no-fund` in `frontend/` — a lockfile-only restore, no new package
  names introduced, so the package-legitimacy checkpoint carve-out does not apply. `package.json` and
  `package-lock.json` are byte-identical afterward (verified via clean `git status`).
- **Files modified:** none tracked (`node_modules/` is gitignored)
- **Commit:** n/a (no tracked change)

No other deviations — all three tasks executed exactly as written.

## Known Stubs

None. All three files are complete test coverage with real assertions; no placeholder or skipped
tests.

## Threat Flags

None. All fixtures are synthetic (AAPL, TSLA, PYPL, NFLX, ZZZZ); no `.env` read, no credentials, no
new network or file-access surface. Consistent with the plan's threat register (T-03-04, T-03-05,
T-03-SC all mitigated as planned).

## Self-Check: PASSED

- `frontend/src/components/ConnectionDot.test.tsx` — FOUND
- `frontend/src/components/chat/ChatMessageBubble.test.tsx` — FOUND
- `frontend/src/components/trade/TradeBar.test.tsx` — FOUND
- Commit `a989876` — FOUND
- Commit `2bc83e4` — FOUND
- Commit `ec8cfc4` — FOUND
