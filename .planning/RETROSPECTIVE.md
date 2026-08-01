# Project Retrospective

*A living document updated after each milestone. Lessons feed forward into future planning.*

## Milestone: v1.0 — FinAlly Hardening

**Shipped:** 2026-08-01
**Phases:** 4 | **Plans:** 15 | **Sessions:** ~5-6 (estimated from commit-date spread: 2026-07-28 through 2026-08-01)

### What Was Built
- Repository hygiene restored: `test/node_modules/` and `db/finally.db` untracked from git; a stale doc claim about static frontend serving corrected
- Three data-correctness footguns closed: a structural AST guard against DB-connection misuse, a 500-row bound on portfolio history, a 25-ticker watchlist cap enforced on both REST and LLM paths
- Unit test coverage added for all 13 previously-untested frontend components/hooks (134 new tests), including a regression test pinning a >264-tick array-mutation bug
- The documented Docker/local-run deployment flow verified live end-to-end: multi-stage build, single-container routing, `.env` behavior matrix, and idempotent start/stop scripts with volume persistence proven by an exact numeric before/after comparison
- Final combined quality baseline confirmed and re-affirmed unchanged at sign-off: 208/208 backend tests + ruff clean, 151/151 frontend tests + `tsc --noEmit` clean

### What Worked
- Splitting Phase 4 into sequential waves each writing into one shared evidence artifact (`04-VALIDATION.md`) kept Docker-touching plans from fighting over container name/port/daemon state, while still producing one coherent, auditable sign-off document.
- The safe-resume gate caught real value: a prior session's unmerged worktree containing partial Task 1 evidence for plan 04-04 was discovered before blindly trusting stale state, and the user made an informed call to discard it and re-verify live rather than risk stale evidence in the milestone's final sign-off.
- Negative-control discipline (record broken behavior before a fix, the exact edit, then the corrected behavior) kept the three flagged `.ps1`-vs-`.sh` divergences honest — all three resolved as documented non-defects rather than speculative "fixes" to working scripts.
- The milestone audit's integration checker earned its keep: phase-level verification alone would have reported a clean pass, but cross-phase analysis surfaced that the full user-facing E2E chain was only ever proven as disconnected `curl` calls across three separate throwaway containers, never through the actual browser.

### What Was Inefficient
- The Playwright E2E suite (7 spec files, already covering fresh-start through SSE resilience) was never executed anywhere in this milestone despite existing and being directly relevant to two DEPLOY requirements — a coverage gap that persisted for the full 5 days because no phase's plan explicitly scoped "run the existing E2E suite" as a task.
- A pre-existing non-atomic write in `add_ticker_to_watchlist()` was flagged as a BLOCKER by Phase 2's own code review, then re-flagged as still-open by Phase 2's verification, then surfaced a third time by the v1.0 milestone audit — three separate mentions across the milestone without ever being scheduled as a fix, despite sitting directly in the requirement path (DATA-03) this milestone hardened.
- `.planning/config.json`'s local config drift (new GSD schema fields) sat uncommitted for at least 3 prior sessions before this one finally committed it — a recurring, low-cost cleanup that kept getting deferred instead of resolved on first sight.
- Docker Desktop was not running at the start of the session that executed plan 04-04, costing a few minutes of daemon-startup wait mid-workflow — worth checking daemon availability before dispatching Docker-dependent plans, not after.

### Patterns Established
- Shared evidence artifact per phase (`{phase}-VALIDATION.md`), written into incrementally by each plan in sequence, with a final plan performing a source-change gate before sign-off — reusable for any future "prove X works" verification phase, not just deployment.
- Source-change gate pattern: when a phase's later plans are permitted to make inline fixes (D-01-style), the final plan should re-run `git diff`/`git log` scoped to application-source paths before trusting an earlier baseline measurement, and re-measure if anything changed.
- Milestone audit as a distinct step before `/gsd:complete-milestone`, with its own `tech_debt` status distinct from `passed`/`gaps_found` — lets a milestone ship with known, explicitly-tracked debt rather than forcing either a false "all clean" or an unnecessary blocking closure phase.

### Key Lessons
1. Phase-level verification (each phase in isolation) and milestone-level integration checking (cross-phase, E2E) catch different classes of gap — this milestone's four phases each verified "passed" individually, yet the integration checker still found a real, previously invisible coverage hole (no browser-level test ever run). Always run both.
2. A code-review finding marked BLOCKER but explicitly deferred as "not this phase's scope" needs an owning backlog item the moment it's deferred, not a re-flag three times across a milestone. If nothing owns it, it will keep surfacing and keep not getting fixed.
3. Ad-hoc session-handoff files (a root-level `follow-up.md`, outside the standard `.planning/` artifact set) accumulate a session's worth of context but have no natural resolution point — worth folding their unique content into real project artifacts (PROJECT.md, audit reports) and retiring them once superseded, rather than letting them persist as stale parallel state.

### Cost Observations
- Model mix: not tracked at the per-session level this milestone (no per-call model logging was in place)
- Sessions: ~5-6 (estimated)
- Notable: Phase 4 (the deployment-verification phase) was the most session-dense part of the milestone by design — Docker-dependent plans are inherently harder to parallelize (shared container name/port/daemon state) and harder to resume cleanly across sessions than pure code/doc phases, as evidenced by the stale-worktree discovery during plan 04-04.

---

## Cross-Milestone Trends

### Process Evolution

| Milestone | Sessions | Phases | Key Change |
|-----------|----------|--------|------------|
| v1.0 | ~5-6 | 4 | First milestone — hardening-only scope (no new features), established the shared-evidence-artifact and source-change-gate patterns for verification phases |

### Cumulative Quality

| Milestone | Tests | Coverage | Zero-Dep Additions |
|-----------|-------|----------|---------------------|
| v1.0 | 359 (208 backend + 151 frontend) | 13/13 previously-untested frontend components/hooks now covered | 0 (deliberate — zero new dependencies added across all 4 phases) |

### Top Lessons (Verified Across Milestones)

1. Phase-level "passed" verification is necessary but not sufficient — a milestone-level integration/E2E audit is where cross-phase coverage gaps actually surface (v1.0).
