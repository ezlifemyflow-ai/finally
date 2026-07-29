---
phase: 02-data-integrity-hardening
plan: 03
subsystem: backend-watchlist
tags: [watchlist, resource-limits, error-handling, dos-mitigation]
requires:
  - "02-02 (shared edit surface: backend/tests/api/test_routes.py)"
provides:
  - "MAX_WATCHLIST_SIZE = 25 policy constant in app/services/watchlist.py"
  - "Newness-gated watchlist cap enforced once, on the single shared write path"
  - "ValueError -> HTTP 400 translation on POST /api/watchlist"
affects:
  - "POST /api/watchlist (now 400 instead of 500 on any service ValueError)"
  - "POST /api/chat watchlist_changes (add-at-cap now returns status=failed)"
tech-stack:
  added: []
  patterns:
    - "Domain error raised in app/services, translated to HTTP at the route boundary (TradeError idiom)"
    - "Validate-before-mutate: the raise precedes the `with conn:` write block"
key-files:
  created: []
  modified:
    - backend/app/services/watchlist.py
    - backend/app/api/watchlist.py
    - backend/tests/services/test_watchlist_service.py
    - backend/tests/api/test_routes.py
    - backend/tests/api/test_chat.py
decisions:
  - "Cap enforced once in the service layer, never duplicated in the routes, so LLM-driven adds traverse the identical check (D-07)"
  - "HTTP 400 (not the DELETE route's 422) for a cap rejection: the payload is well-formed, the cap is a business rule"
metrics:
  duration: ~18 min
  completed: 2026-07-29
  tasks: 3
  commits: 4
  tests_added: 6
  suite: 208 passed (baseline 202)
---

# Phase 2 Plan 3: Watchlist Size Cap Summary

A 25-ticker watchlist cap enforced once in `app/services/watchlist.py` and gated on ticker *newness* so idempotent re-adds survive the boundary, plus the route-layer `ValueError` → HTTP 400 translation that `POST /api/watchlist` was missing entirely.

## What Was Built

**Task 1 — service-layer cap (TDD).** `MAX_WATCHLIST_SIZE = 25` with a `#:` rationale comment (each watched ticker adds per-tick GBM work and enlarges every `/api/stream/prices` frame; 25 is 2.5x the 10-ticker seed watchlist). The guard sits between `ticker.strip().upper()` and the `with conn:` block:

```python
if len(existing) >= MAX_WATCHLIST_SIZE and not any(r["ticker"] == ticker for r in existing):
```

The membership term is the load-bearing part — a bare `len(...) >= MAX` check would have broken the documented idempotency contract, turning any retry of an already-watched ticker into an error the moment the list filled up. Because the raise precedes both the write block and `await market_source.add_ticker(...)`, a rejected add leaves neither a DB row nor a live subscription behind. The docstring gained a `Raises:` section documenting the plain-`ValueError` contract and the surviving idempotency guarantee.

**Task 2 — route fix.** `add_ticker_route` now wraps the service call in `except ValueError as exc: raise HTTPException(status_code=400, detail=str(exc)) from exc`, inside the existing `with db_conn(request) as conn:` block, with the success `return` outside it — matching `app/api/portfolio.py`'s `TradeError` idiom exactly.

**Task 3 — LLM-path proof.** A test-only task: `app/api/chat.py` was not touched. Its existing `except Exception as exc:  # noqa: BLE001` handler already carries the cap message into a `status="failed"` entry, and the new test pins that, plus the fact that the watchlist did not grow.

## Key Decisions

| Decision | Why |
|---|---|
| Enforce in the service, not the route | Chat-driven adds call `add_ticker_to_watchlist` directly and never touch the REST route. A route-layer check would have left the LLM path uncapped — the exact bypass `test_llm_watchlist_add_at_cap_is_reported_failed` now guards. |
| Gate on newness, not row count | Preserves the idempotency contract at the boundary. Membership is compared after `.strip().upper()` because the DB stores tickers uppercased (pinned by the lowercase-`"aapl"`-at-cap test). |
| 400, not 422 | The DELETE route's 422 is for a malformed ticker. Here Pydantic has already validated the shape and would have 422'd pre-handler; a cap rejection is a well-formed request violating a business rule. |
| One message string, both surfaces | `"Watchlist is full (25 tickers max). Remove a ticker before adding PYPL."` reads correctly as an HTTP 400 `detail` and as a chat `watchlist_changes[].error`. Both tests assert on the same `"full"` substring. |

## Deviations from Plan

None — plan executed exactly as written. No auto-fix rules were triggered.

One plan-anticipated correction is worth recording explicitly, since it was the plan's stated highest-risk item:

**CRITICAL FINDING #2 confirmed empirically.** Before the Task 2 fix, `pytest tests/api/test_routes.py -k beyond_cap` failed with the raw `ValueError: Watchlist is full (25 tickers max)...` propagating uncaught out of `add_ticker_route` — confirming CONTEXT.md D-07's claim that the route "already translates domain ValueErrors to HTTP 400" was factually wrong. The route fix was therefore required, not optional; without it the REST half of Phase 2 Success Criterion 3 would have shipped as a 500.

## Verification

| Check | Result |
|---|---|
| `pytest tests/services/test_watchlist_service.py -q` | 9 passed (baseline 6, +3) |
| `pytest tests/api/test_routes.py -q` | 24 passed (post-02-02 baseline 22, +2) |
| `pytest tests/api/test_chat.py -q` | 15 passed (baseline 14, +1) |
| `pytest -q` (phase gate) | **208 passed**, 0 failed (baseline 202, gate required >192) |
| `ruff check app/ db/ tests/` | `All checks passed!` |
| Files changed vs. plan base | Exactly the 5 in `files_modified` |

Source assertions from the acceptance criteria, all confirmed:

- `MAX_WATCHLIST_SIZE = 25` appears once in `app/services/watchlist.py`; zero occurrences of `fastapi` or `class WatchlistError` there.
- The membership expression `any(r["ticker"] == ticker for r in existing)` sits on the same line as the `>= MAX_WATCHLIST_SIZE` comparison (line 100); the `raise ValueError` is line 101, the `with conn:` write is line 105 — ordering proof for no partial mutation.
- `app/api/watchlist.py`: one `HTTPException(status_code=400`, two `except ValueError as exc`, two `from exc`, and **zero** `MAX_WATCHLIST_SIZE` — the cap never leaked into the route layer.
- `app/api/chat.py`, `app/schemas.py`, `db/`, and `app/services/__init__.py` are untouched.

## Threat Mitigations Applied

All five `mitigate` dispositions in the plan's threat register are implemented and test-covered: T-02-09 (unbounded watchlist DoS) by the cap itself; T-02-10 (LLM action amplification) by service-layer placement plus the explicit non-bypass test; T-02-11 (500/traceback exposure) by the 400 translation with a curated message carrying no path or stack detail; T-02-12 (bypass via idempotent re-add or a drifting second check) by the newness gate plus single-enforcement-point verification; T-02-13 (partial mutation on rejection) by raising before the write block. T-02-SC is `accept` and trivially satisfied — this plan installed nothing; `pyproject.toml` and `uv.lock` are unchanged.

## Known Stubs

None. No placeholder values, empty data sources, or TODO markers were introduced.

## Self-Check: PASSED

- `backend/app/services/watchlist.py` — FOUND (modified, `MAX_WATCHLIST_SIZE = 25` present)
- `backend/app/api/watchlist.py` — FOUND (modified, 400 handler present)
- `backend/tests/services/test_watchlist_service.py` — FOUND (3 new tests)
- `backend/tests/api/test_routes.py` — FOUND (2 new tests)
- `backend/tests/api/test_chat.py` — FOUND (1 new test)
- `.planning/phases/02-data-integrity-hardening/02-03-SUMMARY.md` — FOUND
- Commits `71df532`, `d2a7652`, `55496a7`, `0e6f7b7` — all FOUND in `git log`

## Commits

| Commit | Type | Description |
|---|---|---|
| `71df532` | test | RED gate — failing tests for the watchlist size cap |
| `d2a7652` | feat | GREEN gate — `MAX_WATCHLIST_SIZE` + newness-gated guard |
| `55496a7` | fix | `ValueError` → HTTP 400 on `POST /api/watchlist` |
| `0e6f7b7` | test | LLM path cannot bypass the cap |

## TDD Gate Compliance

Task 1 followed the full cycle: `test(02-03)` RED commit (`71df532`, verified failing with `ImportError: cannot import name 'MAX_WATCHLIST_SIZE'`) → `feat(02-03)` GREEN commit (`d2a7652`). No REFACTOR commit — the implementation was already minimal and clean. Tasks 2 and 3 were non-TDD (`tdd` not set in the plan); Task 2 nonetheless ran its tests pre-fix to capture the 500-vs-400 regression evidence.

## For the Next Phase

- The `#: `-prefixed policy-constant-with-rationale pattern is now used in two places (`DEFAULT_HISTORY_LIMIT` from 02-02, `MAX_WATCHLIST_SIZE` here). Worth keeping as the house style for any further growth guardrails.
- `POST /api/watchlist` now converts *any* service `ValueError` to a 400, not just the cap. That is the desired blanket behavior, but it means a future non-business-rule `ValueError` from that call path would also present as a 400 rather than surfacing as an error. The function body is small and fully controlled, so this is acceptable today; a `WatchlistError(ValueError)` subclass is the tightening move if that path ever grows.
- The remaining append-only growth guardrails from PROJECT.md (`trades`, `chat_messages`) are not addressed by this plan — only `portfolio_snapshots` (02-02) and the watchlist (02-03) are capped so far.
