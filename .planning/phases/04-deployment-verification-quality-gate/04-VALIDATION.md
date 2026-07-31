---
phase: 4
slug: deployment-verification-quality-gate
status: draft
created: 2026-07-31
---

# Phase 4 — Deployment Verification & Quality Gate: Validation Evidence

> The milestone's durable proof artifact. Every claim below pairs a **literal command** with its
> **literal output**. A bare checkmark with no command and no output is not evidence and is not
> accepted here (CONTEXT.md D-02).

## Section-to-Criterion Mapping

`.planning/ROADMAP.md` lists **5 numbered success criteria** for this phase, while
`.planning/REQUIREMENTS.md` lists **6 requirement IDs**. The counts differ because ROADMAP
criterion 5 ("Full backend pytest suite (192+/192) and full frontend vitest suite pass together as
the final combined baseline") covers **both** QUAL-01 and QUAL-02. This document is organized as one
section **per requirement ID** (six sections), and each section names the ROADMAP criterion it maps
to, so the six-vs-five discrepancy is resolved explicitly rather than left ambiguous.

| Section | ROADMAP criterion | Recorded by |
|---------|-------------------|-------------|
| DEPLOY-01 | 1 | plan 04-02 |
| DEPLOY-02 | 2 | plan 04-02 |
| DEPLOY-03 | 3 | plan 04-04 |
| DEPLOY-04 | 4 | plan 04-03 |
| QUAL-01 | 5 (first half) | plan 04-01 ✅ |
| QUAL-02 | 5 (second half) | plan 04-01 ✅ |

---

## DEPLOY-01

`docker build` succeeds for the full multi-stage app image — the Node 20 stage producing the Next.js
static export, and the Python 3.12 stage installing backend dependencies via `uv sync --frozen`.
Maps to **ROADMAP success criterion 1** ("`docker build` succeeds for the full multi-stage image with
no errors").

_Pending — recorded by plan 04-02._

---

## DEPLOY-02

`docker run` serves the full app correctly on port 8000 from a single container: the built static
export at `/`, every documented `/api/*` REST route, and the `/api/stream/prices` SSE endpoint — all
reachable simultaneously, with the static mount not shadowing the API routes. Includes the
fresh-volume self-seed check ($10k cash, 10 default watchlist tickers) per CONTEXT.md D-04. Maps to
**ROADMAP success criterion 2**.

_Pending — recorded by plan 04-02._

---

## DEPLOY-03

`scripts/start_windows.ps1` and `scripts/stop_windows.ps1` work as `planning/PLAN.md` documents: each
is idempotent (running it twice in a row produces no errors and leaves the correct end state), with
correct volume and port mapping, and the `finally-data` data volume preserved across a stop. Maps to
**ROADMAP success criterion 3**.

_Pending — recorded by plan 04-04._

---

## DEPLOY-04

The `.env` flow works end-to-end as documented: the GBM simulator runs by default with no
`MASSIVE_API_KEY` set, `LLM_MOCK=true` produces deterministic mock chat responses with no network
call, and `OPENROUTER_API_KEY` is used for real LLM calls when present and `LLM_MOCK` is unset. Per
CONTEXT.md D-03 the Massive branch is verified by code inspection only (no Massive/Polygon key is
available in this environment) and that limitation is to be documented explicitly, not silently
skipped. Maps to **ROADMAP success criterion 4**.

_Pending — recorded by plan 04-03._

---

## QUAL-01

The full backend pytest suite passes, maintaining the 192/192 contractual floor from
`.planning/REQUIREMENTS.md` through every change in this milestone, and matching the 208-passing
count measured after Phase 2. Maps to the **first half of ROADMAP success criterion 5**.

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Full backend suite green, at/above both the 192 contractual floor and the 208 post-Phase-2 count | `cd backend && uv run --extra dev pytest -q` | `208 passed, 208 warnings in 27.21s` (exit 0) — 208 ≥ 208 post-Phase-2 count, and 208 > 192 contractual floor; **0 failed** | ✓ PASS |
| Backend lint gate clean | `cd backend && uv run --extra dev ruff check app/ db/ tests/` | `All checks passed!` (exit 0) | ✓ PASS |
| Backend dependency manifest + lockfile unchanged (the supply-chain input `uv sync --frozen` resolves from in Docker stage 2) | `git diff --name-only -- backend/pyproject.toml backend/uv.lock` | no output (empty) | ✓ PASS |

**Note on the 208 warnings.** The warning count equals the test count and is a single pre-existing
`DeprecationWarning: 'asyncio.DefaultEventLoopPolicy' is deprecated and slated for removal in Python
3.16`, raised once per test from `backend/tests/conftest.py:13`. It is a warning, not a failure, it
predates this phase, and it is host-only: the runtime image is `python:3.12-slim`, where the policy
is not deprecated. No assertion was relaxed and no warning filter was added to make this suite green.

---

## QUAL-02

The full frontend vitest suite passes, including all coverage added under TEST-01 through TEST-13 in
Phase 3, and the TypeScript project type-checks cleanly. Maps to the **second half of ROADMAP success
criterion 5**.

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Full frontend suite green, at/above the 18-file / 151-test Phase 3 baseline | `cd frontend && npm test` | `Test Files  18 passed (18)` / `Tests  151 passed (151)`, Duration `5.19s` (exit 0) — **0 failures** | ✓ PASS |
| Frontend type-check clean (pre-build gate for Docker stage 1) | `cd frontend && npx tsc --noEmit` | no output; `exit 0` | ✓ PASS |
| Frontend dependency manifest + lockfile unchanged (the supply-chain input Docker stage 1 resolves from) | `git diff --name-only -- frontend/package.json frontend/package-lock.json` | no output (empty) | ✓ PASS |

**Why `tsc --noEmit` is part of this phase's gate, not Phase 3's alone.** Stage 1 of the `Dockerfile`
runs `npm run build`, and `next build` type-checks every `.test.tsx` file Phase 3 added
(`frontend/next.config.js` sets no `ignoreBuildErrors`). A type error in a test file would therefore
surface as a confusing **Docker build failure under DEPLOY-01** rather than as a legible type error.
Running the type-check here, on the host and before any Docker work, keeps that failure mode legible
and cheap to diagnose.

**Test-file collection note.** `frontend/src/test/rechartsStubs.tsx` has no `.test.` infix and is
correctly **not** collected as a suite — it does not appear in the runner's 18-file list. 18 is the
expected file count, not 19. Independently confirmed:
`find frontend/src -name "*.test.ts" -o -name "*.test.tsx" | wc -l` → `18`.

---

## Environment Notes

Recorded so later plans and any re-run can reproduce these numbers rather than guess at them.

| Property | Value | How determined |
|----------|-------|----------------|
| Host OS | Windows 11 | — |
| Backend interpreter | CPython 3.14.6 | `uv` auto-selected against `requires-python = ">=3.12"`; matches the main checkout's existing `backend/.venv/pyvenv.cfg` (`version_info = 3.14.6`), so this is the same baseline, not worktree drift |
| Container interpreter | Python 3.12 (`python:3.12-slim`) | `Dockerfile` stage 2 — differs from the host by design; the Docker-side suite is not part of QUAL-01/QUAL-02 |
| Frontend dependency install | `npm ci` (lockfile-faithful) | `frontend/node_modules` was absent in this worktree; `npm install` / `npm update` / `uv add` were **not** run (threat T-04-SC) |
| Working tree after all runs | clean | `git status --short` → no output |

---

## Sign-Off

**Status:** in progress — QUAL-01 and QUAL-02 recorded; DEPLOY sections pending plans 04-02 through 04-04.
