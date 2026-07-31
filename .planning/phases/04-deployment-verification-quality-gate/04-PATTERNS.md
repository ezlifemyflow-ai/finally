# Phase 4: Deployment Verification & Quality Gate - Pattern Map

**Mapped:** 2026-07-31
**Files analyzed:** 6 (1 definitely created, 4 conditionally modified, 1 class of plan/summary artifacts)
**Analogs found:** 6 / 6

> **Read this first (planner):** this is a *verification* phase. Four of the six files below are
> touched **only if verification uncovers a real defect** (CONTEXT.md D-01). The patterns for those
> four are therefore "what a correct fix must look like and what its twin file constrains it to,"
> not "what to build." The one file that will definitely be authored is the evidence artifact — and
> its filename has a collision problem, documented in **Blocking Finding** below.

---

## Blocking Finding: `04-VERIFICATION.md` is a reserved GSD filename

CONTEXT.md D-02 instructs this phase to author
`.planning/phases/04-deployment-verification-quality-gate/04-VERIFICATION.md`.

That exact path is the output slot of the `gsd-verifier` agent, not a free-form phase artifact:

- `.claude/get-shit-done/bin/lib/commands.cjs:791` — `filePath = path.join(phaseDir, `${padded}-VERIFICATION.md`)`
- `.claude/get-shit-done/bin/gsd-tools.cjs:94` — `scaffold verification --phase <N>  Create VERIFICATION.md template`
- `.claude/get-shit-done/templates/verification-report.md:3` — "Template for `.planning/phases/XX-name/{phase_num}-VERIFICATION.md`"
- `.claude/get-shit-done/templates/planner-subagent-prompt.md:31` — `@.planning/phases/{phase_dir}/{phase_num}-VERIFICATION.md`

Every prior phase already has one, machine-generated (`01-VERIFICATION.md`, `02-VERIFICATION.md`,
`03-VERIFICATION.md` — all carry `verified:`/`score:`/`overrides_applied:` frontmatter). If this
phase's execution writes hand-authored evidence to `04-VERIFICATION.md`, the subsequent
`/gsd:verify-work` run will overwrite it and the phase's primary deliverable is lost.

**What CONTEXT.md actually points at as the precedent:** D-02 and the `<canonical_refs>` line both say
*"Phase 3's `03-07-PLAN.md` / `VALIDATION.md`"*. In this repo that artifact is
`.planning/phases/03-frontend-test-coverage/03-VALIDATION.md` — the **hand-authored, execution-updated**
evidence file. `03-VERIFICATION.md` is the machine one. The precedent the user described is
`XX-VALIDATION.md`, and the filename in D-02 is the mismatch.

**Recommended resolution for the planner (surface to the user, do not silently pick):** author the
evidence into `04-VALIDATION.md` (matching phases 2 and 3, collision-free), and let
`/gsd:verify-work` own `04-VERIFICATION.md`. If the literal D-02 filename must be honored, the plan
must state that `/gsd:verify-work` will clobber it and pick a non-colliding name such as
`04-DEPLOYMENT-EVIDENCE.md`.

---

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `04-VERIFICATION.md` (per D-02; see Blocking Finding) | evidence artifact / doc | batch report | `.planning/phases/03-frontend-test-coverage/03-VALIDATION.md` (structure) + `01-VERIFICATION.md` (evidence-table style) | exact |
| `scripts/start_windows.ps1` (fix-only) | config / operational script | event-driven CLI, idempotent state machine | `scripts/start_mac.sh` | exact (1:1 functional twin) |
| `scripts/stop_windows.ps1` (fix-only) | config / operational script | event-driven CLI, idempotent teardown | `scripts/stop_mac.sh` | exact (1:1 functional twin) |
| `docker-compose.yml` (fix-only) | config | declarative container spec | `test/docker-compose.test.yml` | exact (same schema, richer sibling) |
| `Dockerfile` (fix-only) | config / build | batch multi-stage build | none in-repo (single Dockerfile); constrained by `backend/db/connection.py` + `backend/app/main.py` path walk-up | no analog — see "No Analog Found" |
| `04-01-PLAN.md` / `04-01-SUMMARY.md` (etc.) | plan / summary doc | batch report | `03-07-PLAN.md` (gate-plan shape), `02-02-SUMMARY.md` (fix-with-evidence shape) | exact |

---

## Pattern Assignments

### `04-VERIFICATION.md` / `04-VALIDATION.md` (evidence artifact, batch report)

**Analog:** `.planning/phases/03-frontend-test-coverage/03-VALIDATION.md`
**Secondary analog (table style):** `.planning/phases/01-repository-hygiene-documentation-accuracy/01-VERIFICATION.md`

**Frontmatter pattern** (`03-VALIDATION.md` lines 1-8) — hand-authored artifacts use `phase`/`slug`/
`status`/`created`, *not* the verifier's `verified`/`score`/`overrides_applied`:

```yaml
---
phase: 3
slug: frontend-test-coverage
status: complete
nyquist_compliant: true
wave_0_complete: true
created: 2026-07-30
---
```

**One-row-per-criterion evidence table** (`01-VERIFICATION.md` lines 20-28) — the exact shape D-02
asks for ("actual command(s) run and the actual output/result, not just a checkmark"). Note the
Evidence column always contains a literal command and its literal output, with the arrow separator:

```markdown
| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | `git ls-files` lists zero files under `test/node_modules/` | ✓ VERIFIED | `git ls-files test/node_modules \| wc -l` → `0` (was 64) |
| 3 | `db/finally.db` still exists on disk and is functional | ✓ VERIFIED | `test -f db/finally.db` succeeds, 81920 bytes on disk; backend pytest suite ran clean against its own tmp_path DBs |
```

**Behavioral spot-check table** (`01-VERIFICATION.md` lines 64-69) — the right shape for the
QUAL-01/QUAL-02 suite rows and for the `.env`-matrix rows:

```markdown
| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Backend suite green at/above 192-passing baseline | `cd backend && uv run --extra dev pytest -q` | `192 passed, 192 warnings in 6.45s` | ✓ PASS |
| Frontend suite green | `cd frontend && npm test` | `5 test files passed, 17 tests passed` | ✓ PASS |
```

**Measured-numbers sign-off** (`03-VALIDATION.md` lines 110-116) — the closing block. Every claim
carries a number; caveats and non-obvious exclusions are stated rather than omitted:

```markdown
**Approval:** ✅ signed off 2026-07-30 on measured results (plan 03-07).

- `cd frontend && npm test` → **18 test files passed (18), 151 tests passed (151), 0 failures**, duration **3.61s**.
- `cd frontend && npx tsc --noEmit` → **exit 0**.
- `frontend/src/test/rechartsStubs.tsx` was **not** collected as a suite (no `.test.` infix), so the 18 files are exactly the 5 pre-existing + 13 added by this phase.
```

**Explicitly-documented limitation pattern** — required by D-03 for the un-testable Massive path.
Precedent: `01-VERIFICATION.md` line 85 (`### Human Verification Required` → "None. ..."), and the
deviation-narration style of `03-VALIDATION.md` lines 77-82, which explains *why* a check was run
differently rather than silently substituting it:

```markdown
Checks 3 and 4 were run with anchored patterns rather than the plan's bare substring greps.
The bare form matched one extra path ... in both cases the match is the module's own usage-example
docstring ... not executable code. ... The underlying invariants hold unconditionally; no check was
relaxed to accommodate a failure.
```

Copy this tone for the Massive-path section: state the limitation, state what *was* inspected
(`backend/app/market/factory.py` lines 27-32, below), and state explicitly that no check was relaxed.

**Sections to include, mapped 1:1 to ROADMAP criteria** — CONTEXT.md D-02 says "one section per one of
the 6 ROADMAP success criteria." ROADMAP lists 5 numbered criteria covering 6 requirement IDs
(DEPLOY-01..04, QUAL-01, QUAL-02); criterion 5 covers both QUAL IDs. Split criterion 5 into two
sections to reach six, or map sections to requirement IDs — either is defensible, but state which.

---

### `scripts/start_windows.ps1` (config/operational script, idempotent state machine — fix-only)

**Analog:** `scripts/start_mac.sh` — a deliberate line-for-line functional twin. It is the ground truth
for *intended* semantics; any corrective edit to the `.ps1` should reproduce the `.sh`'s behavior, not
invent new behavior.

**Twin structure to preserve** (`start_mac.sh` lines 17-20 ≡ `start_windows.ps1` lines 28-31) — the
same four constants, same names, same values:

```bash
IMAGE_NAME="finally"; CONTAINER_NAME="finally"; VOLUME_NAME="finally-data"; PORT=8000
```

**Three-branch idempotency state machine** (`start_windows.ps1` lines 60-78) — the exact logic
DEPLOY-03 verifies. Read it as the contract; a fix must keep all three branches:

```powershell
$running = docker ps --filter "name=^/$ContainerName$" --format "{{.Names}}"
if ($running -eq $ContainerName) {
    Write-Host "Container '$ContainerName' is already running."
} else {
    $existing = docker ps -a --filter "name=^/$ContainerName$" --format "{{.Names}}"
    if ($existing -eq $ContainerName) {
        docker start $ContainerName | Out-Null
    } else {
        docker run -d --name $ContainerName -p "${Port}:8000" --env-file $EnvFile -v "${VolumeName}:/app/db" $ImageName | Out-Null
    }
}
```

**Error-handling pattern already in the file** (lines 26, 44-50) — `$ErrorActionPreference = "Stop"`
plus an explicit `$LASTEXITCODE` check after the one long-running native command. If a fix adds
another native call whose failure matters, follow the same `$LASTEXITCODE` guard rather than relying
on `$ErrorActionPreference` alone:

```powershell
$ErrorActionPreference = "Stop"
...
docker build -t $ImageName $RepoRoot
if ($LASTEXITCODE -ne 0) { Write-Error "Docker build failed."; exit $LASTEXITCODE }
```

**Preflight-guard pattern** (lines 36-40) — missing prerequisite ⇒ `Write-Warning` twice with a
remediation instruction, then `exit 1`. Reuse verbatim if a fix needs another guard:

```powershell
if (-not (Test-Path $EnvFile)) {
    Write-Warning "No .env file found at $EnvFile"
    Write-Warning "Copy .env.example to .env and add your OPENROUTER_API_KEY before starting."
    exit 1
}
```

**Doc-comment pattern** (lines 1-20) — a PowerShell comment-based help block with
`.SYNOPSIS`/`.DESCRIPTION`/`.PARAMETER`/`.EXAMPLE` in which the `.DESCRIPTION` *states the idempotency
contract as a bullet list*. This block is itself part of what DEPLOY-03 verifies (it makes the claim
under test). If behavior is corrected, the claim in this block must be corrected in the same commit —
that mirrors HYG-03's "doc must match actual behavior" precedent from Phase 1.

**Divergences from the `.sh` twin worth checking during verification** (hypotheses to test, not
findings): the `.ps1` filter uses `name=^/finally$` while the `.sh` uses `name=^finally$`;
`stop_windows.ps1` sets no `$ErrorActionPreference` while `start_windows.ps1` does; `docker images -q`
can return multiple lines when tags collide. Each is a plausible defect surface, none is confirmed.

---

### `scripts/stop_windows.ps1` (config/operational script, idempotent teardown — fix-only)

**Analog:** `scripts/stop_mac.sh` — again a 1:1 twin.

**Early-exit-when-absent pattern** (`stop_windows.ps1` lines 17-21) — the property DEPLOY-03's
"run twice" check exercises. The second run takes this branch and must exit `0`:

```powershell
$existing = docker ps -a --filter "name=^/$ContainerName$" --format "{{.Names}}"
if ($existing -ne $ContainerName) {
    Write-Host "Container '$ContainerName' does not exist. Nothing to do."
    exit 0
}
```

**Volume-preservation invariant** (line 29, and the `.DESCRIPTION` at lines 6-9): the script stops and
`rm`s the container but never touches `finally-data`. The closing line
`"Stopped. Data volume 'finally-data' was left intact."` is the user-visible assertion of that
invariant — D-04's persistence check verifies it is true. Any fix must not introduce
`docker volume rm` or `docker rm -v`.

---

### `docker-compose.yml` (config, declarative container spec — fix-only)

**Analog:** `test/docker-compose.test.yml` — same schema, already carries the extra machinery the
root file lacks.

**Root file's current spec** (`docker-compose.yml` lines 4-24) — named volume `finally-data:/app/db`,
`env_file: .env`, `8000:8000`, `restart: unless-stopped`. It is the declarative equivalent of the
scripts' `docker run`; the two must agree on volume name, mount path, and port or DEPLOY-03's
"correct volume/port mapping" is violated by whichever one drifted.

**Healthcheck pattern to copy** (`test/docker-compose.test.yml` lines 50-55) — the repo's own
in-container reachability probe, dependency-free (stdlib `urllib`, no `curl` in the slim image):

```yaml
healthcheck:
  test: ["CMD", "python", "-c", "import urllib.request; urllib.request.urlopen('http://localhost:8000/api/health')"]
  interval: 2s
  timeout: 3s
  retries: 30
  start_period: 5s
```

Note: the runtime image is `python:3.12-slim` and has **no `curl`**. Any in-container probe used for
DEPLOY-02 evidence must use this `python -c "import urllib.request..."` form; `curl` only works from
the host.

**Throwaway-volume pattern for D-04's fresh-volume test** (`test/docker-compose.test.yml` lines 15-19
+ line 77) — the repo already has a precedent for deliberately isolating a test DB from `finally-data`,
including the rationale comment. Mirror both the mechanism and the comment style:

```yaml
# The app's DB is intentionally NOT bind-mounted to the repo's `db/`
# volume -- it uses a throwaway named volume scoped to this compose
# project so every test run starts from a clean, freshly-seeded database
# ($10k cash, 10 default tickers, no positions) and never touches
# `finally-data` (the real dev/prod volume).
volumes:
  finally-test-data:
```

**`.env`-matrix override pattern** (`test/docker-compose.test.yml` lines 42-45) — how this repo already
expresses the three env states without editing the real `.env`. Reuse for D-03's matrix rather than
mutating the user's `.env`:

```yaml
environment:
  - LLM_MOCK=true
  - OPENROUTER_API_KEY=unused-in-mock-mode
  - MASSIVE_API_KEY=
```

---

### `Dockerfile` (config/build, batch multi-stage — fix-only)

**No analog** — there is exactly one Dockerfile in the repo. Its behavior is instead *constrained* by
two backend files, and any corrective edit must preserve those constraints.

**Sibling-layout constraint** (`Dockerfile` lines 33-48, and its own rationale comment): `backend/` is
copied to `/app/backend` and the static export to `/app/frontend/out` specifically so the walk-up path
logic resolves identically in the container and in local dev.

```dockerfile
WORKDIR /app/backend
COPY backend/ ./
RUN uv sync --frozen --no-editable
COPY --from=frontend-build /frontend/out /app/frontend/out
```

The consumer of that layout (`backend/app/main.py` lines 132-134) — three `.parent` hops from
`app/main.py` land on `/app`, then `frontend/out`:

```python
frontend_dir = Path(__file__).resolve().parent.parent.parent / "frontend" / "out"
if frontend_dir.is_dir():
    app.mount("/", StaticFiles(directory=str(frontend_dir), html=True), name="static")
else:
    logger.warning("Frontend static export not found at %s -- '/' will 404.", frontend_dir)
```

**Route-ordering constraint that DEPLOY-02 verifies didn't regress** (`backend/app/main.py` lines
115-134): five `include_router` calls, then the `app.mount("/")` **last**. A `/` that serves HTML while
`/api/health` 404s is the exact failure this ordering prevents.

**Lockfile constraint:** `RUN uv sync --frozen --no-editable` (line 46) means a change to
`backend/uv.lock` or `pyproject.toml` breaks the build hard rather than silently resolving. Phase 3
already asserted zero dependency drift (`03-VALIDATION.md` line 71); this phase inherits that.

---

### `04-XX-PLAN.md` / `04-XX-SUMMARY.md` (plan/summary docs, batch report)

**Plan analog:** `.planning/phases/03-frontend-test-coverage/03-07-PLAN.md` — the closest existing plan
to this phase's work, because it *is* a pure gate/verification plan (run the suites, audit invariants,
record measured numbers) with no feature construction.

Reusable structural elements from it:

- `must_haves.truths` written as falsifiable sentences, not intentions (lines 13-18):
  `"npm test passes with 0 failures across all 18 frontend test files in one run, not just file by file"`
- `key_links` connecting the produced evidence to the thing it gates (lines 23-31), e.g.
  `from: "the new .test.tsx files" → to: "next build type-checking (Phase 4 DEPLOY-01)" via: "npx tsc --noEmit as an explicit gate"`
- A `<verification>` block of numbered, literally-runnable commands (lines 236-243)
- **The anti-fudging rule** (lines 193-195) — copy this instruction verbatim into every task of this
  phase, because it is exactly D-01's guardrail in plan form:
  > "If any of the six checks fails, do NOT edit the check to match reality — report the violation and stop."
- A `<threat_model>` table with STRIDE IDs and dispositions (lines 214-233)

**Plan analog for the "scope guard" idiom:** `01-01-PLAN.md` line 55 — a one-paragraph negative-scope
statement inside `<objective>`. Directly applicable to D-01's "fix inline, but only real defects":

```
Scope guard: This is hygiene-only. Do NOT delete any file from the working tree, do NOT modify
`.gitignore` or `test/.gitignore` (they already have the needed rules), and do NOT change any
application code.
```

**Plan analog for pre-established facts:** `01-01-PLAN.md` lines 72-83, a
`<facts_verified_during_planning>` block ("These were confirmed against the live repo during planning.
Use them; do not re-derive from scratch."). High-value here — Docker state (does the `finally` image
exist? is `finally-data` present? is a container running?) should be captured at plan time so the
executor's idempotency test starts from a known state instead of an ambiguous one.

**Summary analog:** `02-02-SUMMARY.md` — the template for reporting a small corrective edit *with*
evidence. Sections to reproduce: `## Verification` as a numbered list of commands with their literal
outputs (lines 97-105), `## Deviations from Plan`, `## Issues Encountered` (line 92 shows the tone:
narrate an anomaly and what was done about it), and `## Self-Check: PASSED` with a FOUND-per-artifact
list (lines 133-142).

---

## Shared Patterns

### Evidence discipline: a measured number or a literal output, never a bare checkmark
**Source:** `01-VERIFICATION.md` lines 20-28 and 64-69; `03-VALIDATION.md` lines 110-116
**Apply to:** every section of the evidence artifact, and every `## Verification` block in summaries
Every row pairs a command with its actual output (`192 passed, 192 warnings in 6.45s`, `→ 0 (was 64)`,
`exit 0`, `81920 bytes`). D-02 makes this the phase's whole point.

### Never relax a check to make it pass
**Source:** `03-07-PLAN.md` lines 193-195 and 232 (threat `T-03-15`: "VALIDATION.md is updated with the
MEASURED result. Task 2 explicitly forbids editing a check to match a failing reality — a violation is
reported, not papered over.")
**Apply to:** all six criteria. Under D-01 a failing check triggers a *fix to the artifact under test*,
then a re-run — never a loosened assertion. If a fix would require a design tradeoff rather than a
bugfix, D-01 says stop and ask.

### Negative-control verification
**Source:** `02-02-SUMMARY.md` line 39 (`patterns-established`) and line 105
**Apply to:** any inline fix made under D-01
> "Negative-control verification: temporarily revert the production change to prove the new test
> actually fails, then restore."

Concretely (line 105): the change was reverted, the test was observed to fail with a specific
assertion, the change was re-applied, and `git status --short` confirmed the file was byte-identical
to its committed state. For a script fix, the equivalent is: demonstrate the broken behavior *before*
the edit, apply the edit, demonstrate the corrected behavior, and record both.

### API-truth over UI-truth for assertions
**Source:** `test/tests/helpers.ts` lines 101-107
**Apply to:** DEPLOY-02 and D-04 evidence (fresh-seed $10k / 10 tickers, persistence check)
```typescript
/** Reads the authoritative portfolio state straight from the REST API
 * (bypassing any UI rounding/formatting) so trade-math assertions can be
 * exact rather than string-parsed off the DOM. */
export async function apiPortfolio(page: Page): Promise<ApiPortfolio> {
  const res = await page.request.get("/api/portfolio");
  if (!res.ok()) throw new Error(`GET /api/portfolio failed: ${res.status()}`);
  return res.json();
}
```
Take fresh-seed and persistence evidence from `GET /api/portfolio` and `GET /api/watchlist`, not from
a screenshot.

### Env-var branch points to cite for the code-inspection-only verifications
**Source:** `backend/app/market/factory.py` lines 17-32 — the Massive selection logic D-03 requires be
verified by inspection (no key available):
```python
api_key = os.environ.get("MASSIVE_API_KEY", "").strip()
if api_key:
    logger.info("Market data source: Massive API (real data)")
    return MassiveDataSource(api_key=api_key, price_cache=price_cache)
else:
    logger.info("Market data source: GBM Simulator")
    return SimulatorDataSource(price_cache=price_cache)
```
Note both branches emit a distinct `logger.info` line — `docker logs finally | grep "Market data source"`
is therefore *runtime* evidence for the simulator branch, not just source inspection.

**Source:** `backend/app/api/chat.py` lines 59-62 and 78-81 — the `LLM_MOCK` branch point:
```python
def _llm_mock_enabled() -> bool:
    """Whether LLM_MOCK mode is active. Re-read per request (not cached at
    import time) so tests can toggle it via monkeypatch.setenv per-test."""
    return os.environ.get("LLM_MOCK", "").strip().lower() == "true"
```
Because it is re-read per request, the mock/real distinction is observable at request time; the
comparison is `.strip().lower() == "true"`, so `LLM_MOCK=false` (the `.env.example` default, line 9)
and an unset var are equivalent.

### Docs and behavior are corrected in the same change
**Source:** Phase 1 HYG-03 (`01-VERIFICATION.md` lines 26-27, 44) — a stale doc claim was treated as a
defect in its own right, and the fix was verified against the actual implementation line-by-line.
**Apply to:** the `.SYNOPSIS`/`.DESCRIPTION` blocks in both `.ps1` scripts and the rationale comments
in `Dockerfile` / `docker-compose.yml`. If verification proves a documented claim false, correcting
the doc is in scope under D-01 even when no code change is needed.

### Cleanup of temporary verification artifacts
**Source:** `test/docker-compose.test.yml` lines 15-19 (throwaway volume, never touches `finally-data`)
and its usage note at lines 22-23 (`docker compose -f test/docker-compose.test.yml down -v`)
**Apply to:** D-04's fresh-volume test. The repo's precedent is a *separately named* volume plus an
explicit teardown command documented next to the setup command — not reuse-and-reset of the real one.

---

## No Analog Found

| File | Role | Data Flow | Reason |
|------|------|-----------|--------|
| `Dockerfile` | config / build | batch | Only one Dockerfile exists; no sibling to copy from. Constraints come from its consumers (`backend/app/main.py` path walk-up, `backend/db/connection.py` `DEFAULT_DB_PATH`, `uv sync --frozen`) rather than from an analog — see its Pattern Assignment above. |
| Real-LLM one-shot live test (D-03) | manual verification procedure | request-response | No precedent: the project deliberately excludes the real LLM path from all automated tests (`CLAUDE.md` constraints; `test/docker-compose.test.yml` runs `LLM_MOCK=true` only). This is a first-of-its-kind manual step; the planner should specify the exact prompt, the expected observable (a non-mock response body + absence of the mock's deterministic phrasing), and that it is **not** added to any suite. |
| Windows-host idempotency harness | test / procedure | event-driven | No existing test runs the `.ps1` scripts. Playwright covers the app, never the scripts. The "run it twice and diff the observable state" procedure must be authored fresh; `docker ps -a --filter name=^/finally$ --format "{{.Status}}"` plus `docker volume inspect finally-data` are the natural state probes, mirroring the filters the scripts themselves use. |

---

## Metadata

**Analog search scope:** `.planning/phases/01-*`, `.planning/phases/02-*`, `.planning/phases/03-*`,
`.claude/get-shit-done/{bin,templates,references}`, repo root (`Dockerfile`, `docker-compose.yml`,
`.env.example`), `scripts/`, `test/`, `backend/app/{main.py,api/chat.py,market/factory.py}`
**Files scanned:** 21 read in full or targeted-range; ~40 matched by grep/glob
**Pattern extraction date:** 2026-07-31
