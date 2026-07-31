---
phase: 04-deployment-verification-quality-gate
plan: 03
subsystem: deployment
tags: [env-matrix, docker, llm-mock, openrouter, cerebras, gbm-simulator, massive, sse]

# Dependency graph
requires:
  - phase: 04-deployment-verification-quality-gate
    plan: 02
    provides: "the reusable `finally:latest` image (no rebuild needed), the in-container `create_market_data_source()` probe that replaces the non-emitted startup log line, and the `04-VALIDATION.md` artifact whose DEPLOY-04 slot this plan fills"
provides:
  - "DEPLOY-04 closed: all four documented `.env` states recorded at the depth CONTEXT.md D-03 specifies"
  - "Live proof that an empty/unset `MASSIVE_API_KEY` selects `SimulatorDataSource` inside a running container, and that its prices genuinely move (AAPL 183.88 → 175.68 across two reads; two SSE frames 501 ms apart)"
  - "Live proof that `LLM_MOCK=true` returns a byte-reproducible `[mock]`-prefixed response while holding only the invalid placeholder `unused-in-mock-mode` as its OpenRouter credential — a negative control, not a bare string match"
  - "Live proof that the real OpenRouter/Cerebras path works end-to-end: one call, HTTP 200, response neither `[mock]`-prefixed nor the `Sorry, I had trouble understanding` fallback"
  - "A documented-limitation record for the Massive branch (inspection only), with `factory.py:24-31` quoted, ABC conformance verified, and existing unit-test coverage cited"
  - "Confirmation that NO application source was modified — plan 04-04 does not need to re-verify QUAL-01/QUAL-02 on account of this plan"
affects: [04-04]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Express env-var variations as `docker run -e` overrides on throwaway containers, never by editing the user's `.env`"
    - "Prove a mock branch with a deliberately-invalid credential (negative control) rather than only asserting the mock marker — a real call under that credential would have produced the recognizable failure fallback instead"
    - "Reject the HTTP-200 failure fallback explicitly when asserting a real LLM call succeeded; status alone is insufficient because `/api/chat` never 5xxs"
    - "Read `.env` shape without leaking values: `grep -oE '^[A-Z_]+' .env`, and `[ -n \"$VAR\" ] && echo yes` inside the container instead of `docker exec ... env` / `docker inspect`"
    - "Record an untestable branch as a labelled `code inspection only` row plus a dedicated limitation subsection, never as a bare checkmark or an omission"

key-files:
  created: []
  modified:
    - .planning/phases/04-deployment-verification-quality-gate/04-VALIDATION.md

key-decisions:
  - "Reused plan 04-02's substitute probe for the market-data branch instead of trying to surface the `Market data source: GBM Simulator` log line — confirmed again that it is not emitted, kept it classified as an observability gap, and did not edit `backend/app/main.py`'s logging setup"
  - "Set `-e MASSIVE_API_KEY=` (empty string) rather than omitting it, so the simulator row exercises `factory.py`'s `.strip()`-falsy path explicitly; corroborated with a second container where the variable is entirely unset"
  - "Started the mock-state container with NO `--env-file` at all, so the real key never entered it — making 'no network call' provable rather than merely asserted"
  - "Pointed `--env-file` at the main checkout's repo-root `.env` (gitignored, absent from this worktree) rather than copying a secret-bearing file into the worktree"

patterns-established:
  - "A verification assertion that cannot be met as written is replaced with a stronger one and the substitution is documented — carried forward from plan 04-02 and applied again here"
  - "Untestable states get a labelled depth column and an explicit 'no check was relaxed' statement, so the evidence artifact never silently overstates coverage"

requirements-completed: [DEPLOY-04]

# Metrics
duration: 12min
completed: 2026-07-31
---

# Phase 4 Plan 03: `.env` Matrix Verification (DEPLOY-04) Summary

**All four documented `.env` states are now on the record at the depth CONTEXT.md D-03 specified — the GBM simulator and `LLM_MOCK=true` live-tested against a container that never held a valid OpenRouter key, the real OpenRouter/Cerebras path live-tested with exactly one call that cleared both the mock branch and the HTTP-200 failure fallback, and the Massive branch documented as inspection-only with its limitation stated rather than skipped — with zero defects found and zero application source touched.**

## Performance

- **Duration:** ~12 min
- **Started:** 2026-07-31T12:42:46Z
- **Completed:** 2026-07-31T12:55:10Z
- **Tasks:** 3
- **Files modified:** 0 created, 1 modified

## Accomplishments

- **DEPLOY-04 closed.** `04-VALIDATION.md` gained a four-row env-state matrix (`Env state | Verification depth | Command | Result | Status`) plus per-state detail tables, all pairing a literal command with its literal output.
- **Simulator default proven live, three independent ways.** The branch *input* (`MASSIVE_API_KEY` length `0`), the branch *output* (`create_market_data_source()` → `SimulatorDataSource`, executed inside the running container), and the *observable consequence* (prices actually moving: AAPL `183.88` → `175.68`, NFLX `600.95` → `580.93`; two SSE `data:` frames `501 ms` apart with `price`/`previous_price` inverting between them).
- **`LLM_MOCK=true` proven with a negative control, not a string match.** The container was started with **no `--env-file`** and `OPENROUTER_API_KEY=unused-in-mock-mode`. Under that credential a real call would have raised `LLMResponseError` and returned the canned `Sorry, I had trouble understanding the response from the AI model` fallback. Getting a `[mock]`-prefixed, portfolio-accurate, byte-reproducible response instead is only possible if no network call was attempted.
- **Mock mode still drives the real execution path.** `{"message":"buy AAPL"}` → one `executed` AAPL buy of `5.0` at `175.6`, and the follow-up `GET /api/portfolio` showed `cash_balance 9122.0` — exactly `10000.0 − 5 × 175.6`.
- **Real OpenRouter/Cerebras call succeeded on the first and only attempt.** Precondition `LLM_MOCK=[<unset>]` confirmed first; response `Your current cash balance is $10,000.00.` — HTTP 200, not `[mock]`-prefixed, not the failure fallback, and substantively responsive (it reported the exact `cash_balance` from the injected portfolio context and honored the "in one sentence" instruction). Container logs show no `LLMResponseError` and no traceback.
- **Massive branch documented, not skipped.** `factory.py:24-31` quoted verbatim with line references, `MassiveDataSource`'s conformance to the `MarketDataSource` ABC verified member by member, and the existing unit coverage cited (`tests/market/test_factory.py` — 3 Massive-side cases; `tests/market/test_massive.py` — 13 tests against a mocked `RESTClient`). Only the live network leg to Polygon remains unverified.
- **Zero leakage.** Both throwaway containers and both throwaway volumes removed and verified gone; `finally-data` never touched; no key value in any committed file.

## Measured Results

| Env state | Depth | Key command | Literal output |
|-----------|-------|-------------|----------------|
| Simulator default | live | `docker exec finally-env sh -c 'cd /app/backend && ./.venv/bin/python -c "...create_market_data_source(PriceCache())..."'` | `SimulatorDataSource` |
| Simulator default | live | `docker exec finally-env sh -c 'echo "MASSIVE_API_KEY length: ${#MASSIVE_API_KEY}"'` | `MASSIVE_API_KEY length: 0` |
| Simulator default | live | `curl -s http://localhost:8000/api/watchlist` × 2 | `AAPL 183.88` → `175.68`; `NFLX 600.95` → `580.93`; `NVDA 800.87` → `801.03` |
| Simulator default | live | `curl -sN --max-time 6 .../api/stream/prices \| head -6` | 2 frames, ts `1785501938.1040` → `1785501938.6052` (501 ms), each with `price` + `previous_price` |
| `LLM_MOCK=true` | live | `POST /api/chat {"message":"how is my portfolio doing?"}` | `200` — `{"message":"[mock] Portfolio snapshot: $10,000.00 total value ($10,000.00 cash available). You hold no open positions yet. Watching 10 ticker(s). ...","trades":[],"watchlist_changes":[]}` |
| `LLM_MOCK=true` | live | same request re-issued, no trade in between | byte-identical `message` |
| `LLM_MOCK=true` | live | `POST /api/chat {"message":"buy AAPL"}` | `{"message":"[mock] Buying 5 shares of AAPL as requested.","trades":[{"ticker":"AAPL","side":"buy","quantity":5.0,"price":175.6,"status":"executed","error":null}],...}` |
| `LLM_MOCK=true` | live | `docker exec finally-env sh -c 'echo "OPENROUTER_API_KEY is [${OPENROUTER_API_KEY-<unset>}]"'` | `OPENROUTER_API_KEY is [unused-in-mock-mode]` (negative control) |
| Real LLM | live ×1 | `docker exec finally-real sh -c 'echo "LLM_MOCK=[${LLM_MOCK:-<unset>}]"'` | `LLM_MOCK=[<unset>]` |
| Real LLM | live ×1 | `POST /api/chat {"message":"In one sentence, what is my current cash balance?"}` | `HTTP_STATUS=200` — `{"message":"Your current cash balance is $10,000.00.","trades":[],"watchlist_changes":[]}` |
| Real LLM | live ×1 | `docker logs --tail 40 finally-real` | uvicorn INFO only; exactly one `POST /api/chat ... 200 OK`; no `LLMResponseError`, no traceback |
| Real LLM | live ×1 | `curl -s http://localhost:8000/api/portfolio` after the call | `{"cash_balance":10000.0,"positions":[],"total_value":10000.0}` — no unintended auto-trade |
| Massive | **code inspection only** | read `backend/app/market/factory.py:24-31` | non-empty key → `MassiveDataSource(api_key=..., price_cache=...)`; empty/unset → `SimulatorDataSource` |

## Task Commits

1. **Task 1: Live-verify the simulator-default and `LLM_MOCK=true` states** — no commit (`<files>none</files>`; runtime probing only, `git status --short` empty afterwards)
2. **Task 2: One-shot live verification of the real OpenRouter/Cerebras path** — no commit (`<files>none</files>`; runtime probing only)
3. **Task 3: Inspect the Massive branch and record the DEPLOY-04 matrix** — `4f02a3c` (docs)

## Files Created/Modified

- `.planning/phases/04-deployment-verification-quality-gate/04-VALIDATION.md` — DEPLOY-04 section filled in (+221/−1; the single deletion is exactly the `_Pending — recorded by plan 04-03._` marker). Added: a secret-handling preamble, the four-row env-state matrix, a containers-under-test block with both `docker run` invocations and their container IDs, per-state detail tables for states 1–3, a State-4 inspection table with file/line citations, a `### Documented limitation: the Massive path` subsection, a carry-forward note on the non-emitted `Market data source:` log line, an inline-fixes block, and a cleanup table. `DEPLOY-01`, `DEPLOY-02`, `DEPLOY-03`, `QUAL-01`, `QUAL-02`, and `Sign-Off` are untouched.

## Source-Change Tracking (input to plan 04-04's re-verification gate)

**NO.** No file under `backend/app`, `backend/db`, or `frontend/src` was modified by this plan. Neither was `.env`, `.env.example`, `docker-compose.yml`, `Dockerfile`, `.dockerignore`, `scripts/*.ps1`, or any dependency manifest/lockfile. `git diff -- .env .env.example docker-compose.yml` produced no output, and `git status --short` showed exactly one modified file (`04-VALIDATION.md`) immediately before the single documentation commit.

**Consequence:** plan 04-04 does **not** need to re-run the backend or frontend suites on account of plan 04-03 — plan 04-01's QUAL-01 (208 passed) and QUAL-02 (18 files / 151 tests) numbers remain valid. Combined with plan 04-02's identical answer, no wave so far has touched application source; only plan 04-04 itself remains to be checked.

## Decisions Made

- **Reused plan 04-02's substitute probe instead of chasing the log line.** This plan's acceptance criterion expected `docker logs finally-env` to contain `Market data source: GBM Simulator`. Confirmed again that it is not emitted (the container's full log is uvicorn-only). Kept plan 04-02's classification — observability gap, not a defect — and did not edit `backend/app/main.py`'s logging setup, which would have been out of scope and would have triggered plan 04-04's re-verification gate for a cosmetic change. The substitution is disclosed in `04-VALIDATION.md`, not quietly applied.
- **Used `-e MASSIVE_API_KEY=` (empty string) rather than omitting the variable.** An omitted variable exercises the `os.environ.get(..., "")` default; an empty-string variable exercises the `.strip()`-falsy path. Both matter, so both were covered: `finally-env` had it set-but-empty (`length: 0`), `finally-real` had it entirely absent (`<unset>`), and both returned `SimulatorDataSource`.
- **Started the mock-state container with no `--env-file` whatsoever.** The plan's negative-control argument only holds if the real key is genuinely absent from that container's environment. Passing `--env-file` and then overriding with `-e OPENROUTER_API_KEY=unused-in-mock-mode` would have worked too, but leaving the file out entirely makes the claim airtight and keeps the real key out of two of the three live states.
- **Pointed `--env-file` at the main checkout's repo-root `.env`.** `.env` is gitignored and therefore absent from a worktree checkout; `.dockerignore` excludes it from the build context regardless. No secret-bearing file was written into the worktree.
- **Recorded the third mock request honestly.** The determinism check needed two issues of the same request; a third was issued to capture the status code and content type separately. All three returned the identical `message`, which strengthens rather than weakens the determinism claim — disclosed in the evidence rather than presented as two.

## Deviations from Plan

### Documented substitutions (no Rule 1–4 auto-fix triggered)

**1. [Assertion substitution] `Market data source: GBM Simulator` log line is not emitted**
- **Found during:** Task 1 (pre-flagged by plan 04-02's SUMMARY and by `04-VALIDATION.md`'s DEPLOY-02 deviation note)
- **Issue:** The plan's acceptance criterion required `docker logs finally-env` to print exactly `Market data source: GBM Simulator`. It prints nothing for that grep — the `logger.info` call exists at `backend/app/market/factory.py:30`, but uvicorn's default logging config does not propagate application-module INFO records to stdout.
- **Resolution:** Not relaxed, not skipped. Replaced with the strictly stronger in-container probe plan 04-02 established (`create_market_data_source()` executed inside the running container → `SimulatorDataSource`), plus a direct check of the branch *input* (`MASSIVE_API_KEY length: 0`) and the moving-price / SSE corroboration. The `Market data source: GBM Simulator` string still appears in `04-VALIDATION.md` — quoted from the source at `factory.py:29-31` in the State-4 inspection block, which is where it is load-bearing.
- **Files modified:** none (documentation only)
- **Commit:** `4f02a3c`

### Method deviations

- **Neither task's composite `<automated>` verify block was executed as a single shell line.** Both re-create and re-destroy a container/volume, and the worktree-isolated sandbox rejects compound commands of that shape (it also rejects `for`/`seq` polling loops and `2>&1` redirects). Every assertion inside them was instead run individually against the live containers, at strictly greater coverage: the composite blocks check only "logs contain GBM Simulator" + "response contains `[mock]`" and "response is not `[mock]` and not the fallback", whereas the individual runs additionally covered the branch input, the in-container source probe, price movement across two reads, SSE frame shape and cadence, mock determinism, the mock action path and its DB effect, the `LLM_MOCK` precondition, the log tail, the call count, and the no-auto-trade check.
- **Task 1's `<automated>` block's `grep -qv '\[mock\]'` idiom is unsound as written** and was not relied on: `grep -v` succeeds if *any* line lacks the substring, so it would pass on a `[mock]`-prefixed single-line JSON body only by accident of line splitting. The individual assertions checked the prefix directly on the parsed `message` value instead. Recorded here rather than silently worked around.

**Exactly one real `/api/chat` call was made.** No inline fix was required, so no re-verification call was spent. `docker logs --tail 40 finally-real` shows exactly one `POST /api/chat` line in the container's entire access log.

No application defect was found, so the CONTEXT.md D-01 fix-inline path was never triggered.

## Issues Encountered

- **The worktree started at the wrong base commit.** `git merge-base HEAD c648e08` resolved to `1f8b365`, an ancestor of the expected base, so the mandated `git reset --hard c648e08` correction fired at startup. HEAD was verified on the `worktree-agent-*` branch (not a protected ref) before any reset, per the HEAD-assertion protocol.
- **`.env` is absent from the worktree** (gitignored). Resolved by pointing `--env-file` at the main checkout's copy. Its shape was confirmed without exposing values: `grep -oE '^[A-Z_]+' .env` → `OPENROUTER_API_KEY` and nothing else — so no `LLM_MOCK` line and no `MASSIVE_API_KEY` line, exactly as the plan's facts stated.
- **`finally-real` was not ready on the first health poll** (`curl` exit 56, `HTTP 000` — connection refused) and was ready on the second. Normal container boot latency, not a defect; recorded in `04-VALIDATION.md` for reproducibility.
- **The sandbox rejects `for`/`seq` polling loops, `2>&1` redirects, and multi-statement compound commands** in a worktree-isolated agent. Health readiness was therefore polled by repeated single `curl` invocations, and logs were read in full rather than piped through `grep` with a redirect. Environment quirk, not an app defect. Worth knowing for plan 04-04.
- **AAPL and NFLX moved −4.46% and −3.33% between the two watchlist reads.** Initially surprising against the expected sub-cent GBM drift, but this is the simulator's documented "occasional random events — sudden 2-5% moves on a ticker for drama" behavior (`planning/PLAN.md` §6). Not a defect; it strengthens the moving-prices assertion.

## Known Stubs

None. This plan wrote no code and introduced no placeholder values — it ran containers, probed them, inspected source, and recorded.

## Threat Flags

None. This plan introduced no new network endpoint, auth path, file-access pattern, or schema change. The threat register's mitigations were carried out as planned:

- **T-04-12** (key disclosure): neither `docker exec ... env` nor `docker inspect` was ever run. The only env probes used the narrow `echo "VAR=[${VAR:-<unset>}]"` form or a presence-only test (`[ -n "$OPENROUTER_API_KEY" ] && echo yes`). `grep -icE "sk-or-|sk-[A-Za-z0-9]{20}"` over `04-VALIDATION.md` → `0`.
- **T-04-13** (prompt content, disposition `accept`): the single real call sent the default seeded context ($10,000 simulated cash, zero positions, the 10 default tickers) — no real financial data, no PII, no credentials.
- **T-04-14** (auto-executed trades from a real response): the prompt was a read-only question; the response carried empty `trades`/`watchlist_changes`, and `GET /api/portfolio` after the call confirmed `cash_balance 10000.0` with zero positions. The throwaway `finally-real-data` volume was deleted regardless.
- **T-04-15** (repeated real calls / cost): exactly one, verified in the container access log.
- **T-04-16** (mock/real confusion): asserted in both directions — prefix required present in State 2, required absent in State 3, and the `Sorry, I had trouble understanding` fallback explicitly rejected in State 3.
- **T-04-17** (evidence repudiation): the Massive row carries the literal depth label `code inspection only` with `factory.py` line citations and a dedicated limitation subsection.
- **T-04-18** (`finally-data` destruction): only `finally-env` / `finally-real` and `finally-env-data` / `finally-real-data` were created and destroyed. No `docker volume prune`, no `docker system prune`, no operation against `finally` / `finally-data`.
- **T-04-SC** (package installs): nothing installed, nothing rebuilt — the `finally:latest` image from plan 04-02 was reused.

## User Setup Required

None. Docker Desktop was already running and no configuration changed. The host's Docker state after this plan is byte-for-byte what it was before it: same four unrelated exited containers, same single `finally-data` volume, same `finally:latest` image.

**One cost note:** this plan spent exactly one real OpenRouter/Cerebras API call (model `openrouter/openai/gpt-oss-120b`, `reasoning_effort="low"`, one short prompt and a one-sentence reply). That was the deliberate, user-approved one-time exception per CONTEXT.md D-03 and is not repeatable by any automated test in the repo.

## Next Phase Readiness

- **Plan 04-04 (DEPLOY-03 + sign-off) is unblocked.** No container named `finally` exists, so `start_windows.ps1` will hit its "absent" branch first. The `finally-data` volume is untouched and still holds the user's dev-session data, so the persistence half of CONTEXT.md D-04 can be verified against real pre-existing data. `finally:latest` (`7da465e8a6a2`, 885MB) is current and needs no rebuild.
- **Re-verification gate answer: NO.** Plan 04-03 modified no application source, so QUAL-01/QUAL-02 need no re-run on its account. Both plan 04-02 and plan 04-03 answered NO; plan 04-04 must still check itself.
- **Environment carry-forwards for 04-04:** (a) the `Market data source: ...` startup log line is not emitted — use the in-container `create_market_data_source()` probe; (b) the sandbox rejects `for`/`seq` loops, `2>&1` redirects, and multi-statement compound commands, so plan `<automated>` one-liners must be decomposed; (c) in-container app-level Python imports need `/app/backend/.venv/bin/python`, not a bare `python`.
- **`04-VALIDATION.md` now has exactly one `_Pending` marker left** (line 294, DEPLOY-03, owned by plan 04-04), plus the `## Sign-Off` line to finalize.

## Self-Check: PASSED

| Claim | Check | Result |
|-------|-------|--------|
| `04-VALIDATION.md` DEPLOY-04 filled | `grep -c "^## DEPLOY-04"` | `1` |
| 04-03 placeholder removed | `grep -c "_Pending — recorded by plan 04-03"` | `0` |
| Simulator evidence present | `grep -c "GBM Simulator"` | `5` |
| Mock evidence present | `grep -n "\[mock\]"` | found at lines 321, 385, 387 (plus DEPLOY-02's pre-existing line 195) |
| Massive depth label present | `grep -c "code inspection only"` | `3` |
| Massive source cited | `grep -c "factory.py"` | `12` |
| No secret material | `grep -icE "sk-or-\|sk-[A-Za-z0-9]{20}"` | `0` |
| Only DEPLOY-03's placeholder remains | `grep -n "_Pending"` | 1 hit: line 294 (plan 04-04) |
| `.env` / `.env.example` / `docker-compose.yml` untouched | `git diff -- .env .env.example docker-compose.yml` | no output |
| Only the evidence file changed | `git status --short` (pre-commit) | ` M .planning/.../04-VALIDATION.md` — one file |
| Task 3 commit exists | `git rev-parse --short HEAD` | `4f02a3c` (`1 file changed, 221 insertions(+), 1 deletion(-)`) |
| No accidental deletions in the commit | `git diff --diff-filter=D --name-only HEAD~1 HEAD` | empty |
| Throwaway containers gone | `docker ps -a --format "{{.Names}}"` | `prelegal-frontend-1` / `prelegal-backend-1` / `kanban-studio` / `keen_mayer` — no `finally-env`, no `finally-real` |
| Throwaway volumes gone | `docker volume ls --format "{{.Name}}"` | `finally-data` only |
| Real `finally-data` untouched | `docker volume ls` before vs. after | present before, present after |
| Exactly one real LLM call | `docker logs --tail 40 finally-real` | one `POST /api/chat ... 200 OK` line |

---
*Phase: 04-deployment-verification-quality-gate*
*Completed: 2026-07-31*
