---
phase: 3
slug: frontend-test-coverage
status: draft
nyquist_compliant: false
wave_0_complete: false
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
| 03-00-01 | 00 | 0 | (prereq) | — | N/A | setup | `test -f frontend/src/test/rechartsStubs.tsx` | ❌ W0 | ⬜ pending |
| 03-00-02 | 00 | 0 | TEST-06 | — | N/A | setup | `grep -q "^export function TreemapCell" frontend/src/components/portfolio/PortfolioHeatmap.tsx` | ❌ W0 | ⬜ pending |
| 03-01-01 | 01 | 1 | TEST-01 | — | N/A | component | `npx vitest run src/components/chart/MainChart.test.tsx` | ❌ W1 | ⬜ pending |
| 03-01-02 | 01 | 1 | TEST-02 | — | N/A | component | `npx vitest run src/components/chat/ChatMessageBubble.test.tsx` | ❌ W1 | ⬜ pending |
| 03-01-03 | 01 | 1 | TEST-03 | — | N/A | component | `npx vitest run src/components/ConnectionDot.test.tsx` | ❌ W1 | ⬜ pending |
| 03-01-04 | 01 | 1 | TEST-04 | — | N/A | component | `npx vitest run src/components/Header.test.tsx` | ❌ W1 | ⬜ pending |
| 03-01-05 | 01 | 1 | TEST-05 | — | N/A | component | `npx vitest run src/components/portfolio/PnlChart.test.tsx` | ❌ W1 | ⬜ pending |
| 03-01-06 | 01 | 1 | TEST-06 | — | N/A | component + unit | `npx vitest run src/components/portfolio/PortfolioHeatmap.test.tsx` | ❌ W1 | ⬜ pending |
| 03-01-07 | 01 | 1 | TEST-07 | — | N/A | component | `npx vitest run src/components/TickerTape.test.tsx` | ❌ W1 | ⬜ pending |
| 03-01-08 | 01 | 1 | TEST-08 | — | N/A | component | `npx vitest run src/components/trade/TradeBar.test.tsx` | ❌ W1 | ⬜ pending |
| 03-01-09 | 01 | 1 | TEST-09 | — | N/A | component | `npx vitest run src/components/watchlist/Sparkline.test.tsx` | ❌ W1 | ⬜ pending |
| 03-01-10 | 01 | 1 | TEST-10 | — | N/A | context/integration | `npx vitest run src/context/PriceStreamContext.test.tsx` | ❌ W1 | ⬜ pending |
| 03-01-11 | 01 | 1 | TEST-11 | — | N/A | hook | `npx vitest run src/hooks/usePortfolio.test.ts` | ❌ W1 | ⬜ pending |
| 03-01-12 | 01 | 1 | TEST-12 | — | N/A | hook | `npx vitest run src/hooks/usePortfolioHistory.test.ts` | ❌ W1 | ⬜ pending |
| 03-01-13 | 01 | 1 | TEST-13 | — | N/A | hook | `npx vitest run src/hooks/useWatchlist.test.ts` | ❌ W1 | ⬜ pending |
| 03-02-01 | 02 | 2 | QUAL-02 | — | N/A | suite | `cd frontend && npm test && npx tsc --noEmit` | ✅ (suite exists, 5 files today) | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `frontend/src/test/rechartsStubs.tsx` — shared recharts stand-ins (`ResponsiveContainer`, `LineChart`/`AreaChart`, `Treemap`, `Tooltip`, etc.) + `tooltipProbe` for driving un-exported tooltip renderers; blocks TEST-01, TEST-05, TEST-06, TEST-09
- [ ] `frontend/src/components/portfolio/PortfolioHeatmap.tsx` — add `export` to `TreemapCell` and `HeatmapTooltip` (D-02, the only permitted production edit this phase); blocks TEST-06

No framework install and no `vitest.config.ts`/`setup.ts` change is needed — both already support everything this phase does (verified via 34 spike assertions against the unmodified config).

---

## Manual-Only Verifications

*None — all phase behaviors have automated verification (component/hook/context tests via Vitest + RTL, type-safety via `tsc --noEmit`).*

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references (rechartsStubs.tsx, PortfolioHeatmap exports)
- [ ] No watch-mode flags (`vitest run`, not `vitest`/`vitest watch`)
- [ ] Feedback latency < 5s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
