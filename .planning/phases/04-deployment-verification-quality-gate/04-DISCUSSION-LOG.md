# Phase 4: Deployment Verification & Quality Gate - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-31
**Phase:** 4-Deployment Verification & Quality Gate
**Areas discussed:** Bug-handling policy, Verification evidence artifact, .env matrix depth (real LLM / Massive), Fresh-volume first launch

---

## Bug-handling policy

| Option | Description | Selected |
|--------|-------------|----------|
| Fix inline, same phase | Any defect found gets fixed as part of Phase 4 itself, then re-verified. Matches the milestone's Core Value. | ✓ |
| Fix trivial, escalate substantial | One-line/config fixes made inline; anything requiring real design judgment gets flagged for the user to decide. | |
| Always stop and ask first | Any defect, however small, pauses verification for explicit user sign-off before a fix is attempted. | |

**User's choice:** Fix inline, same phase (recommended option).
**Notes:** None — no follow-up needed, matches the milestone's stated Core Value directly.

---

## Verification evidence artifact

| Option | Description | Selected |
|--------|-------------|----------|
| Yes, VERIFICATION.md with evidence | One doc, one section per success criterion, with actual command+output pasted in. Matches the Phase 3 VALIDATION.md precedent. | ✓ |
| Pass/fail summary only, no artifact | Verify everything in-session, report a plain pass/fail summary in chat only. | |

**User's choice:** Yes, VERIFICATION.md with evidence (recommended option).
**Notes:** None.

---

## .env matrix depth (real LLM / Massive)

| Option | Description | Selected |
|--------|-------------|----------|
| Live OpenRouter call + mock + simulator | Actually run the container with the real OPENROUTER_API_KEY once to confirm the live path end-to-end, plus verify LLM_MOCK=true and simulator-default. Massive verified by code inspection only (no key available). | ✓ |
| Mock + simulator only, skip live LLM call | Verify LLM_MOCK=true and simulator-default only; treat the real OpenRouter path as already covered by existing hand-verification per CLAUDE.md. | |

**User's choice:** Live OpenRouter call + mock + simulator (recommended option).
**Notes:** This is a deliberate one-time manual exception to the project's stated exclusion of the real LLM path from the *automated* suite — a one-shot verification during this phase, not a new automated test.

---

## Fresh-volume first launch

| Option | Description | Selected |
|--------|-------------|----------|
| Yes, test fresh volume once | Spin up against a newly-created named volume to confirm lazy-init/seed works on a truly empty DB; also confirm existing volume persists across stop/start. | ✓ |
| No, reuse existing dev volume only | Verify against whatever local finally-data volume already exists from prior dev work. | |

**User's choice:** Yes, test fresh volume once (recommended option).
**Notes:** Both the fresh-seed check and the persistence check are covered, without conflating the two.

---

## Claude's Discretion

- Exact tooling for hitting `/api/*` and `/api/stream/prices` reachability (curl, script, or browser).
- Whether the idempotency check for start/stop scripts runs against the fresh-volume container or the dev container.
- Order of verification steps (e.g., reusing one built image across the fresh-volume test and the `.env` matrix tests to avoid redundant rebuilds).

## Deferred Ideas

- Wiring pytest/vitest/playwright into GitHub Actions CI — noted as a future-phase idea, not discussed directly with the user; INTEGRATIONS.md observation that no CI currently runs these suites prompted the note.
- Testing the real Massive/Polygon API path live — would require a `MASSIVE_API_KEY` not available in this environment; deferred indefinitely.
