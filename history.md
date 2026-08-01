# FinAlly — Project History

*A narrative account of how FinAlly went from a working capstone build to a verified, shipped v1.0. Compiled from `.planning/RETROSPECTIVE.md`, `.planning/MILESTONES.md`, the archived `.planning/milestones/v1.0-*` files, all 15 phase `SUMMARY.md` files, and `git log`.*

---

## Origins: before the hardening milestone

FinAlly is the capstone project for an agentic AI coding course — a Bloomberg-terminal-style AI trading workstation (Next.js static export + FastAPI + SQLite, single Docker container) built entirely by coding agents. The repository's first commit dates to **2026-02-07**; the market-data subsystem (the GBM price simulator, SSE streaming, the `massive` REST client) was designed and built first and is summarized separately in `planning/MARKET_DATA_SUMMARY.md`.

A full-stack implementation of the entire `planning/PLAN.md` v1 spec — live prices, portfolio trading, watchlist, AI chat with auto-executed trades, the terminal UI — was built out on a separate branch (`agent-teams`), diverged from where this GSD-managed branch (`finally-gsd`) started.

**2026-07-28, 00:21** — `agent-teams` was merged into `finally-gsd` as the first real action of what became the v1.0 milestone: a clean merge with one trivial `.claude/settings.json` conflict. A post-merge audit immediately caught a build-breaking bug — `frontend/src/lib/{api,format,colors}.ts` had been silently excluded from every commit by an unscoped Python-template `.gitignore` rule (`lib/`, `lib64/`). It was reconstructed from the backend API contracts and existing frontend usage within the hour (`e17f9dc`, 00:44), verified via `tsc --noEmit`, vitest (17/17 passing at the time), and `next build`. The same gitignore bug had also been silently dropping the GSD tooling's own `lib/` directory, recovered in the same fix.

A full codebase map was generated (`.planning/codebase/` — STACK, ARCHITECTURE, STRUCTURE, CONVENTIONS, TESTING, INTEGRATIONS, CONCERNS), and `CONCERNS.md` became the primary source for what the hardening milestone would actually target.

---

## Setting the bar: v1.0 kickoff (2026-07-28)

With the app already functionally complete, the question became: *is it actually solid, or does it just look done?* The user scoped the milestone explicitly to **hardening, not new features** — closing the frontend unit-test gap, cleaning up repository hygiene issues, removing latent data-correctness footguns, and verifying the documented Docker/local-run deployment flow actually works end-to-end. Scope stayed deliberately narrow: single-user, localhost-only, no auth, no real deployment beyond the local Docker container — confirmed constraints, not oversights.

25 requirements were defined across five categories (`docs: define v1 requirements`, 00:59) and a 4-phase roadmap was created the same hour (`docs: create roadmap (4 phases)`, 01:06), grouping phases by horizontal layer — hygiene, data integrity, frontend tests, deployment — rather than feature slices, since this was hardening an already-built app.

**Core Value**, as stated in `PROJECT.md` from the start: *"tests green, repo clean, no known data-correctness footguns left unaddressed — not 'mostly working'."*

---

## Phase 1 — Repository Hygiene & Documentation Accuracy (2026-07-28)

**Goal:** the repository accurately reflects tracked source vs. generated/runtime artifacts, and backend docs match actual behavior.

One plan, three requirements (HYG-01/02/03), completed same-day (23:34 → 01:05 the next morning):
- Untracked `test/node_modules/` (64 files) and `db/finally.db` from git — both already gitignored going forward, working copies preserved, no functional change.
- Corrected a stale claim in `backend/CLAUDE.md` that static frontend serving "is not wired yet" — it was, via `app/main.py`'s `StaticFiles` mount; the doc just hadn't caught up.

Verified 7/7 must-haves, zero anti-patterns, both test suites unaffected. This was the simplest phase and set a pattern that mattered later: **a stale doc claim is treated as a defect in its own right**, not a nitpick — that precedent (dubbed "HYG-03" in later phases' planning docs) got cited repeatedly through Phase 4.

---

## Phase 2 — Data Integrity Hardening (2026-07-29)

**Goal:** close three latent data-correctness footguns before they became real incidents.

Three plans across two waves (19:18 → 20:57):

1. **DATA-01** — The codebase had two DB-connection entry points: `db.get_connection()` (lazy-init, re-seeding) and `app.db_utils.open_conn()` (plain, no seeding). Misusing the wrong one post-startup could silently resurrect a deleted default watchlist ticker. Research found the specific resurrection bug the fix was meant to prevent no longer existed (a seed-gate already blocked it) — so instead of a rename or runtime guard, the fix was a **structural AST-based pytest guard** (`backend/tests/test_db_connection_guard.py`) that scans call sites, plus a regression test pinning the seed-gate behavior. Proven non-vacuous by inserting a violation, confirming the guard caught it, then reverting.
2. **DATA-02** — `GET /api/portfolio/history` had no bound; call-graph analysis showed only `portfolio_snapshots` had real unbounded exposure (`trades` has no exposing route, `chat_messages` already defaulted to `limit=20`). Fixed with `DEFAULT_HISTORY_LIMIT = 500`, explicit `?limit=N` still overriding.
3. **DATA-03** — Watchlist had no size cap. Added `MAX_WATCHLIST_SIZE = 25`, enforced once in the service layer, applied uniformly to manual `POST /api/watchlist` and the LLM's `watchlist_changes`. Along the way, fixed a pre-existing bug where the REST route returned 500 instead of 400 on this class of service error.

Phase 2's own code review (`02-REVIEW.md`) flagged a real, pre-existing issue that would resurface twice more before finally landing in this milestone's backlog: `add_ticker_to_watchlist()` commits its DB insert *before* calling `await market_source.add_ticker()`, with no rollback if that call raises — a "ghost success" risk, most likely under Massive mode. Marked BLOCKER severity, explicitly deferred as out of scope for Phase 2's specific goal, and never picked up again this milestone.

Verified: 4/4 roadmap criteria, 18/18 plan-level truths, 208/208 backend tests.

---

## Phase 3 — Frontend Test Coverage (2026-07-30)

**Goal:** close the isolation/speed gap between the existing Playwright E2E safety net and fast, unit-level component tests.

Seven plans across three waves (19:44 → 21:34) — the largest phase of the milestone. All 13 previously-untested components and hooks got coverage: `MainChart`, `ChatMessageBubble`, `ConnectionDot`, `Header`, `PnlChart`, `PortfolioHeatmap`, `TickerTape`, `TradeBar`, `Sparkline`, `PriceStreamContext`, `usePortfolio`, `usePortfolioHistory`, `useWatchlist` — 134 new tests.

The standout test: a regression pinning the specific bug `PriceStreamContext` had been built to fix — a crash after more than 264 accumulated price ticks from an array-mutation bug. The team made a deliberate tradeoff here: **mock `recharts` wholesale** (jsdom can't lay out `ResponsiveContainer`) and make **zero production refactors**, even where the codebase's own preferred pattern (prop-injection) would have made testing easier — accepting that three context-consuming components (`MainChart`/`Header`/`TickerTape`) would be tested as-is rather than restructured for testability in what was meant to be a coverage-only phase. Production diff ended up contained to a single 2-line export-only change in `PortfolioHeatmap.tsx`.

Phase 3's own code review flagged, non-blocking: `TradeBar.test.tsx` prop-shape duplication instead of `ComponentProps<typeof TradeBar>`, a copy-pasted `vi.mock("@/lib/api")` factory across 3 hook test files, and — more interesting — `MainChart.tsx`'s `!first || !last` falsy check, which would misreport a genuine `$0` first tick as "flat." An untested boundary, never revisited.

Verified: 7/7 must-haves, frontend suite 5/5 → 18/18 files, 17 → 151 tests, all green, backend suite unaffected (208/208).

---

## Phase 4 — Deployment Verification & Quality Gate (2026-07-31 → 2026-08-01)

**Goal:** prove the documented Docker/local-run flow works exactly as `PLAN.md` describes, and confirm the full test suite is green as the milestone's final release bar.

Four plans, fully sequential by necessity — every Docker-touching plan competed for the same container name, host port 8000, and daemon state, so they couldn't run in parallel waves like Phases 2 and 3 could.

**Wave 1 (04-01, 21:08–21:13)** — Host-side quality baseline, before any Docker work: full backend pytest + ruff, full frontend vitest + `tsc --noEmit`. Result: **208/208 backend, 208 warnings; 18/18 files, 151/151 frontend tests; `tsc --noEmit` exit 0.** This became the Wave-1 baseline every later plan had to either reaffirm or supersede.

**Wave 2 (04-02, 21:31–21:39)** — `docker build -t finally .` succeeded (~72s, multi-stage Node 20 → Python 3.12 image). A full `docker run` against a throwaway container and volume proved: the static export served at `/`, every documented `/api/*` route reachable, and the SSE price stream running at ~500ms cadence — all from one container on port 8000. Fresh-volume self-seed confirmed ($10k cash, 10 default tickers). One documented non-defect: the `Market data source: GBM Simulator` startup log line doesn't reach `docker logs` because uvicorn's logging config doesn't propagate app-module INFO records — worked around with a direct in-container probe instead of treating it as a bug.

**Wave 3 (04-03, 21:55–21:58)** — The `.env` behavior matrix: simulator-default and `LLM_MOCK=true` states live-tested against throwaway containers, including a deliberate invalid-API-key negative control proving no network call happens under mock mode. The real OpenRouter/Cerebras path was live-tested **exactly once** — a deliberate, disclosed manual exception, not part of the automated suite, given cost/nondeterminism. The Massive/Polygon branch was verified by code inspection only (no Massive API key exists in this environment) — documented as a permanent, out-of-scope limitation rather than a silently skipped check.

**Wave 4 (04-04) — the messiest part of the milestone.** This is where things briefly went off the rails, twice, before landing cleanly:

- *First attempt, night of 07-31:* a session ran plan 04-04's Task 1 (the start-script double-run test) inside an isolated git worktree, produced one real commit of evidence, and then the session ended without merging it back to the main branch. The worktree sat there, orphaned and unmerged, for roughly 15 hours.
- *Second session, 08-01, morning:* before resuming, Docker Desktop wasn't even running — started fresh and confirmed the daemon came up before doing anything else. Then the stale worktree was discovered (`git worktree list` still showed it registered). Rather than silently reuse 15-hour-old evidence from a container state that had since changed (the `finally` container had gone from running to stopped in the interim), the orchestrator surfaced the find and let the user decide: discard-and-re-execute, rescue-then-reverify, or inspect first. **The user chose to discard and re-run everything fresh** — cleanest evidence for the milestone's final sign-off, given the state had drifted.
- *The actual run (08-01, 12:51–12:55):* both `start_windows.ps1` and `stop_windows.ps1` proven idempotent via distinguishable double-run behavior (no script edits needed — all three flagged `.ps1`-vs-`.sh` divergences resolved as documented non-defects: a leading-slash filter difference, a multi-line `docker images -q` result, and a missing `$ErrorActionPreference`). `finally-data` volume persistence proven across a stop/start cycle with an exact numeric before/after comparison — the plan called for buying 2 NVDA shares as the test trade, but the real dev volume only had $231.25 available by then (accumulated from all the manual testing across the milestone), so the executor adapted it to 0.25 shares and documented the deviation rather than force a trade that would fail.
- The **source-change gate** — checking whether any inline fix across Phase 4's four plans had touched `backend/app`, `backend/db`, or `frontend/src` — came back empty. Wave 1's baseline (208/151) stood unchanged, reaffirmed rather than re-measured.
- `04-VALIDATION.md` was signed off `status: complete` with measured numbers for all six requirement IDs, and a stale gap in `REQUIREMENTS.md` (DEPLOY-01/02/04 still showing "Pending" despite being long done) was corrected in the same pass.

Verified: 8/8 must-haves, independently re-run rather than trusted from claims — pytest, ruff, vitest, and `tsc --noEmit` were all executed live again during verification and matched exactly.

---

## The audit: what phase-level "passed" didn't catch

Before closing the milestone, a **milestone-level audit** ran on top of the four individually-passed phase verifications — and found something phase-by-phase checking couldn't see. All 25 requirements were confirmed individually satisfied with direct evidence. But the integration checker traced the *cross-phase* chains and found:

- The full user-facing flow — fresh container → watchlist loads → live prices stream → a trade executes → chat can also execute a trade — had only ever been proven as disconnected `curl` calls, split across **three separate throwaway Docker containers**, never as one continuous session, and **never through the actual compiled frontend in a browser.**
- The Playwright E2E suite (7 spec files, already covering exactly this kind of scenario, including a watchlist add/remove test) was never executed anywhere in this milestone.
- `frontend/src/lib/api.ts` — the one file translating every backend error response into what the UI shows — had no direct unit test; every consumer test mocked the module wholesale, so a backend contract drift (e.g. renaming the `detail` field) would have passed all 359 tests undetected.
- The 25-ticker watchlist cap and 500-row history limit were proven correct by host-side pytest, but never pushed to their actual boundary inside a running Docker container against the real volume-mounted database.

None of this failed a requirement as literally written — every gap was either pre-existing debt a prior phase had already flagged and deferred, or coverage debt relative to the milestone's broader "demonstrably solid" framing rather than any single REQ-ID. The audit closed with status `tech_debt`: no blockers, 7 items carried forward as explicit backlog rather than silently dropped or forced into an extra closure phase.

---

## Shipping v1.0 (2026-08-01)

With the audit's `tech_debt` status accepted (not `passed`, but not `gaps_found` either — a deliberate middle status this project's GSD tooling supports), the milestone was closed out:

- `.planning/ROADMAP.md` and `.planning/REQUIREMENTS.md` archived to `.planning/milestones/v1.0-*`, with the live `REQUIREMENTS.md` removed via `git rm` (a fresh one starts with the next milestone).
- `PROJECT.md` given a full evolution review: all Active requirements moved to Validated, and the 7 audit-surfaced debt items — plus a few older ones pulled out of a soon-to-be-deleted session handoff note (`follow-up.md`) — became the new Active backlog for whatever comes next.
- Two small pieces of long-deferred housekeeping finally got resolved in the same pass: a `.planning/config.json` schema drift that had sat uncommitted across at least 3 prior sessions, and the `follow-up.md` handoff file itself, whose unique content (the TOCTOU race, the `$0`-tick boundary, dependency advisories) got folded into `PROJECT.md` before deletion rather than just discarded.
- `.planning/RETROSPECTIVE.md` written — the narrative record of what worked (shared-evidence-artifact-per-phase, negative-control discipline on script fixes, the safe-resume gate catching the stale worktree before it caused harm) and what didn't (the Playwright gap, the three-times-flagged watchlist write, config drift left uncommitted for sessions at a time).
- Tagged `v1.0`, pushed to `origin`.

**Final numbers:** 4 phases, 15 plans, 40 tasks, 126 commits, 5 days (2026-07-28 → 2026-08-01). 208 backend tests + 151 frontend tests, all green. 25/25 requirements satisfied.

---

## Where things stand now

FinAlly runs — confirmed live in-browser after shipping, not just by test suite: watchlist streaming, portfolio value updating, chat panel responsive, the full terminal UI rendering correctly at `http://localhost:8000` via `scripts/start_windows.ps1`.

**Open backlog for the next milestone** (tracked in `PROJECT.md`'s Active section, none of it blocking what shipped):
- Fix the non-atomic `add_ticker_to_watchlist()` write — the one item with genuine data-correctness relevance, flagged three separate times across this milestone without ever being scheduled.
- Run the existing Playwright suite at least once; add a watchlist-cap test case to it.
- Add direct unit coverage for `frontend/src/lib/api.ts`'s response-parsing logic.
- A handful of smaller code-review items (TOCTOU race in the cap check, `MainChart`'s `$0`-tick boundary, dependency advisories in `test/`).

No v1.1 is scoped yet. `/gsd:new-milestone` is the entry point when that's ready to happen.
