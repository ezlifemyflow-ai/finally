# Phase 4: Deployment Verification & Quality Gate - Context

**Gathered:** 2026-07-31
**Status:** Ready for planning

<domain>
## Phase Boundary

This phase verifies (and, where necessary, fixes) that the documented Docker/local-run deployment flow actually works end-to-end, and confirms the full backend + frontend test suites are green as the milestone's final release bar. No new features. Scope is fixed by ROADMAP.md and REQUIREMENTS.md (DEPLOY-01 through DEPLOY-04, QUAL-01, QUAL-02):

1. `docker build` succeeds for the full multi-stage image.
2. A running container serves the static frontend, all `/api/*` REST routes, and `/api/stream/prices` SSE — all on port 8000 from one container.
3. `scripts/start_windows.ps1` and `scripts/stop_windows.ps1` are idempotent (safe to run twice in a row, correct end state, volume preserved).
4. The `.env` flow works end-to-end: simulator-by-default (no `MASSIVE_API_KEY`), `LLM_MOCK=true` deterministic mock, `OPENROUTER_API_KEY` real calls when `LLM_MOCK` unset.
5. Full backend pytest suite (192+/192) and full frontend vitest suite pass together as the combined final baseline.

Depends on Phase 2 and Phase 3 (verifies the full built app including backend hardening and new frontend test coverage from those phases). Runs on this machine's actual Docker Desktop install (confirmed present and running: Docker 29.6.2). Windows-only scripts (`scripts/start_windows.ps1`/`stop_windows.ps1`) are in scope per ROADMAP.md; `scripts/start_mac.sh`/`stop_mac.sh` are named in PLAN.md but not in this phase's success criteria and are **not** verified here (no macOS environment available; out of scope for this phase specifically, not for the project).

</domain>

<decisions>
## Implementation Decisions

### Bug-handling policy
- **D-01:** If verification uncovers a real defect (script not actually idempotent, a route unreachable from a fresh container, an `.env` flow mismatch, etc.), **fix it inline as part of this phase**, then re-verify the specific success criterion it affects. This matches the milestone's Core Value ("no known data-correctness footguns left unaddressed") — deployment/script bugs are the same category of footgun. Do not stop and ask for permission on defects found; do not defer them to a future phase. If a defect turns out to require a genuine design tradeoff (not just a bugfix), surface it to the user before proceeding rather than silently picking a direction.

### Verification evidence artifact
- **D-02:** Produce a `04-VALIDATION.md` in the phase directory, following the same evidence-based pattern as Phase 3's `VALIDATION.md`: one section per one of the 6 ROADMAP success criteria, each showing the actual command(s) run and the actual output/result (not just a checkmark). This is the milestone's final quality gate — the artifact is the durable proof it was actually checked, not just claimed. **Note:** `04-VERIFICATION.md` (no "A") is a reserved GSD output path written automatically by `gsd-verifier`/`/gsd:verify-work` — using that name instead would collide with the machine-generated verification report and get silently overwritten. `04-VALIDATION.md` matches the exact precedent this decision cites (Phase 3's hand-authored evidence file) and avoids the collision.

### `.env` / LLM matrix verification depth
- **D-03:** Verify all three `.env` states, with different depth per state:
  - **Simulator default** (no `MASSIVE_API_KEY`): live-tested — confirm GBM simulator runs and streams prices with no key set.
  - **`LLM_MOCK=true`**: live-tested — confirm deterministic mock chat responses, no network call.
  - **Real LLM call** (`OPENROUTER_API_KEY` set, `LLM_MOCK` unset): **live-tested once** — actually run the container with the real key from the local `.env` and send one real chat message, confirming genuine end-to-end wiring (not just code inspection). This is a deliberate one-time exception to the project's stated "hand-verified instead" exclusion of the real LLM path from the *automated* suite — this is a manual, one-shot verification during this phase, not a new automated test added to the suite.
  - **Massive path** (`MASSIVE_API_KEY` set): **not live-tested** — no Massive/Polygon API key is available in this environment. Verify by code/logic inspection only (`backend/app/market/factory.py`'s selection logic: non-empty `MASSIVE_API_KEY` → `MassiveDataSource`). Document this limitation explicitly in `04-VALIDATION.md` rather than silently skipping it.

### Fresh-volume first-launch simulation
- **D-04:** Verification includes spinning up against a **brand-new named Docker volume** (not the existing local dev `finally-data` volume) to confirm the lazy-init/seed path works standalone on a truly empty DB — $10k cash, 10 default watchlist tickers, no manual setup. Additionally confirm the existing dev volume's data survives a stop/start cycle (persistence check), satisfying both "fresh seed works" and "persistence works" without conflating the two. Clean up the temporary fresh-volume/container/image artifacts used for this test so they don't leak into the user's normal dev environment.

### Claude's Discretion
- Exact tooling used to hit `/api/*` and `/api/stream/prices` for reachability checks (curl, a small script, browser) — whichever is fastest and produces clear evidence for `04-VALIDATION.md`.
- Whether the idempotency check for `start_windows.ps1`/`stop_windows.ps1` runs against the fresh-volume container or the dev container — either satisfies DEPLOY-03 as long as "run twice, verify correct end state" is demonstrated.
- Order of verification steps (e.g., build once and reuse the image across the fresh-volume test and the `.env` matrix tests) — optimize for not rebuilding the image redundantly.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project/requirements
- `.planning/PROJECT.md` — Active requirements, constraints, milestone Core Value
- `.planning/REQUIREMENTS.md` — DEPLOY-01 through DEPLOY-04, QUAL-01, QUAL-02 (exact requirement text)
- `.planning/ROADMAP.md` §"Phase 4: Deployment Verification & Quality Gate" — success criteria and dependencies (Phase 2, Phase 3)
- `planning/PLAN.md` §5 (Environment Variables), §11 (Docker & Deployment) — the documented contract this phase verifies against

### Codebase analysis
- `.planning/codebase/STACK.md` — Docker multi-stage build details, platform requirements, `.env` variable behavior
- `.planning/codebase/INTEGRATIONS.md` — OpenRouter/Cerebras LLM integration (mock vs real), Massive API selection logic, SQLite storage/volume details, "no CI pipeline runs pytest/vitest/playwright on push" (confirms this phase's verification is manual, not a CI-wiring task)

### Prior phase context (for continuity, not re-decided)
- `.planning/phases/02-data-integrity-hardening/02-CONTEXT.md` — DB-connection guard, history limit, watchlist cap (what QUAL-01's 192+/192 baseline must still include)
- `.planning/phases/03-frontend-test-coverage/03-CONTEXT.md` — frontend coverage additions (what QUAL-02's full suite must include); its `03-07-PLAN.md`/`VALIDATION.md` is the direct precedent for this phase's `04-VALIDATION.md` format

### Files/artifacts this phase will touch
- `Dockerfile`, `docker-compose.yml`, `scripts/start_windows.ps1`, `scripts/stop_windows.ps1` — verified as-is; edited only if a real defect is found (D-01)
- `.env` (local, already present with `OPENROUTER_API_KEY` set, no `MASSIVE_API_KEY`), `.env.example` — read/used for the matrix verification, not modified
- New: `.planning/phases/04-deployment-verification-quality-gate/04-VALIDATION.md`

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `scripts/start_windows.ps1` / `stop_windows.ps1` — already idempotent by design per their own doc comments (image-exists check, running/stopped/absent container branching, volume-preserving stop). Verification confirms this claim rather than building new tooling.
- `docker-compose.yml` — convenience wrapper equivalent to the scripts' `docker build`/`docker run`, usable as an alternate verification path if useful.
- `test/docker-compose.test.yml` — existing pattern for running the full app in a container with `LLM_MOCK=true`/`OPENROUTER_API_KEY=unused-in-mock-mode`; a reference for how the project already exercises the mock-LLM container path (via Playwright), though this phase's verification is manual, not a new Playwright run.

### Established Patterns
- `backend/app/market/factory.py::create_market_data_source()` — the exact selection logic to inspect for the Massive-path (non-live-tested) verification: non-empty `MASSIVE_API_KEY` → `MassiveDataSource`, else `SimulatorDataSource`.
- `backend/app/api/chat.py::_llm_mock_enabled()` — reads `LLM_MOCK` env var directly; confirms the mock/real branch point to check when live-testing both LLM states.
- `backend/db/connection.py::DEFAULT_DB_PATH` — path resolution walks up from `backend/db/connection.py`, independent of process cwd; relevant to confirming the fresh-volume seed path resolves correctly inside the container.
- Phase 3's `03-07-PLAN.md` → `VALIDATION.md` — the direct template for `04-VALIDATION.md`'s evidence-based, one-section-per-criterion format.

### Integration Points
- Port 8000 is the single entry point for static frontend + `/api/*` + `/api/stream/prices` — `backend/app/main.py` mounts static files last so it never shadows API routes; this ordering is what DEPLOY-02 verifies didn't regress.
- Docker named volume `finally-data` → `/app/db` — the persistence mechanism DEPLOY-03/D-04's persistence check targets.

</code_context>

<specifics>
## Specific Ideas

No UI/visual specifics — this is a verification-only, non-visual phase. The four implementation decisions above (fix-inline bug policy, evidence-based `04-VALIDATION.md`, three-tier `.env`/LLM verification depth, fresh-volume + persistence dual check) fully scope how the 6 success criteria get verified.

</specifics>

<deferred>
## Deferred Ideas

- **Wiring pytest/vitest/playwright into GitHub Actions CI** — came up implicitly via INTEGRATIONS.md noting no CI currently runs the test suites on push/PR. This phase confirms the suites pass locally/manually as the final gate; actually wiring CI is a new capability, not part of "verify the documented flow works," and belongs in a future phase if ever pursued. Not discussed directly with the user this session, but flagged here so it isn't silently assumed in scope.
- **Testing the real Massive/Polygon API path live** — would require obtaining a `MASSIVE_API_KEY`, which is not available in this environment. Deferred indefinitely, not just for this phase; see D-03.

### Reviewed Todos (not folded)
None — no pending todos matched this phase during `cross_reference_todos`.

</deferred>

---

*Phase: 4-Deployment Verification & Quality Gate*
*Context gathered: 2026-07-31*
