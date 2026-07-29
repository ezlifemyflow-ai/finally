# Phase 2: Data Integrity Hardening - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-29
**Phase:** 2-Data Integrity Hardening
**Areas discussed:** DB-connection footgun fix mechanism, Retention/pagination policy for trades/portfolio_snapshots/chat_messages, Watchlist max size cap

---

## DB-connection footgun fix mechanism

| Option | Description | Selected |
|--------|-------------|----------|
| Test-based structural guard | Add a backend pytest test that statically scans source for calls to `db.get_connection()` and fails if any exist outside allowed call sites (`app/main.py`'s lifespan, `tests/`). | ✓ |
| Rename only | Rename `get_connection()`/`open_conn()` to make the distinction obvious at the call site. | |
| Both | Rename + add the pytest guard. | |

**User's choice:** Test-based structural guard.
**Notes:** Fits DATA-01's "structurally harder, not just documented" requirement directly, without new tooling or touching existing call sites' names.

| Option | Description | Selected |
|--------|-------------|----------|
| Static/test-time only | `get_connection()` unchanged at runtime; guard is static/test-time only. | ✓ |
| Add a runtime guard too | `get_connection()` tracks first call and raises/warns on subsequent calls. | |

**User's choice:** Static/test-time only.
**Notes:** Preserves `get_connection()`'s documented "safe to call repeatedly" contract.

---

## Retention/pagination policy for trades, portfolio_snapshots, chat_messages

| Option | Description | Selected |
|--------|-------------|----------|
| API-side default limit only | Give `GET /api/portfolio/history` a sane default limit when no `?limit` passed; no pruning. | ✓ |
| Actually prune/downsample old rows | Add a periodic retention job in addition to the API limit. | |

**User's choice:** API-side default limit only.
**Notes:** No data deletion; acceptable at course-project scale.

| Option | Description | Selected |
|--------|-------------|----------|
| portfolio_snapshots only | Only table with unbounded growth + unbounded read path. | ✓ |
| All three tables | Apply default-limit treatment to all three for consistency. | |

**User's choice:** portfolio_snapshots only.
**Notes:** Verified during discussion by grepping the codebase: `get_trades()` has no calling route (not exposed via any API endpoint today); `get_recent_chat_messages()` already defaults `limit=20`. Only `portfolio_snapshots` (via `GET /api/portfolio/history`, `limit=None` default) has real unbounded exposure.

| Option | Description | Selected |
|--------|-------------|----------|
| 2,880 (1 full day) | Matches CONCERNS.md's ~2,880 snapshots/day math. | |
| 500 (~4 hours) | Tighter cap, smaller default payload. | ✓ |
| Other value | Free-text custom number. | |

**User's choice:** 500.
**Notes:** Follow-up question raised because 500 rows at a 30s interval is only ~4.2 hours of chart history — user confirmed this tradeoff is acceptable.

---

## Watchlist max size cap

| Option | Description | Selected |
|--------|-------------|----------|
| 25 | 2.5x the default 10-ticker watchlist. | ✓ |
| 50 | 5x the default. | |
| Other value | Free-text custom number. | |

**User's choice:** 25.

| Option | Description | Selected |
|--------|-------------|----------|
| Same TradeError-style pattern | Plain `ValueError` from `add_ticker_to_watchlist()`, reusing existing error-translation on both REST and chat paths. | ✓ |
| Different message per path | Distinct message strings for REST 400 vs chat `failed` entry. | |

**User's choice:** Same TradeError-style pattern.
**Notes:** No new error-handling code needed — both `POST /api/watchlist` and the chat route already translate `ValueError` the same way ticker-normalization errors are handled.

---

## Claude's Discretion

- AST-based vs regex-based implementation of the static-scan pytest guard.
- Where the 25-ticker cap constant lives in `app/services/watchlist.py`.
- Whether the 500-snapshot default is applied in the route layer or the service/CRUD layer.

## Deferred Ideas

None — discussion stayed within phase scope. The "all three tables" and "actual pruning" alternatives were considered and explicitly declined for this milestone's scale, not deferred as future work.
