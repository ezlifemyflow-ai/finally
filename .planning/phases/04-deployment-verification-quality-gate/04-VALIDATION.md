---
phase: 4
slug: deployment-verification-quality-gate
status: complete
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

**Recorded by plan 04-04 on 2026-08-01.** All probes below ran against the existing `finally:latest`
image (built under DEPLOY-01, `7da465e8a6a2`) and the real dev volume `finally-data`.

### Before-state and preflight

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Pre-existing Docker inventory | `docker ps -a --format "{{.Names}} \| {{.Status}} \| {{.Ports}}"` | `finally \| Exited (143) 14 hours ago \|` plus unrelated `prelegal-frontend-1`, `prelegal-backend-1`, `kanban-studio`, `keen_mayer` (all `Exited`, none named `finally`-adjacent) | — |
| `finally-data` volume pre-existed | `docker volume ls --format "{{.Name}}"` | `finally-data` (only volume) | — |
| A stopped `finally` container from an earlier session existed and was removed via the stop script so run 1 below exercises the create-and-run branch | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/stop_windows.ps1` | `Stopping container 'finally'...` / `Removing container 'finally'...` / `Stopped. Data volume 'finally-data' was left intact.` — exit 0 | ✓ PASS |
| Clean state confirmed: no `finally` container, host port 8000 free, `finally-data` still present | `docker ps -a --format "{{.Names}}" \| grep -c '^finally$'` → `0`; `docker ps --format "{{.Names}} {{.Ports}}"` → empty; `docker volume ls --format "{{.Name}}" \| grep -c '^finally-data$'` → `1` | as stated | ✓ PASS |

**Worktree-only procedural note (not a script/app defect):** this execution runs inside an isolated git
worktree, which does not check out gitignored files. `.env` (gitignored, `.env.example` committed) was
therefore absent at the worktree root, and `start_windows.ps1`'s preflight guard correctly exited 1 with
its two documented `Write-Warning` lines on the first attempt. `.env` was copied verbatim from the main
checkout's repo root into the worktree root so the scripts' preflight guard could pass — a normal,
non-worktree checkout of this repo already has `.env` present, so this is purely an artifact of the
isolated execution environment, not a defect in either script. No `.env` content is reproduced anywhere
in this file.

### 1. `start_windows.ps1` double-run

| Run | Command | Exit code | Distinguishing stdout | Status |
|-----|---------|-----------|------------------------|--------|
| 1 | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/start_windows.ps1` | `0` | `Image 'finally' already exists (use -Build to force a rebuild).` / `Creating and starting container 'finally'...` | ✓ PASS |
| 2 | same invocation | `0` | `Image 'finally' already exists (use -Build to force a rebuild).` / `Container 'finally' is already running.` — no `docker run` name-conflict error | ✓ PASS |

| Check | Command | Result | Status |
|-------|---------|--------|--------|
| Exactly one running `finally` container after run 2 | `docker ps --filter "name=^/finally$" --format "{{.Names}}" \| wc -l` | `1` | ✓ PASS |
| App genuinely serving after the double start (not just running-but-broken) | `curl -s -o /dev/null -w "%{http_code}" http://localhost:8000/api/health` | `200` | ✓ PASS |

### 2. `stop_windows.ps1` double-run

| Run | Command | Exit code | Distinguishing stdout | Status |
|-----|---------|-----------|------------------------|--------|
| 1 | `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/stop_windows.ps1` | `0` | `Stopping container 'finally'...` / `Removing container 'finally'...` / `Stopped. Data volume 'finally-data' was left intact.` | ✓ PASS |
| 2 | same invocation | `0` | `Container 'finally' does not exist. Nothing to do.` — early-exit branch taken | ✓ PASS |

| Check | Command | Result | Status |
|-------|---------|--------|--------|
| No `finally` container after both stop runs | `docker ps -a --filter "name=^/finally$" --format "{{.Names}}"` | empty | ✓ PASS |
| `finally-data` volume still inspectable (intact) after both stop runs | `docker volume inspect finally-data --format "{{.Name}}"` | `finally-data` | ✓ PASS |

### 3. Volume persistence — D-04, second half (real `finally-data` dev volume)

This uses the real, long-lived `finally-data` volume — distinct from plan 04-02's fresh-seed check
against the throwaway `finally-fresh-data` volume, per D-04's requirement that the two never be
conflated.

**Deviation from the plan's literal "buy 2 NVDA" instruction (Rule-1-class adaptation, not a defect).**
`finally-data` is the real, actively-used local dev volume, not a fresh $10k seed: at the time this task
ran it already carried prior manual-use state (`cash_balance: $231.2549999999991`, open positions in
AAPL/AMZN/MSFT/NVDA). Buying 2 NVDA shares at the quoted price (~$798.86) would have cost ~$1,597.72,
exceeding the $231.25 available — the trade was correctly rejected: `POST /api/portfolio/trade`
`{"ticker":"NVDA","quantity":2,"side":"buy"}` → `400` `{"detail":"Insufficient cash: buying 2 shares of
NVDA at $798.86 costs $1,597.72, but available cash is $231.25."}`. The quantity was adapted to `0.25`
shares (cost ≈ $199.72, within the $231.25 available), keeping the same ticker (NVDA, on the default
watchlist) and the same verification methodology — an exact numeric before/after comparison of
`cash_balance`, NVDA `quantity`/`avg_cost`, and snapshot count across the stop/start cycle. This is the
portfolio service's insufficient-cash validation working correctly, not a script or application defect.

| State | `cash_balance` | NVDA `quantity` | NVDA `avg_cost` | `/api/portfolio/history` snapshot count |
|-------|-----------------|-------------------|-------------------|-------------------------------------------|
| Pre-trade baseline (prior dev-session state) | `231.2549999999991` | `0.5` (pre-existing) | `832.47` (pre-existing) | `143` |
| Post-trade, pre-stop | `31.544999999999078` | `0.75` | `821.2600000000001` | `145` |
| Post-restart | `31.544999999999078` | `0.75` | `821.2600000000001` | `145` |

`cash_balance`, NVDA `quantity`, and NVDA `avg_cost` are **numerically identical** pre-stop → post-restart.
Snapshot count held at `145` (≥ the pre-stop `145`, satisfying "at least as many").

Commands:
- Trade: `curl -s -X POST http://localhost:8000/api/portfolio/trade -H "Content-Type: application/json" -d '{"ticker":"NVDA","quantity":0.25,"side":"buy"}'` → `{"trade":{"id":"af274415-8dc1-427a-87d9-e940f3cfab89","ticker":"NVDA","side":"buy","quantity":0.25,"price":798.84,...},"portfolio":{"cash_balance":31.544999999999078,...,"quantity":0.75,"avg_cost":821.2600000000001,...}}`
- Post-restart read: `curl -s http://localhost:8000/api/portfolio` → `{"cash_balance":31.544999999999078,...,{"ticker":"NVDA","quantity":0.75,"avg_cost":821.2600000000001,...}}`
- Snapshot counts: `curl -s http://localhost:8000/api/portfolio/history \| grep -o '"id"' \| wc -l` → `143` (pre-trade) / `145` (post-trade) / `145` (post-restart)

**Restart branch confirmation:** the post-stop `start_windows.ps1` run printed
`Creating and starting container 'finally'...` (not `Starting existing container ...`), confirming the
three-branch state machine correctly took the create-and-run branch because the stop script had removed
the container — direct evidence the state machine behaves as `04-PATTERNS.md` documents it should.

### Port and volume mapping

`docker inspect finally --format "{{json .HostConfig.PortBindings}} {{json .Mounts}}"` →
`{"8000/tcp":[{"HostIp":"","HostPort":"8000"}]} [{"Type":"volume","Name":"finally-data","Source":"/var/lib/docker/volumes/finally-data/_data","Destination":"/app/db","Driver":"local","Mode":"z","RW":true,"Propagation":""}]`

Agrees exactly with `docker-compose.yml`'s declarations (`ports: - "8000:8000"`, `volumes: -
finally-data:/app/db`) — host `8000` → container `8000`, volume `finally-data` mounted at `/app/db`. No
bare `docker inspect finally` was ever run; no `OPENROUTER_API_KEY` value appears anywhere in this file.

### Script divergences from the `.sh` twins

Three hypotheses were flagged during pattern mapping. All three are resolved below.

1. **Container-name filter regex** (`.ps1` uses `name=^/$ContainerName$`, `.sh` uses
   `name=^${CONTAINER_NAME}$`). Tested directly against the running container:
   `docker ps --filter "name=^/finally$" --format "{{.Names}}"` → `finally`;
   `docker ps --filter "name=^finally$" --format "{{.Names}}"` → `finally`. Both anchored forms match.
   **Classification: documented non-defect.** Docker matches `--filter name=` against the API-level
   container name, which itself carries a leading slash, so both anchored regex forms are equivalent.
   *Procedural note:* an initial test of the leading-slash form issued through the Bash tool's
   Git-Bash/MSYS layer returned an empty result — MSYS auto-converts a bare leading `/` as if it were a
   POSIX path root, which is a Bash-tool artifact, not real PowerShell/Docker behavior. Re-running the
   identical filter via `powershell.exe -NoProfile -Command "docker ps --filter 'name=^/finally$' ..."`
   and via Bash with `MSYS_NO_PATHCONV=1` both returned `finally`. The double-run test itself invokes the
   script only through `powershell.exe` and is unaffected by this Bash-only artifact — run 2 correctly
   took the "already running" branch above, which is only possible if this filter genuinely matches.
2. **Multi-line `docker images -q`.** `docker images -q finally` → `7da465e8a6a2` (single line);
   `docker images -q finally \| wc -l` → `1`. **Classification: documented non-defect.** Only one line was
   returned in this environment (a single `finally:latest` tag exists), so
   `$imageExists = (docker images -q $ImageName) -ne ""` evaluates correctly regardless; both double-run
   tests above already show the "already exists" branch behaving correctly on both runs, which is the
   direct behavioral evidence the branch evaluated correctly.
3. **Port/volume agreement with `docker-compose.yml`.** See "Port and volume mapping" above — confirmed
   matching with no drift. **Classification: non-defect**, agreement confirmed.

### Inline fixes

**No defects found.** Both scripts behaved exactly as documented across all four invocations (start ×2,
stop ×2) and the persistence cycle. `git status --short -- scripts/start_windows.ps1
scripts/stop_windows.ps1` → empty (no output) — neither script was edited. The `.DESCRIPTION` idempotency
and volume-preservation claims in both scripts' comment-based help blocks were already accurate and
required no correction.

**`$ErrorActionPreference` divergence (raised in `stop_windows.ps1`'s task).** `stop_mac.sh` has
`set -euo pipefail`; `stop_windows.ps1` sets no `$ErrorActionPreference`. The double-run test above
passed cleanly (both runs exit 0 with the documented distinguishing output), so the stated DEPLOY-03
contract — "running each twice in a row produces no errors and leaves the correct end state" — holds. No
false-success path (a run where `docker stop`/`docker rm` fails yet the script still prints "Stopped..."
and exits 0) was observed or demonstrated. **Classification: documented non-defect** — a robustness
divergence from the `.sh` twin's `set -euo pipefail`, not a violation of the criterion. No speculative
edit was made on this basis alone, per the plan's explicit instruction not to.

**Source-change tracking for Task 3's re-verification gate:** Tasks 1 and 2 of this plan together
touched **no** path under `backend/app`, `backend/db`, or `frontend/src`.

### End state left by this plan

Container **stopped and removed** (the natural end of the stop-twice test in Task 2), `finally-data`
**intact**. Confirmed immediately before writing this section:
`docker ps -a --filter "name=^finally$" --format "{{.Names}}"` → empty;
`docker volume inspect finally-data --format "{{.Name}}"` → `finally-data`. A single
`scripts/start_windows.ps1` invocation restores the running app.

---

## DEPLOY-04

The `.env` flow works end-to-end as documented: the GBM simulator runs by default with no
`MASSIVE_API_KEY` set, `LLM_MOCK=true` produces deterministic mock chat responses with no network
call, and `OPENROUTER_API_KEY` is used for real LLM calls when present and `LLM_MOCK` is unset. Per
CONTEXT.md D-03 the Massive branch is verified by code inspection only (no Massive/Polygon key is
available in this environment) and that limitation is to be documented explicitly, not silently
skipped. Maps to **ROADMAP success criterion 4**.

**Recorded by plan 04-03 on 2026-07-31.** Three of the four states were exercised against live
containers built from the `finally:latest` image DEPLOY-01 produced (no rebuild). The fourth (Massive)
is inspection-only, for the reason documented at the end of this section.

> **Secret handling.** `OPENROUTER_API_KEY` is referred to **by name only** anywhere in this section.
> No `.env` contents, no `docker inspect` output, and no `env` dump appears here or was ever run.
> The only credential *value* recorded below is the literal placeholder `unused-in-mock-mode`, which
> is deliberately invalid and is the negative control for the `LLM_MOCK=true` row.

### Env-state matrix

| Env state | Verification depth | Command | Result | Status |
|-----------|--------------------|---------|--------|--------|
| **1. Simulator default** — `MASSIVE_API_KEY` empty, no `--env-file` | **live-tested** | `docker exec finally-env sh -c 'cd /app/backend && ./.venv/bin/python -c "from app.market import PriceCache, create_market_data_source; print(type(create_market_data_source(PriceCache())).__name__)"'` | `SimulatorDataSource` — and prices genuinely move: AAPL `183.88` → `175.68` and NFLX `600.95` → `580.93` across two `GET /api/watchlist` reads ~2 min apart; two SSE `data:` frames ~501 ms apart each carrying `price` **and** `previous_price` | ✓ PASS |
| **2. `LLM_MOCK=true`** — with `OPENROUTER_API_KEY=unused-in-mock-mode` | **live-tested** | `curl -s -X POST -H "Content-Type: application/json" -d '{"message":"how is my portfolio doing?"}' http://localhost:8000/api/chat` | `200 application/json` — `{"message":"[mock] Portfolio snapshot: $10,000.00 total value ($10,000.00 cash available). You hold no open positions yet. Watching 10 ticker(s). Ask me to buy or sell a ticker, or add/remove one from your watchlist, and I'll do it.","trades":[],"watchlist_changes":[]}`; byte-identical on repeat; `{"message":"buy AAPL"}` → one `executed` AAPL buy of `5.0` | ✓ PASS |
| **3. Real LLM** — `OPENROUTER_API_KEY` set from `.env`, `LLM_MOCK` unset | **live-tested once** (deliberate one-time manual exception, D-03) | `curl -s -X POST -H "Content-Type: application/json" -d '{"message":"In one sentence, what is my current cash balance?"}' http://localhost:8000/api/chat` | `HTTP_STATUS=200` — `{"message":"Your current cash balance is $10,000.00.","trades":[],"watchlist_changes":[]}`. Not `[mock]`-prefixed; does **not** contain `Sorry, I had trouble understanding the response from the AI model`. Precondition `LLM_MOCK=[<unset>]` confirmed first | ✓ PASS |
| **4. Massive** — `MASSIVE_API_KEY` set and non-empty | **code inspection only — not live-tested** | read of `backend/app/market/factory.py:24-31`, `backend/app/market/massive_client.py:17-79`, `backend/app/market/interface.py:8-57` | `factory.py:24` reads `os.environ.get("MASSIVE_API_KEY", "").strip()`; `:26-28` — non-empty → `logger.info("Market data source: Massive API (real data)")` then `return MassiveDataSource(api_key=api_key, price_cache=price_cache)`; `:29-31` — empty/unset → `logger.info("Market data source: GBM Simulator")` then `return SimulatorDataSource(price_cache=price_cache)`. `MassiveDataSource` subclasses the same `MarketDataSource` ABC | ⚠ INSPECTED (see limitation below) |

### Containers under test

Two throwaway containers, both from `finally:latest` (`docker images finally` → `finally:latest
7da465e8a6a2 885MB`). Names chosen so they cannot collide with the user's `finally` container or the
`finally-data` volume:

```
# States 1 + 2 (independent variables, so one container satisfies both).
# NOTE: no --env-file at all -- the real key never entered this container.
docker run -d --name finally-env -p 8000:8000 \
  -e LLM_MOCK=true -e OPENROUTER_API_KEY=unused-in-mock-mode -e MASSIVE_API_KEY= \
  -v finally-env-data:/app/db finally
```
→ `257220eeaecc8de6feed50f497d7c466a39f62104dc1cb0d621ade75a868b254`

```
# State 3 only, started after finally-env was destroyed (port 8000 reuse).
docker run -d --name finally-real -p 8000:8000 \
  --env-file <repo-root>/.env -v finally-real-data:/app/db finally
```
→ `baad60d196699915893ef54dfe6781baa109eb87fc3b81846ca4daec3a120649`

Readiness was polled, not slept on: `curl -s -o /dev/null -w '%{http_code}' http://localhost:8000/api/health`
→ `200` (for `finally-real`, the first poll returned `000` — connection refused, still booting — and the
second returned `200`).

`.env` shape was confirmed without reading any value: `grep -oE '^[A-Z_]+' .env` → `OPENROUTER_API_KEY`
(one line, nothing else). So `--env-file .env` with no `-e` override *is* the documented
simulator-default / real-LLM state; nothing needed editing to reach it, and `.env` was not modified.

### State 1 — simulator default (live)

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| The branch **input** is genuinely empty (`-e MASSIVE_API_KEY=` sets it to the empty string, which exercises `factory.py`'s `.strip()`-falsy path) | `docker exec finally-env sh -c 'echo "MASSIVE_API_KEY is [${MASSIVE_API_KEY-<unset>}]"; echo "MASSIVE_API_KEY length: ${#MASSIVE_API_KEY}"'` | `MASSIVE_API_KEY is []` / `MASSIVE_API_KEY length: 0` | ✓ PASS |
| The branch **output** — which source the running container actually selects | `docker exec finally-env sh -c 'cd /app/backend && ./.venv/bin/python -c "from app.market import PriceCache, create_market_data_source; print(type(create_market_data_source(PriceCache())).__name__)"'` | `SimulatorDataSource` | ✓ PASS |
| Same probe under the **real** `.env` (i.e. the user's actual default config, `MASSIVE_API_KEY` absent entirely) | `docker exec finally-real sh -c '...create_market_data_source...'` and `docker exec finally-real sh -c 'echo "MASSIVE_API_KEY=[${MASSIVE_API_KEY:-<unset>}]"'` | `SimulatorDataSource`; `MASSIVE_API_KEY=[<unset>]` | ✓ PASS |
| Prices are genuinely **moving**, not a static table | `curl -s http://localhost:8000/api/watchlist` twice | read 1 → `AAPL 183.88`, `NFLX 600.95`, `NVDA 800.87`, `MSFT 420.0`; read 2 → `AAPL 175.68`, `NFLX 580.93`, `NVDA 801.03`, `MSFT 420.01`. AAPL moved −4.46% and NFLX −3.33% between reads — consistent with the simulator's documented occasional 2–5% "event" moves (PLAN.md §6) on top of sub-cent GBM drift | ✓ PASS |
| Ten default tickers seeded on the fresh throwaway volume | `curl -s http://localhost:8000/api/watchlist` | `AAPL, AMZN, GOOGL, JPM, META, MSFT, NFLX, NVDA, TSLA, V` | ✓ PASS |
| SSE tick shape carries `previous_price` alongside `price` | `curl -sN --max-time 6 http://localhost:8000/api/stream/prices \| head -6` | see the two verbatim frames below | ✓ PASS |

Two consecutive `data:` frames, verbatim (truncated at ~340 chars each for readability; the `retry: 1000`
directive preceded them):

```
data: {"AAPL": {"ticker": "AAPL", "price": 175.57, "previous_price": 175.58, "timestamp": 1785501938.1039834, "change": -0.01, "change_percent": -0.0057, "direction": "down"}, "AMZN": {"ticker": "AMZN", "price": 184.9, "previous_price": 184.88, "timestamp": 1785501938.1040184, "change": 0.02, "change_percent": 0.0108, "direction": "up"}, "GOOGL": {"ticker": "GOOGL", "price": 175.13, ...

data: {"AAPL": {"ticker": "AAPL", "price": 175.58, "previous_price": 175.57, "timestamp": 1785501938.6052423, "change": 0.01, "change_percent": 0.0057, "direction": "up"}, "AMZN": {"ticker": "AMZN", "price": 184.9, "previous_price": 184.9, "timestamp": 1785501938.6052706, "change": 0.0, "change_percent": 0.0, "direction": "flat"}, "GOOGL": {"ticker": "GOOGL", "price": 175.13, ...
```

The two frames are `1785501938.1040` → `1785501938.6052` = **501 ms** apart (the documented ~500 ms
cadence), AAPL's `price`/`previous_price` pair inverts between them (`175.57`/`175.58` → `175.58`/`175.57`),
and `direction` flips `down` → `up`. This is a live GBM stream, not one cached snapshot replayed.

### State 2 — `LLM_MOCK=true` (live)

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| The branch input is set | `docker exec finally-env sh -c 'echo "LLM_MOCK is [${LLM_MOCK-<unset>}]"'` | `LLM_MOCK is [true]` | ✓ PASS |
| **Negative control**: the only OpenRouter credential in this container is a deliberately invalid placeholder | `docker exec finally-env sh -c 'echo "OPENROUTER_API_KEY is [${OPENROUTER_API_KEY-<unset>}]"'` | `OPENROUTER_API_KEY is [unused-in-mock-mode]` | ✓ PASS |
| Canned-summary branch: 200, `[mock]` prefix, **both** action arrays empty | `curl -s -X POST -H "Content-Type: application/json" -d '{"message":"how is my portfolio doing?"}' http://localhost:8000/api/chat` | `200 application/json` — `{"message":"[mock] Portfolio snapshot: $10,000.00 total value ($10,000.00 cash available). You hold no open positions yet. Watching 10 ticker(s). Ask me to buy or sell a ticker, or add/remove one from your watchlist, and I'll do it.","trades":[],"watchlist_changes":[]}` | ✓ PASS |
| **Determinism**: the identical request returns a byte-identical `message` | the same `curl`, re-issued with **no trade in between** | identical string, character for character (verified across three issues of the same request — two body captures plus one status-code capture) | ✓ PASS |
| Action path still drives **real** trade execution under mock mode | `curl -s -X POST -H "Content-Type: application/json" -d '{"message":"buy AAPL"}' http://localhost:8000/api/chat` | `{"message":"[mock] Buying 5 shares of AAPL as requested.","trades":[{"ticker":"AAPL","side":"buy","quantity":5.0,"price":175.6,"status":"executed","error":null}],"watchlist_changes":[]}` — exactly one entry, ticker `AAPL`, side `buy`, quantity `5.0` (= `MOCK_TRADE_QUANTITY`), status `executed` | ✓ PASS |
| The mock trade really hit the DB (not short-circuited) | `curl -s http://localhost:8000/api/portfolio` | `{"cash_balance":9122.0,"positions":[{"ticker":"AAPL","quantity":5.0,"avg_cost":175.6,...}],"total_value":10000.3}` — and `10000.0 − 5 × 175.6 = 9122.0` exactly | ✓ PASS |

**Why this proves "no network call was made."** The container held **no** valid OpenRouter credential —
only the literal string `unused-in-mock-mode`, and it was started with no `--env-file` at all, so the
real key from `.env` was never present in its environment. If the mock branch had *not* been taken,
`call_llm` would have attempted a real OpenRouter request with that invalid key, raised
`LLMResponseError`, and `app/api/chat.py` would have returned HTTP 200 carrying the canned
`Sorry, I had trouble understanding the response from the AI model` fallback. Receiving a
`[mock]`-prefixed, portfolio-accurate, byte-reproducible response under that condition is only possible
if no network call was attempted. The determinism assertion is valid specifically because no trade was
executed between the repeated requests — the canned summary is built from the *real* portfolio context,
so a trade in between would legitimately change the string (as the `9122.0` row above then did).

### State 3 — real OpenRouter/Cerebras call (live, exactly once)

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| Precondition: `LLM_MOCK` genuinely unset inside the container (`.env` carries no `LLM_MOCK` line, and no `-e` override was passed) | `docker exec finally-real sh -c 'echo "LLM_MOCK=[${LLM_MOCK:-<unset>}]"'` | `LLM_MOCK=[<unset>]` — so `_llm_mock_enabled()` returns `False` and the real branch is taken | ✓ PASS |
| Key present, value never printed | `docker exec finally-real sh -c 'echo "OPENROUTER_API_KEY set: $([ -n "$OPENROUTER_API_KEY" ] && echo yes \|\| echo no)"'` | `OPENROUTER_API_KEY set: yes` | ✓ PASS |
| HTTP status | `curl -s -w '\nHTTP_STATUS=%{http_code}\n' -X POST -H "Content-Type: application/json" -d '{"message":"In one sentence, what is my current cash balance?"}' http://localhost:8000/api/chat` | `HTTP_STATUS=200` | ✓ PASS |
| Response is **not** the mock branch | same call | `{"message":"Your current cash balance is $10,000.00.","trades":[],"watchlist_changes":[]}` — does **not** begin with `[mock]`, and is a genuine one-sentence answer; the mock's canned branch would instead have returned the recognizable multi-sentence `[mock] Portfolio snapshot: ...` string shown in State 2 | ✓ PASS |
| Response is **not** the LLM-failure fallback | same call | the `message` does **not** contain `Sorry, I had trouble understanding the response from the AI model` | ✓ PASS |
| Response is non-empty and substantively responsive | same call | `Your current cash balance is $10,000.00.` — it reports the exact `cash_balance` the portfolio context supplied (`10000.0`), and it honored the "in one sentence" instruction, so the model actually read and reasoned over the injected context | ✓ PASS |
| No provider/parse error server-side | `docker logs --tail 40 finally-real` | `INFO: Started server process [41]` / `INFO: Application startup complete.` / `INFO: Uvicorn running on http://0.0.0.0:8000` / `INFO: 172.17.0.1:54582 - "GET /api/health HTTP/1.1" 200 OK` / `INFO: 172.17.0.1:51384 - "POST /api/chat HTTP/1.1" 200 OK` — **no `LLMResponseError`, no traceback**, and no key material | ✓ PASS |
| **Exactly one** real call was made | the same log excerpt | exactly one `POST /api/chat` line in the container's entire access log | ✓ PASS |
| No unintended auto-executed trade (threat T-04-14) | `curl -s http://localhost:8000/api/portfolio` after the call | `{"cash_balance":10000.0,"positions":[],"total_value":10000.0}` — untouched; the prompt was a read-only question and the model returned empty `trades`/`watchlist_changes` | ✓ PASS |

**This was a one-time manual verification. It was NOT added to any automated test suite.** It is the
deliberate exception CONTEXT.md D-03 authorizes, and it does not change the project's standing position
(`PROJECT.md` constraints, `backend/CLAUDE.md` "LLM / Chat API") that the real LLM network path stays
excluded from `pytest`/`vitest`/Playwright for cost and determinism reasons. The call was issued once
and was **not** repeated "to confirm"; the throwaway container and its volume were destroyed immediately
afterwards.

### State 4 — Massive path (code inspection only)

`backend/app/market/factory.py`, in full, is the entire selection surface:

```python
# backend/app/market/factory.py:24-31
api_key = os.environ.get("MASSIVE_API_KEY", "").strip()

if api_key:
    logger.info("Market data source: Massive API (real data)")
    return MassiveDataSource(api_key=api_key, price_cache=price_cache)
else:
    logger.info("Market data source: GBM Simulator")
    return SimulatorDataSource(price_cache=price_cache)
```

| Claim | Evidence | Depth |
|-------|----------|-------|
| The key is read from the environment and whitespace-stripped, so `"   "` counts as absent | `factory.py:24` — `os.environ.get("MASSIVE_API_KEY", "").strip()` | inspection |
| Non-empty → real data source, constructed with the key and the shared cache | `factory.py:26-28` | inspection |
| Empty/unset → simulator | `factory.py:29-31` | **inspection + live** (State 1 above ran this exact else-branch inside a container and got `SimulatorDataSource`) |
| `MassiveDataSource` satisfies the same contract every downstream consumer depends on, so SSE streaming, the price cache, portfolio valuation, and watchlist add/remove are all source-agnostic | `massive_client.py:17` — `class MassiveDataSource(MarketDataSource)`; it implements all five abstract members of `interface.py`'s ABC (`start` :41, `stop` :55, `add_ticker` :66, `remove_ticker` :72, `get_tickers` :78), and writes prices through the same `PriceCache.update(...)` call at `:104` | inspection |
| The branch selection itself is unit-tested (with a fake key, no network) | `backend/tests/market/test_factory.py` — `test_creates_massive_when_api_key_set`, `test_massive_receives_api_key`, `test_massive_receives_cache`, plus three simulator-side cases covering unset / empty / whitespace | inspection (covered by QUAL-01's 208-passing suite) |
| Massive REST response parsing, polling, error tolerance, and ticker lifecycle are unit-tested against a mocked `RESTClient` | `backend/tests/market/test_massive.py` — 13 tests incl. `test_poll_updates_cache`, `test_malformed_snapshot_skipped`, `test_api_error_does_not_crash`, `test_timestamp_conversion` | inspection (covered by QUAL-01's 208-passing suite) |

### Documented limitation: the Massive path

**No Massive/Polygon API key exists in this environment**, so the `MassiveDataSource` branch was **not
exercised at runtime** — no container in this phase ever ran with a non-empty `MASSIVE_API_KEY`, and no
request was ever made to the Massive/Polygon API.

What was verified instead, and how:

- The **selection logic** was read line by line and is quoted verbatim above with
  `backend/app/market/factory.py:24-31` line references. It is a two-branch conditional on one
  environment variable — there is no hidden third path.
- The **sibling branch of that same conditional was confirmed live**, twice, inside two different
  running containers (`finally-env` with `MASSIVE_API_KEY=""`, `finally-real` with it entirely unset),
  both returning `SimulatorDataSource`. So half of this two-branch conditional carries direct runtime
  evidence; only the Massive half is inspection-only.
- The **contract conformance** of `MassiveDataSource` was verified against `interface.py`'s
  `MarketDataSource` ABC member by member, so this section states what the untested branch *would do*,
  not merely that a branch exists.
- Both the **branch selection** and the **Massive client's parsing/polling behavior** are covered by
  existing unit tests (`tests/market/test_factory.py`, `tests/market/test_massive.py`) that are part of
  the 208-passing backend suite QUAL-01 recorded. What remains unverified is strictly the *live network
  leg* to Polygon's servers.

**This is a stated limitation, not a skipped check, and no assertion anywhere in this phase was relaxed
to accommodate it.** The three states that *could* be live-tested were live-tested, at full strength:
the mock state was proven with an invalid-key negative control rather than a bare `[mock]` string match,
and the real-LLM state was required to clear both the mock branch *and* the HTTP-200 failure fallback.

CONTEXT.md **D-03** is the decision that scoped it this way, and CONTEXT.md's Deferred Ideas records
that testing the real Massive/Polygon path live is **deferred indefinitely** — not merely postponed to
a later phase of this milestone — because it depends on obtaining a credential that is out of scope for
the project as currently constrained.

### Carry-forward deviation: the `Market data source:` startup log line (from plan 04-02)

This plan's original acceptance criterion expected `docker logs finally-env` to contain the literal
`Market data source: GBM Simulator` line. It does **not**, and plan 04-02 had already established why:
the `logger.info(...)` call exists at `backend/app/market/factory.py:30`, but uvicorn's default logging
config does not enable propagation for application-module loggers at INFO, so no `app.market.factory`
record reaches the container's stdout. Confirmed again here — `finally-env`'s complete log is:

```
   Building finally-backend @ file:///app/backend
      Built finally-backend @ file:///app/backend
Uninstalled 1 package in 3ms
Installed 1 package in 0.58ms
INFO:     Started server process [41]
INFO:     Waiting for application startup.
INFO:     Application startup complete.
INFO:     Uvicorn running on http://0.0.0.0:8000 (Press CTRL+C to quit)
INFO:     172.17.0.1:36900 - "GET /api/health HTTP/1.1" 200 OK
```

The assertion was **not relaxed and not dropped** — it was replaced with the strictly stronger
in-container `create_market_data_source()` probe recorded in State 1, which interrogates the running
container's actual behavior instead of trusting a log string, plus a direct check of the branch's
*input* (`MASSIVE_API_KEY` length `0`). Per plan 04-02's analysis this is an **observability gap, not a
defect**: the app behaves exactly as `planning/PLAN.md` §5 specifies, no PLAN.md contract requires the
line to be visible, and fixing it would mean editing `backend/app/main.py`'s logging setup — application
source, outside this plan's scope guard, which would trigger plan 04-04's re-verification gate for a
purely cosmetic change.

### Inline fixes

**No defects found.** All three live-testable `.env` states behaved exactly as `planning/PLAN.md` §5,
`backend/CLAUDE.md`, and `backend/app/llm/mock.py`'s docstring document, on the first attempt. The
CONTEXT.md D-01 fix-inline path was never triggered for DEPLOY-04, and **no file under `backend/app`,
`backend/db`, or `frontend/src` was modified by this plan** — so plan 04-04 does not need to re-verify
QUAL-01/QUAL-02 on account of plan 04-03. `.env`, `.env.example`, `docker-compose.yml`, `Dockerfile`,
and `scripts/*.ps1` are likewise untouched (`git diff -- .env .env.example docker-compose.yml` → no
output).

### Cleanup — no temporary artifact leaked

| Behavior | Command | Result | Status |
|----------|---------|--------|--------|
| `finally-env` container + volume removed | `docker rm -f finally-env`; `docker volume rm finally-env-data` | `finally-env`; `finally-env-data` | ✓ PASS |
| `finally-real` container + volume removed | `docker rm -f finally-real`; `docker volume rm finally-real-data` | `finally-real`; `finally-real-data` | ✓ PASS |
| No throwaway container survives | `docker ps -a --format "{{.Names}}"` | `prelegal-frontend-1` / `prelegal-backend-1` / `kanban-studio` / `keen_mayer` — identical to the DEPLOY-01 before-state; no `finally-env`, no `finally-real` | ✓ PASS |
| No throwaway volume survives | `docker volume ls --format "{{.Name}}"` | `finally-data` (only) | ✓ PASS |
| **The user's real `finally-data` volume was never touched** | `docker volume ls` before vs. after | present before, present after. No container named `finally` was created, no `docker volume prune`, no `docker system prune`, and no `docker rm -v` against `finally` was run at any point by this plan | ✓ PASS |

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

**Source-change gate (plan 04-04, run at sign-off).** `git diff --name-only -- backend/app backend/db
frontend/src` → empty. `git log --name-only --pretty=format: 2009b0b..HEAD -- backend/app backend/db
frontend/src \| sort -u` → empty (`2009b0b` = `docs(phase-03): evolve PROJECT.md after phase completion`,
confirmed HEAD immediately before Phase 4 via `git log --oneline -1 2009b0b`). Both commands returned
empty, so **no application source was touched anywhere in Phase 4** and the figures above are the
**Wave-1 figures, re-affirmed unchanged at sign-off** — not a post-fix re-measurement. This agrees with
what plans 04-01 through 04-03 and Tasks 1-2 of this plan each independently reported about their own
inline-fix activity (all: "no defects found," no application source modified).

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

**Source-change gate (plan 04-04, run at sign-off).** Same gate as QUAL-01, evaluated once for both
sections: `git diff --name-only -- backend/app backend/db frontend/src` → empty;
`git log --name-only --pretty=format: 2009b0b..HEAD -- backend/app backend/db frontend/src \| sort -u`
→ empty. Both empty, so the frontend figures above are also the **Wave-1 figures, re-affirmed unchanged
at sign-off**, not a post-fix re-measurement.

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

**Status:** ✅ **complete** — signed off 2026-08-01 (plan 04-04) on measured results across all six
requirement IDs. This is the milestone's final quality gate.

### Requirement-ID-to-ROADMAP-criterion mapping

`.planning/ROADMAP.md` lists 5 numbered Phase 4 success criteria; `.planning/REQUIREMENTS.md` lists 6
requirement IDs. Criterion 5 ("Full backend pytest suite (192+/192) and full frontend vitest suite pass
together as the final combined baseline") covers **both** QUAL-01 and QUAL-02, which is the source of the
5-vs-6 count difference (see the Section-to-Criterion table at the top of this file):

| Requirement ID | ROADMAP criterion | Recorded by |
|-----------------|---------------------|-------------|
| DEPLOY-01 | 1 | plan 04-02 |
| DEPLOY-02 | 2 | plan 04-02 |
| DEPLOY-03 | 3 | plan 04-04 |
| DEPLOY-04 | 4 | plan 04-03 |
| QUAL-01 | 5 (first half) | plan 04-01, re-affirmed at sign-off by plan 04-04 |
| QUAL-02 | 5 (second half) | plan 04-01, re-affirmed at sign-off by plan 04-04 |

### Measured figures per requirement ID

- **DEPLOY-01** — `docker build -t finally .` → **exit 0**, **~72 seconds** wall-clock, resulting image
  `finally:latest` (`7da465e8a6a2`, 885MB). Both stages (`node:20-slim` frontend export,
  `python:3.12-slim` backend `uv sync --frozen`) genuinely executed (not cache replays). No defects; no
  `Dockerfile`/`.dockerignore` edit.
- **DEPLOY-02** — 9 documented `/api/*` routes (PLAN.md §8) plus the static export at `/`, all reachable
  from one container with correct status codes (200/201/204 as appropriate) and correct content types;
  `/api/stream/prices` SSE stream verified with **12** `data:` frames observed in a 6-second window at the
  documented ~500ms cadence. Fresh-volume seed check: **$10,000.00** cash, **0** positions, exactly the
  10 documented default tickers. No defects; no `backend/app`/`backend/db`/`frontend/src` file modified.
- **DEPLOY-03** — four script invocations (`start_windows.ps1` ×2, `stop_windows.ps1` ×2), **all exit 0**,
  each pair showing distinguishable per-run behavior (create-and-run vs. already-running;
  stop/remove/intact vs. does-not-exist early-exit). Persistence before/after (real `finally-data`
  volume): `cash_balance` **31.544999999999078**, NVDA `quantity` **0.75**, NVDA `avg_cost`
  **821.2600000000001** — numerically identical pre-stop and post-restart; snapshot count held at
  **145**. Port/volume mapping (`docker inspect --format`) matches `docker-compose.yml` exactly
  (8000→8000, `finally-data` at `/app/db`). All three flagged `.ps1`-vs-`.sh` divergences resolved as
  documented non-defects (leading-slash filter, multi-line `docker images -q`,
  `$ErrorActionPreference`) — none required a code change. No defects; neither `.ps1` script was edited.
- **DEPLOY-04** — three live-tested `.env` states (simulator default, `LLM_MOCK=true`, real
  OpenRouter/Cerebras call made exactly once per D-03) all behaved exactly as documented; the Massive
  path (`MASSIVE_API_KEY` set) was **verified by code inspection only** — no Massive/Polygon API key is
  available in this environment, so `MassiveDataSource` was never exercised at runtime (its sibling
  branch of the same conditional, the selection logic, and its ABC conformance were all confirmed; its
  unit tests are part of the 208-passing QUAL-01 suite). No defects; no application source modified.
- **QUAL-01** — `cd backend && uv run --extra dev pytest -q` → **208 passed, 0 failed**, **27.21s**
  (≥ 208 post-Phase-2 count, > 192 contractual floor); `ruff check` → exit 0. **Source-change gate ran at
  sign-off and returned empty** (`git diff --name-only` and `git log --name-only 2009b0b..HEAD`, both
  scoped to `backend/app`/`backend/db`/`frontend/src`) — these are the **Wave-1 figures, re-affirmed
  unchanged**, not a post-fix re-measurement.
- **QUAL-02** — `cd frontend && npm test` → **18 test files passed (18), 151 tests passed (151)**,
  **5.19s**, 0 failures; `npx tsc --noEmit` → **exit 0**. Same source-change gate as QUAL-01, same empty
  result — the **Wave-1 figures, re-affirmed unchanged**.

### Final Docker end state

Container `finally` **removed** (stopped and `rm`'d by the last `stop_windows.ps1` run in Task 2), the
`finally-data` volume **intact** and untouched (`docker volume inspect finally-data` succeeds). A single
`scripts/start_windows.ps1` invocation brings the app back up on `http://localhost:8000` with all prior
portfolio/trade/chat data preserved.

### Caveats stated explicitly (so a reader does not have to discover them)

- **Massive/Polygon path (DEPLOY-04, state 4):** not live-tested anywhere in this phase — no
  `MASSIVE_API_KEY` credential is available in this environment. Verified by code inspection of
  `backend/app/market/factory.py`'s two-branch selection logic, `MassiveDataSource`'s ABC conformance, and
  its existing unit test coverage (part of the 208-passing QUAL-01 suite). Per CONTEXT.md's Deferred
  Ideas, live-testing this path is deferred indefinitely, not merely postponed within this milestone.
- **`scripts/start_mac.sh` / `scripts/stop_mac.sh`** were deliberately **not verified** in this phase —
  no macOS environment is available. This is out of scope for Phase 4 specifically (ROADMAP.md's Phase 4
  success criteria name only the Windows scripts), not a gap in the project as a whole.
- **Real-LLM call (DEPLOY-04, state 3)** was a deliberate one-time manual verification (CONTEXT.md D-03),
  not added to any automated suite — the project's standing exclusion of the real LLM network path from
  `pytest`/`vitest`/Playwright (cost/nondeterminism) is unchanged.
- **Worktree-only `.env` copy (DEPLOY-03):** this plan executed inside an isolated git worktree that does
  not check out gitignored files; `.env` was copied verbatim from the main checkout so the scripts'
  preflight guard could run. A normal (non-worktree) checkout already has `.env` present — this is not a
  script defect and required no code change.
- **Whole-directory secret-material grep:** the case-insensitive extended-regex check for OpenRouter-key
  shaped strings, run recursively over the whole phase directory, matches lines in `04-01-PLAN.md` /
  `04-02-PLAN.md` / `04-03-PLAN.md` / `04-04-PLAN.md` / `04-02-SUMMARY.md` / `04-03-SUMMARY.md`. Every
  match is that check's own literal pattern text, quoted verbatim as part of those files' documented
  acceptance-criteria commands (self-referential), not an actual credential value. The same check scoped
  to this file alone returns no output, and no real API key value was ever pasted into any evidence file
  in this phase.

No pending-status placeholder remains anywhere in this file (every prior underscore-prefixed placeholder
this document ever carried has been replaced with measured evidence above). Every one of the six
requirement-ID sections above contains at least one literal command paired with literal output.
