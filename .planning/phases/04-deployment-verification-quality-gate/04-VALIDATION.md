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

**Recorded by plan 04-02 on 2026-07-31.**

### Docker daemon availability

The daemon was **down** when this phase was planned; it was confirmed up before any build work.

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Docker daemon reachable (Client **and** Server both report) | `docker version` | `Client: Version: 29.6.2 / API version: 1.55 / OS/Arch: windows/amd64 / Context: desktop-linux` and `Server: Docker Desktop 4.83.0 (234302) / Engine: Version: 29.6.2 / API version: 1.55 (minimum version 1.40) / OS/Arch: linux/amd64` | ✓ PASS |

### Pre-existing Docker inventory (before-state)

Captured before any build or run, so this plan's cleanup assertions have a real baseline to compare
against. This is **not** a clean-slate host — `finally:latest` and `finally-data` already existed from
prior dev use and were deliberately left in place.

| Command | Output |
|---------|--------|
| `docker images --format "{{.Repository}}:{{.Tag}} {{.ID}} {{.Size}}"` | `finally:latest cb50a19c88b7 884MB` / `prelegal-frontend:latest 054af9579fcf 1.78GB` / `prelegal-backend:latest 6c72144333aa 561MB` / `kanban-studio:latest 61487f4163ac 408MB` |
| `docker ps -a --format "{{.Names}} \| {{.Status}} \| {{.Ports}}"` | `prelegal-frontend-1 \| Exited (0) 7 days ago \|` / `prelegal-backend-1 \| Exited (143) 7 days ago \|` / `kanban-studio \| Exited (255) 8 days ago \| 0.0.0.0:8000->8000/tcp` / `keen_mayer \| Exited (255) 8 days ago \| 8000/tcp` |
| `docker volume ls --format "{{.Name}}"` | `finally-data` (the only volume on the host) |
| `docker volume ls --format "{{.Name}}" \| grep -c '^finally-data$'` | `1` — **`finally-data` existed beforehand: YES** |
| `docker ps -a --format "{{.Names}}" \| grep -c '^finally$'` | `0` — **a container named `finally` existed beforehand: NO** |
| `docker ps --format "{{.Names}} {{.Ports}}"` | no output — nothing running, host port 8000 free |

### Build

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Multi-stage build succeeds end-to-end | `docker build -t finally .` (run from the repo root, matching the `$RepoRoot` context `scripts/start_windows.ps1` passes) | **exit 0**; final lines `#25 exporting manifest sha256:80a30c4e6013f936fb1cdeb8b291f16006e505ef053d7d1f86c4e234a2af56b8 0.0s done` / `#25 exporting config sha256:45195a699498dd45eadf04bcb61ba2b536505e8db7158e2eb89b003ccb5dfa7f 0.0s done` / `#25 exporting manifest list sha256:1c55f6ac43f0b770f8e31db46c0f5b503b52deb34a21c2c3e7dd1590f9751d3e 0.0s done` / `#25 naming to docker.io/library/finally:latest done` / `#25 DONE 7.7s` | ✓ PASS |
| Build wall-clock duration | started `2026-07-31T12:15:59Z`, image `CreatedAt 2026-07-31 21:17:11 +0900 KST` (= `12:17:11Z`) | **~72 seconds** | ✓ PASS |
| Resulting image identity | `docker images finally --format "{{.Repository}}:{{.Tag}} {{.ID}} {{.CreatedAt}} {{.Size}}"` | `finally:latest 1c55f6ac43f0 2026-07-31 21:17:11 +0900 KST 885MB` | ✓ PASS |
| Exit code captured explicitly | `docker build -q -t finally .` then `echo "EXIT=$?"` | `sha256:7da465e8a6a2d97147b1b22b7d6b693135b8e39bc31f8525bf2b4a08e058a019` then `EXIT=0` | ✓ PASS |
| `Dockerfile` / `.dockerignore` untouched (no "make it pass" edit) | `git status --short -- Dockerfile .dockerignore` | no output (empty) | ✓ PASS |

**Cache status of the recorded evidence.** The recorded run was a **normal (non-`--no-cache`) build in
which both stages genuinely executed** — it was not a no-op cache replay, so no `--no-cache` re-run was
needed (and CONTEXT.md's discretion note explicitly asks not to rebuild redundantly). Proof that real
work happened rather than `CACHED` lines: `#18 [frontend-build 4/6] RUN npm install` → `added 293
packages, and audited 294 packages in 27s` / `#18 DONE 28.7s`; `#21 [frontend-build 6/6] RUN npm run
build` → `#21 DONE 13.9s`; `#19 [backend 5/8] RUN uv sync --frozen --no-editable` → `#19 DONE 32.0s`.
Only the base-image pulls, `pip install uv`, and the two `WORKDIR` layers were `CACHED`.

### Both stages completed

| Stage | Base image | Key step | Literal output |
|-------|-----------|----------|----------------|
| 1 — frontend | `node:20-slim` | `npm install` | `added 293 packages, and audited 294 packages in 27s` (`#18 DONE 28.7s`) |
| 1 — frontend | `node:20-slim` | `npm run build` (`next build`, `output: "export"`) | `▲ Next.js 15.5.21` / `✓ Compiled successfully in 5.3s` / `Linting and checking validity of types ...` / `✓ Generating static pages (4/4)` / `✓ Exporting (2/2)` / `Route (app) ┌ ○ / 127 kB 229 kB` (`#21 DONE 13.9s`) |
| 2 — backend | `python:3.12-slim` | `uv sync --frozen --no-editable` | `Using CPython 3.12.13 interpreter at: /usr/local/bin/python3` / `Prepared 65 packages in 31.18s` / `Installed 65 packages in 126ms` — including `fastapi==0.128.7`, `uvicorn==0.40.0`, `litellm==1.91.4`, `massive==2.2.0`, `numpy==2.4.2` (`#19 DONE 32.0s`) |
| 2 — backend | `python:3.12-slim` | `COPY --from=frontend-build /frontend/out /app/frontend/out` | `#22 DONE 0.1s` — the export existed, so `output: "export"` did produce `frontend/out` |
| 2 — backend | `python:3.12-slim` | non-root user creation | `#24 [backend 8/8] RUN groupadd --system finally && useradd ... && chown -R finally:finally /app` → `#24 DONE 17.8s` |

**Why the `uv sync --frozen` result is the load-bearing supply-chain evidence.** `--frozen` makes `uv`
fail hard rather than silently re-resolve if `backend/uv.lock` has drifted from `backend/pyproject.toml`.
Stage 2 completing therefore attests that the committed lockfile is internally consistent and that the
container resolved exactly the dependency set plan 04-01 measured its 208-passing backend suite against.
Stage 1 resolves against the committed `frontend/package-lock.json` for the same reason.

### Inline fixes

**No defects found.** `docker build` succeeded on the first attempt with both stages executing. The
CONTEXT.md D-01 fix-inline path was never triggered for DEPLOY-01, and neither `Dockerfile` nor
`.dockerignore` was modified.

### Non-blocking observations (not defects, not fixed here)

Recorded rather than silently dropped. None of these affect the build result or any DEPLOY criterion.

- `npm install` reports `8 vulnerabilities (3 moderate, 4 high, 1 critical)`. This is a pre-existing
  property of the committed `frontend/package-lock.json`, not something this phase introduced.
  Remediating it means changing the dependency set, which is a scope change (and would invalidate
  plan 04-01's measured baseline), not a deployment-verification fix.
- `next build` warns twice: `⚠ Specified "rewrites" will not automatically work with "output: export"`.
  This is **expected and correct** — `frontend/next.config.js`'s `/api/*` rewrite is a dev-only proxy to
  `http://localhost:8000`; in the container FastAPI serves both the export and `/api/*` on one origin, so
  no rewrite is needed. See DEPLOY-02 below, where `/` and `/api/health` are both proven reachable.

---

## DEPLOY-02

`docker run` serves the full app correctly on port 8000 from a single container: the built static
export at `/`, every documented `/api/*` REST route, and the `/api/stream/prices` SSE endpoint — all
reachable simultaneously, with the static mount not shadowing the API routes. Includes the
fresh-volume self-seed check ($10k cash, 10 default watchlist tickers) per CONTEXT.md D-04. Maps to
**ROADMAP success criterion 2**.

**Recorded by plan 04-02 on 2026-07-31.** Every probe below was run against **one** container
(`finally-fresh`) started from the `finally:latest` image built under DEPLOY-01 above.

### Container under test

```
docker run -d --name finally-fresh -p 8000:8000 \
  --env-file <repo-root>/.env -e LLM_MOCK=true \
  -v finally-fresh-data:/app/db finally
```

→ `a4bc71cffcd15326f2ca138a53bd52a600af10796f3c1519f566fb4845ce5ae3`

Deliberately-distinct names (`finally-fresh` / `finally-fresh-data`) mirror the throwaway-volume
precedent in `test/docker-compose.test.yml`, so the user's real `finally` container name and
`finally-data` volume are never at risk. The explicit `-e LLM_MOCK=true` is applied **after**
`--env-file` and therefore wins, keeping the `/api/chat` reachability probe free and deterministic —
the real-LLM path is plan 04-03's job (DEPLOY-04), not this criterion's.

Readiness was polled, not slept on: a bounded loop of up to 60 attempts on
`curl -s -o /dev/null -w "%{http_code}" http://localhost:8000/api/health` → `READY after 1 attempt(s): HTTP 200`.

> **Secret handling.** The container was started with the real `OPENROUTER_API_KEY` from the repo-root
> `.env`. No `.env` contents, no `docker inspect` output, and no environment dump appears anywhere in
> this file. The only env evidence recorded is a presence check that prints no values:
> `docker exec finally-fresh sh -c 'echo "MASSIVE_API_KEY is [${MASSIVE_API_KEY-<unset>}]"; ...'` →
> `MASSIVE_API_KEY is [<unset>]` / `LLM_MOCK is [true]` / `OPENROUTER_API_KEY set: yes`.

### 1. Static export and route ordering

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| `/` serves the Next.js static export as HTML | `curl -s -o /dev/null -w "%{http_code} %{content_type}" http://localhost:8000/` | `200 text/html; charset=utf-8` | ✓ PASS |
| `/` body is a real exported document | `curl -s http://localhost:8000/ \| grep -oi '<!DOCTYPE html>'` | `<!DOCTYPE html>` | ✓ PASS |
| `/` references the `_next` build output | `curl -s http://localhost:8000/ \| grep -oE '/_next/static/[A-Za-z0-9._/-]+\.(js\|css)' \| head -1` | `/_next/static/css/05a7453ea312a7de.css` | ✓ PASS |
| A hashed `_next/static` asset actually resolves (proves the export is mounted, not just an `index.html`) | `curl -s -o /dev/null -w "%{http_code} %{content_type} %{size_download} bytes" http://localhost:8000/_next/static/css/05a7453ea312a7de.css` | `200 text/css; charset=utf-8 15236 bytes` | ✓ PASS |
| `/api/health` returns JSON from the **same** container | `curl -s -o /dev/null -w "%{http_code} %{content_type}" http://localhost:8000/api/health` | `200 application/json` | ✓ PASS |
| `/api/health` body | `curl -s http://localhost:8000/api/health` | `{"status":"ok"}` | ✓ PASS |
| API reachable from **inside** the container using only the stdlib (the `python:3.12-slim` runtime has no `curl`) | `docker exec finally-fresh python -c "import urllib.request; print(urllib.request.urlopen('http://localhost:8000/api/health').status)"` | `200` | ✓ PASS |
| No missing-export warning at startup | `docker logs finally-fresh 2>&1 \| grep -c "Frontend static export not found"` | `0` | ✓ PASS |

**What the `/` + `/api/health` pair proves.** `backend/app/main.py` registers five API routers
(`create_stream_router`, `portfolio_router`, `watchlist_router`, `chat_router`, `health_router`) and
**then** mounts `StaticFiles` at `/` as a catch-all. If that ordering ever regressed, `/` would still
serve HTML while every `/api/*` route returned the SPA's HTML (or 404'd). Getting `text/html` at `/`
**and** `application/json` at `/api/health` from one container, in one session, is the direct evidence
that the catch-all mount is still registered last and is not shadowing the API routers. This is exactly
why the `/api/health` assertion below was never allowed to be relaxed to "returns something" — an HTML
response at `/api/health` *is* the regression this criterion exists to catch.

### 2. REST route reachability — every endpoint in `planning/PLAN.md` section 8

Mutating probes were run **after** the fresh-seed evidence in table 3 below, so the $10,000 / zero-positions
baseline was captured before this table's trade destroyed it.

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| `GET /` (static export, not an API route — listed for completeness) | `curl -s -o /dev/null -w "%{http_code} %{content_type}" http://localhost:8000/` | `200 text/html; charset=utf-8` | ✓ PASS |
| `GET /api/health` | `curl -s http://localhost:8000/api/health` | `200 application/json` — `{"status":"ok"}` | ✓ PASS |
| `GET /api/portfolio` | `curl -s http://localhost:8000/api/portfolio` | `200 application/json` — `{"cash_balance":10000.0,"positions":[],"total_value":10000.0}` | ✓ PASS |
| `GET /api/portfolio/history` | `curl -s http://localhost:8000/api/portfolio/history` | `200 application/json` — `{"snapshots":[{"id":"b3bd5020-6dce-4146-945e-a78d867d2ea9","total_value":10000.0,"recorded_at":"2026-07-31T12:19:29.074665+00:00"},{"id":"8b061808-340a-4426-8d10-68cfcb4696d0","total_value":10000.0,"recorded_at":"2026-07-31T12:19:59.122890+00:00"},...` — confirms the 30s background snapshot loop is also running (two snapshots exactly 30s apart) | ✓ PASS |
| `POST /api/portfolio/trade` | `curl -s -X POST http://localhost:8000/api/portfolio/trade -H "Content-Type: application/json" -d '{"ticker":"AAPL","quantity":1,"side":"buy"}'` | `200 application/json` — `{"trade":{"id":"dd70636c-735f-44fc-aeb1-09c3fa3696c4","ticker":"AAPL","side":"buy","quantity":1.0,"price":190.05,"executed_at":"2026-07-31T12:21:13.705051+00:00"},"portfolio":{"cash_balance":9619.900000000001,"positions":[{"ticker":"AAPL","quantity":2.0,"avg_cost":190.05,...}],"total_value":10000.000000000002}}` | ✓ PASS |
| `GET /api/portfolio` **after** the trade — position present, cash strictly below 10000.0 | `curl -s http://localhost:8000/api/portfolio` | `{"cash_balance":9619.900000000001,"positions":[{"ticker":"AAPL","quantity":2.0,"avg_cost":190.05,"current_price":190.06,"has_live_price":true,"market_value":380.12,"unrealized_pnl":0.01999999999998181,"pnl_percent":0.005261773217569536}],"total_value":10000.020000000002}` — `9619.90 < 10000.0` ✓, AAPL position present ✓ | ✓ PASS |
| `POST /api/watchlist` | `curl -s -o /dev/null -w "%{http_code} %{content_type}" -X POST http://localhost:8000/api/watchlist -H "Content-Type: application/json" -d '{"ticker":"PYPL"}'` | `201 application/json`; follow-up `GET /api/watchlist` → ticker count `11`, and `grep -oE '"ticker":"PYPL"'` → `"ticker":"PYPL"` | ✓ PASS |
| `DELETE /api/watchlist/{ticker}` | `curl -s -o /dev/null -w "%{http_code}" -X DELETE http://localhost:8000/api/watchlist/PYPL` | `204`; follow-up `GET /api/watchlist` → ticker count back to `10`, and `grep -c '"ticker":"PYPL"'` → `0` | ✓ PASS |
| `GET /api/watchlist` | `curl -s http://localhost:8000/api/watchlist` | `200 application/json` — see the seed table below for the full ticker set | ✓ PASS |
| `POST /api/chat` (mock mode) | `curl -s -X POST http://localhost:8000/api/chat -H "Content-Type: application/json" -d '{"message":"how is my portfolio doing?"}'` | `200 application/json` — `{"message":"[mock] Portfolio snapshot: $10,000.02 total value ($9,619.90 cash available). You hold 1 position(s) worth $380.12 in market value. Your best performer is AAPL at 0.01% unrealized P&L. Watching 10 ticker(s). Ask me to buy or sell a ticker, or add/remove one from your watchlist, and I'll do it.","trades":[],"watchlist_changes":[]}` — message begins with `[mock]` as `backend/CLAUDE.md` specifies, and is built from the **real** portfolio context (only the LLM decision is mocked) | ✓ PASS |
| `GET /api/stream/prices` | see the SSE block below | `200`, `content-type: text/event-stream; charset=utf-8` | ✓ PASS |

**Note on the `quantity: 2.0` AAPL position.** The probe script issued the identical
`POST /api/portfolio/trade` twice — once to capture the status/content-type pair and once to capture the
response body — so two 1-share buys executed. This is an artifact of how the evidence was collected, not
a double-execution bug: the arithmetic checks out exactly (`10000.0 - 2 × 190.05 = 9619.90`, matching the
literal `cash_balance` above). The same applies to the two `POST /api/chat` calls.

### SSE stream (`GET /api/stream/prices`)

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Response is a real SSE stream | `curl -sN --max-time 4 -D - -o /dev/null http://localhost:8000/api/stream/prices \| head -8` | `HTTP/1.1 200 OK` / `server: uvicorn` / `cache-control: no-cache` / `connection: keep-alive` / `x-accel-buffering: no` / **`content-type: text/event-stream; charset=utf-8`** / `transfer-encoding: chunked` | ✓ PASS |
| At least two `data:` frames arrive within a few seconds | `curl -sN --max-time 6 http://localhost:8000/api/stream/prices \| grep -c '^data:'` | `12` (≥ 2 required) — consistent with the documented ~500ms cadence over a 6s window | ✓ PASS |

First two `data:` frames, verbatim (truncated at 400 chars each for readability):

```
data: {"AAPL": {"ticker": "AAPL", "price": 189.94, "previous_price": 189.94, "timestamp": 1785500535.2911339, "change": 0.0, "change_percent": 0.0, "direction": "flat"}, "AMZN": {"ticker": "AMZN", "price": 190.24, "previous_price": 190.25, "timestamp": 1785500535.2911453, "change": -0.01, "change_percent": -0.0053, "direction": "down"}, "GOOGL": {"ticker": "GOOGL", "price": 174.74, "previous_price
data: {"AAPL": {"ticker": "AAPL", "price": 189.95, "previous_price": 189.94, "timestamp": 1785500535.7914798, "change": 0.01, "change_percent": 0.0053, "direction": "up"}, "AMZN": {"ticker": "AMZN", "price": 190.24, "previous_price": 190.24, "timestamp": 1785500535.7914915, "change": 0.0, "change_percent": 0.0, "direction": "flat"}, "GOOGL": {"ticker": "GOOGL", "price": 174.73, "previous_price
```

The two frames are ~500ms apart (`1785500535.2911` → `1785500535.7915`) and prices actually move between
them (`AAPL 189.94 → 189.95`, `direction` flipping `flat → up`), so this is a live stream, not a single
cached snapshot replayed.

### 3. Fresh-volume first-launch (CONTEXT.md D-04)

Measured **before any trade in this session**, against a volume proven empty at start. Taken from the
API rather than the UI, following the repo's own API-truth-over-UI-truth convention in
`test/tests/helpers.ts`.

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Throwaway names used — never `finally` / `finally-data` | container `finally-fresh`, volume `finally-fresh-data` | — | ✓ PASS |
| Volume genuinely empty before the run (a fresh-seed assertion against a pre-populated volume proves nothing) | `docker volume rm finally-fresh-data` then `docker volume ls --format "{{.Name}}"` | `Error response from daemon: get finally-fresh-data: no such volume` (nothing to remove), and the volume list contained only `finally-data` — so Docker created `finally-fresh-data` empty at `docker run` | ✓ PASS |
| No prior container to collide with; host port 8000 free | `docker rm -f finally-fresh`; `docker ps --format "{{.Names}} {{.Ports}}"` | `Error response from daemon: No such container: finally-fresh`; no running containers. **`scripts/stop_windows.ps1` was not needed and was not run** — no `finally` container existed. | ✓ PASS |
| $10,000 cash and zero positions, with no manual setup | `curl -s http://localhost:8000/api/portfolio` | `200 application/json` — `{"cash_balance":10000.0,"positions":[],"total_value":10000.0}` | ✓ PASS |
| Exactly the 10 documented default tickers — **set** asserted, not just the count | `curl -s http://localhost:8000/api/watchlist \| grep -oE '"ticker":"[A-Z]+"' \| sed ... \| sort` | `AAPL AMZN GOOGL JPM META MSFT NFLX NVDA TSLA V` — equals the documented set {AAPL, GOOGL, MSFT, AMZN, TSLA, NVDA, META, JPM, V, NFLX} | ✓ PASS |
| Ticker count | `curl -s http://localhost:8000/api/watchlist \| grep -oE '"ticker":"[A-Z]+"' \| wc -l` | `10` | ✓ PASS |
| Simulator branch (no `MASSIVE_API_KEY`) is the one actually selected inside the running container | `docker exec finally-fresh sh -c 'cd /app/backend && ./.venv/bin/python -c "from app.market import PriceCache, create_market_data_source; print(type(create_market_data_source(PriceCache())).__name__)"'` | `SimulatorDataSource` | ✓ PASS |
| `MASSIVE_API_KEY` genuinely absent in the container (the branch input) | `docker exec finally-fresh sh -c 'echo "MASSIVE_API_KEY is [${MASSIVE_API_KEY-<unset>}]"'` | `MASSIVE_API_KEY is [<unset>]` | ✓ PASS |

**Deviation from the planned "`Market data source: GBM Simulator` log line" check — disclosed, not
silently dropped.** The plan's acceptance criterion expected `docker logs finally-fresh` to contain that
literal string. It does **not**. The line exists in the source
(`backend/app/market/factory.py:30`, `logger.info("Market data source: GBM Simulator")`), but uvicorn's
default logging config does not enable propagation for application-module loggers at INFO, so no
`app.market.factory` record is emitted. The container's full log is uvicorn-only:

```
INFO:     Started server process [41]
INFO:     Waiting for application startup.
INFO:     Application startup complete.
INFO:     Uvicorn running on http://0.0.0.0:8000 (Press CTRL+C to quit)
```

This assertion was **not relaxed** — it was replaced with a strictly stronger one. Rather than trusting a
log string, the two rows above interrogate the running container directly: `MASSIVE_API_KEY` is confirmed
unset in the container's actual environment, and `create_market_data_source()` is executed *inside that
container* under that exact environment and returns `SimulatorDataSource`. The live SSE frames above
(GBM-style sub-cent moves at ~500ms, no Polygon/Massive network dependency) corroborate it a third way.

This is an **observability gap, not a defect**: the app behaves exactly as `planning/PLAN.md` section 5
specifies, and no PLAN.md contract requires the line to be visible. Fixing it would mean editing
`backend/app/main.py`'s logging setup — application source, outside this plan's scope guard, and it
would invalidate plan 04-01's QUAL-01/QUAL-02 baselines by triggering plan 04-04's re-verification gate
for a cosmetic change. **Flagged for plan 04-03**, which verifies the `.env` matrix (DEPLOY-04) and would
otherwise expect the same log line for its `MASSIVE_API_KEY` / `LLM_MOCK` assertions: use the in-container
`create_market_data_source()` probe above instead.

### Cleanup (D-04) — no temporary artifact leaked

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Throwaway container removed | `docker rm -f finally-fresh` | `finally-fresh` | ✓ PASS |
| Throwaway volume removed | `docker volume rm finally-fresh-data` | `finally-fresh-data` | ✓ PASS |
| No `finally-fresh` container survives | `docker ps -a --format "{{.Names}}"` | `prelegal-frontend-1` / `prelegal-backend-1` / `kanban-studio` / `keen_mayer` — identical to the DEPLOY-01 before-state, no `finally-fresh` | ✓ PASS |
| No `finally-fresh-data` volume survives | `docker volume ls --format "{{.Name}}"` | `finally-data` (only) — no `finally-fresh-data` | ✓ PASS |
| **The real `finally-data` volume is in exactly the state it started in** | `docker volume ls --format "{{.Name}}"` before vs. after | before: `finally-data` present; after: `finally-data` present, untouched. No `docker volume prune`, no `docker system prune`, and no `docker rm -v` against `finally` was run at any point by this plan. | ✓ PASS |

### Inline fixes

**No defects found.** Every documented endpoint, the static export, and the SSE stream were reachable on
the first attempt from a single container built out of the committed `Dockerfile`. The CONTEXT.md D-01
fix-inline path was never triggered for DEPLOY-02. **No file under `backend/app`, `backend/db`, or
`frontend/src` was modified by this plan** — `git status --short` returned empty after all probing, so
plan 04-04 does **not** need to re-verify QUAL-01/QUAL-02 on account of plan 04-02.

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
