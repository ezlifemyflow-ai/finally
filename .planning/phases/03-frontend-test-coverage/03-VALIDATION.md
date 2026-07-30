---
phase: 3
slug: frontend-test-coverage
status: complete
nyquist_compliant: true
wave_0_complete: true
created: 2026-07-30
---

# Phase 3 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 2.1.9 + @testing-library/react 16.3.2 (jsdom 25.0.1) |
| **Config file** | `frontend/vitest.config.ts` (exists — jsdom, `globals: true`, `setupFiles: ["./src/test/setup.ts"]`, `css: false`, `@` → `./src` alias) |
| **Quick run command** | `cd frontend && npx vitest run <path/to/file.test.tsx>` |
| **Full suite command** | `cd frontend && npm test` (plus `cd frontend && npx tsc --noEmit` — extra gate, see below) |
| **Estimated runtime** | ~3 seconds (baseline: 5 files / 17 tests / 2.6s) |

**Extra gate (this phase, non-standard):** `cd frontend && npx tsc --noEmit`. Research found that a recharts `Tooltip` stub typed the natural way fails `tsc` under React 19 (`TS2698`) while passing under Vitest (esbuild doesn't type-check) — and `next.config.js` sets no `ignoreBuildErrors`, so an uncaught type error in a `.test.tsx` file would silently break Phase 4's `docker build`/`next build`. Verified fix: type the stub as `ReactElement<Record<string, unknown>>`.

---

## Sampling Rate

- **After every task commit:** Run `cd frontend && npx vitest run <the file just written>`
- **After every plan wave:** Run `cd frontend && npm test` **and** `cd frontend && npx tsc --noEmit`
- **Before `/gsd:verify-work`:** Full suite must be green (0 failures across all 18 files) AND `npx tsc --noEmit` must exit 0
- **Max feedback latency:** ~3 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 03-00-01 | 00 | 0 | (prereq) | — | N/A | setup | `test -f frontend/src/test/rechartsStubs.tsx` | ✅ exists | ✅ green |
| 03-00-02 | 00 | 0 | TEST-06 | — | N/A | setup | `grep -q "^export function TreemapCell" frontend/src/components/portfolio/PortfolioHeatmap.tsx` | ✅ exists | ✅ green |
| 03-01-01 | 01 | 1 | TEST-01 | — | N/A | component | `npx vitest run src/components/chart/MainChart.test.tsx` | ✅ exists | ✅ green (9 tests) |
| 03-01-02 | 01 | 1 | TEST-02 | — | N/A | component | `npx vitest run src/components/chat/ChatMessageBubble.test.tsx` | ✅ exists | ✅ green (11 tests) |
| 03-01-03 | 01 | 1 | TEST-03 | — | N/A | component | `npx vitest run src/components/ConnectionDot.test.tsx` | ✅ exists | ✅ green (4 tests) |
| 03-01-04 | 01 | 1 | TEST-04 | — | N/A | component | `npx vitest run src/components/Header.test.tsx` | ✅ exists | ✅ green (10 tests) |
| 03-01-05 | 01 | 1 | TEST-05 | — | N/A | component | `npx vitest run src/components/portfolio/PnlChart.test.tsx` | ✅ exists | ✅ green (8 tests) |
| 03-01-06 | 01 | 1 | TEST-06 | — | N/A | component + unit | `npx vitest run src/components/portfolio/PortfolioHeatmap.test.tsx` | ✅ exists | ✅ green (28 tests) |
| 03-01-07 | 01 | 1 | TEST-07 | — | N/A | component | `npx vitest run src/components/TickerTape.test.tsx` | ✅ exists | ✅ green (7 tests) |
| 03-01-08 | 01 | 1 | TEST-08 | — | N/A | component | `npx vitest run src/components/trade/TradeBar.test.tsx` | ✅ exists | ✅ green (9 tests) |
| 03-01-09 | 01 | 1 | TEST-09 | — | N/A | component | `npx vitest run src/components/watchlist/Sparkline.test.tsx` | ✅ exists | ✅ green (7 tests) |
| 03-01-10 | 01 | 1 | TEST-10 | — | N/A | context/integration | `npx vitest run src/context/PriceStreamContext.test.tsx` | ✅ exists | ✅ green (16 tests) |
| 03-01-11 | 01 | 1 | TEST-11 | — | N/A | hook | `npx vitest run src/hooks/usePortfolio.test.ts` | ✅ exists | ✅ green (8 tests) |
| 03-01-12 | 01 | 1 | TEST-12 | — | N/A | hook | `npx vitest run src/hooks/usePortfolioHistory.test.ts` | ✅ exists | ✅ green (5 tests) |
| 03-01-13 | 01 | 1 | TEST-13 | — | N/A | hook | `npx vitest run src/hooks/useWatchlist.test.ts` | ✅ exists | ✅ green (12 tests) |
| 03-02-01 | 02 | 2 | QUAL-02 | — | N/A | suite | `cd frontend && npm test && npx tsc --noEmit` | ✅ 18 files | ✅ green (151 tests, 0 failures, 3.61s; tsc exit 0) |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

### Phase Invariant Audit (plan 03-07 task 2)

All six checks passed. Diffs are measured against the phase-3 base commit `8882beb`
(the last commit before phase 3 began), not against `HEAD` — the phase's work is already
committed, so a working-tree diff would be empty and prove nothing.

| # | Invariant | Threat | Command | Result |
|---|-----------|--------|---------|--------|
| 1 | Production diff containment | T-03-05 | `git diff --numstat 8882beb..HEAD -- frontend/src` | ✅ `PortfolioHeatmap.tsx` `2 / 2`; the only other changed non-`*.test.*` path is `src/test/rechartsStubs.tsx` |
| 2 | Supply chain (zero installs) | T-03-SC | `git diff --name-only 8882beb..HEAD -- frontend/package.json frontend/package-lock.json frontend/vitest.config.ts frontend/src/test/setup.ts` | ✅ empty |
| 3 | Test-code containment | T-03-01 | `grep -rnE '^\s*(import\|const\|let\|var).*@/test/' frontend/src` | ✅ all 9 real `@/test/` imports are in `*.test.*` files; no production module reaches the test tree |
| 4 | Mock containment | T-03-02 | `grep -c recharts frontend/src/test/setup.ts` = `0`; `grep -rlnE '^\s*vi\.mock\("recharts"' frontend/src` | ✅ `0` in setup.ts; exactly 4 files (MainChart, PnlChart, PortfolioHeatmap, Sparkline) |
| 5 | Regression evidence (>264 ticks) | ROADMAP crit. 2 | `grep -c "Object.preventExtensions" frontend/src/context/PriceStreamContext.test.tsx` | ✅ `2` (≥ 1) |
| 6 | Convention compliance | — | `grep -rn "toMatchSnapshot\|useFakeTimers" frontend/src` | ✅ empty — no snapshots, no fake timers |

Checks 3 and 4 were run with anchored patterns rather than the plan's bare substring greps.
The bare form matched one extra path, `frontend/src/test/rechartsStubs.tsx`, on both — in both
cases the match is the module's own usage-example docstring (`vi.mock("recharts", async () =>
(await import("@/test/rechartsStubs")).rechartsStubs);` at line 14), not executable code. Anchoring
to statement position measures the invariant the threat model actually cares about. The underlying
invariants hold unconditionally; no check was relaxed to accommodate a failure.

---

## Wave 0 Requirements

- [x] `frontend/src/test/rechartsStubs.tsx` — shared recharts stand-ins (`ResponsiveContainer`, `LineChart`/`AreaChart`, `Treemap`, `Tooltip`, etc.) + `tooltipProbe` for driving un-exported tooltip renderers; blocks TEST-01, TEST-05, TEST-06, TEST-09 — delivered by plan 03-01 (commit `2ba9584`)
- [x] `frontend/src/components/portfolio/PortfolioHeatmap.tsx` — add `export` to `TreemapCell` and `HeatmapTooltip` (D-02, the only permitted production edit this phase); blocks TEST-06 — delivered by plan 03-01 (commit `5ec8bab`, exactly 2 insertions / 2 deletions)

No framework install and no `vitest.config.ts`/`setup.ts` change is needed — both already support everything this phase does (verified via 34 spike assertions against the unmodified config).

---

## Manual-Only Verifications

*None — all phase behaviors have automated verification (component/hook/context tests via Vitest + RTL, type-safety via `tsc --noEmit`).*

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references (rechartsStubs.tsx, PortfolioHeatmap exports)
- [x] No watch-mode flags — `frontend/package.json` `"test": "vitest run"`; the gate never invokes the separate pre-existing `test:watch` script
- [x] Feedback latency < 5s — measured full-suite wall clock 3.61s
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** ✅ signed off 2026-07-30 on measured results (plan 03-07).

- `cd frontend && npm test` → **18 test files passed (18), 151 tests passed (151), 0 failures**, duration **3.61s**.
- `cd frontend && npx tsc --noEmit` → **exit 0**.
- `frontend/src/test/rechartsStubs.tsx` was **not** collected as a suite (no `.test.` infix), so the 18 files are exactly the 5 pre-existing + 13 added by this phase.
- Slowest files: `ChatPanel.test.tsx` 973ms, `useWatchlist.test.ts` 912ms, `TradeBar.test.tsx` 840ms — all well inside the ~30s budget; no slow-file note required.
- All six phase invariant checks passed (see Phase Invariant Audit above).
