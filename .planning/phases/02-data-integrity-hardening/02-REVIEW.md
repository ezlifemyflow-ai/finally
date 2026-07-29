---
phase: 02-data-integrity-hardening
reviewed: 2026-07-29T00:00:00Z
depth: standard
files_reviewed: 10
files_reviewed_list:
  - backend/CLAUDE.md
  - backend/app/api/portfolio.py
  - backend/app/api/watchlist.py
  - backend/app/db_utils.py
  - backend/app/services/watchlist.py
  - backend/tests/api/test_chat.py
  - backend/tests/api/test_routes.py
  - backend/tests/db/test_connection.py
  - backend/tests/services/test_watchlist_service.py
  - backend/tests/test_db_connection_guard.py
findings:
  critical: 1
  warning: 3
  info: 0
  total: 4
status: issues_found
---

# Phase 02: Code Review Report

**Reviewed:** 2026-07-29T00:00:00Z
**Depth:** standard
**Files Reviewed:** 10
**Status:** issues_found

## Summary

Reviewed the data-integrity-hardening changes: the watchlist cap enforcement
(`MAX_WATCHLIST_SIZE`), the `get_connection()`/`open_conn()` split and its
static AST guard, the portfolio history pagination default, and the
associated test suites. Most of this hardening is solid and well-tested —
the `test_db_connection_guard.py` AST scanner is a genuinely good piece of
defense-in-depth, and the cap-related tests in `test_watchlist_service.py`
and `test_routes.py` correctly pin the newness-gated (not count-gated) cap
semantics.

However, tracing the watchlist add call chain end-to-end
(`app/services/watchlist.py` → `app/api/watchlist.py` / `app/api/chat.py`)
surfaces a real non-atomic-write bug: the DB insert for a new watchlist
ticker commits *before* the live market-data-source registration, with no
compensating rollback if that second step fails. This produces a state
where the client is told the action failed while the ticker is actually
already persisted — exactly the kind of data-correctness footgun this
phase is meant to close out. A related, lower-severity ordering issue
exists in the remove path, and there's a smaller TOCTOU race in the cap
check itself under concurrent requests. Details below.

## Critical Issues

### CR-01: Non-atomic watchlist add — DB commit precedes market-source registration, no rollback on failure

**File:** `backend/app/services/watchlist.py:105-107`

**Issue:**

```python
with conn:
    add_watchlist_ticker(conn, ticker, user_id)
await market_source.add_ticker(ticker)
```

The DB insert is committed (the `with conn:` block exits and commits) *before*
`await market_source.add_ticker(ticker)` runs. If that call raises — e.g. a
transient network failure in `MassiveDataSource.add_ticker` when
`MASSIVE_API_KEY` is set (per `backend/CLAUDE.md`'s "Massive client: REST API
polling" description), or any other exception — the function has no
try/except around it and no compensating delete. The exception propagates
up with the DB write already durably committed.

This produces a real, provable inconsistency at both call sites:

- **REST route** (`backend/app/api/watchlist.py:36-53`): `add_ticker_route`
  only catches `ValueError` (line 51). Any other exception from
  `add_ticker_to_watchlist` is uncaught and becomes an unhandled 500 —
  the client is told the add failed, but a subsequent `GET /api/watchlist`
  would show the ticker already present (self-inflicted "ghost success").
- **Chat route** (`app/api/chat.py:149-159`, referenced for context —
  not itself in this review's file list but directly downstream of
  `watchlist.py`): the broad `except Exception` there reports the action as
  `status: "failed"` with an error message in the chat response, while the
  ticker has, in fact, already been persisted to the watchlist. The LLM
  (and the user reading its reply) would be told the add didn't happen when
  it did.

Neither failure path rolls back the DB row, so the only way this
self-heals is a subsequent idempotent add/remove call. This is precisely
the "reported status doesn't match actual persisted state" class of bug —
worth fixing given this phase's explicit goal of removing data-correctness
footguns before calling the app done.

Contrast with `remove_ticker_from_watchlist` (same file, lines 126-129),
which calls the market-source operation *first* — if it raises, nothing
has been persisted yet, so no partial state results on that path (see
WR-02 for the residual asymmetric-ordering risk in the other direction).

**Fix:** Make the two-system update atomic by rolling back the DB write if
market-source registration fails, so a raised exception always reflects
the true (unchanged) state:

```python
with conn:
    add_watchlist_ticker(conn, ticker, user_id)
try:
    await market_source.add_ticker(ticker)
except Exception:
    with conn:
        remove_watchlist_ticker(conn, ticker, user_id)
    raise
```

This preserves the idempotency contract (a retry after rollback behaves
identically to the first attempt) while guaranteeing that any exception
that escapes `add_ticker_to_watchlist` means "nothing was persisted,"
matching what both callers currently assume.

## Warnings

### WR-01: TOCTOU race in watchlist cap enforcement

**File:** `backend/app/services/watchlist.py:92-104`

**Issue:** The cap check reads the current watchlist (`existing =
get_watchlist(conn, user_id)`) and then, in a separate step, writes the new
row (`with conn: add_watchlist_ticker(...)`). Between the read and the
write there is no transaction isolating the two — Python's `sqlite3` module
only opens an implicit transaction around the DML statement, not around the
preceding `SELECT`. Two concurrent requests (e.g. a double-submit from the
frontend, or a REST call racing a chat-driven add) that both read the
watchlist at 24 of 25 tickers can both pass the `len(existing) >=
MAX_WATCHLIST_SIZE` check and both insert a new, distinct ticker,
overshooting the cap to 26. Low practical likelihood for a single-user
localhost app, but it is a genuine gap in the cap guarantee the tests
assert (`test_add_new_ticker_at_cap_raises` and the route-level
equivalent), which only exercise the sequential case.

**Fix:** Perform the read-check-write as a single write transaction (e.g.
`BEGIN IMMEDIATE` before the count read) so a concurrent second caller
blocks until the first's insert is visible, or re-check the count inside
the same `with conn:` block immediately before the insert:

```python
with conn:
    existing = get_watchlist(conn, user_id)  # re-read inside the write txn
    if len(existing) >= MAX_WATCHLIST_SIZE and not any(
        r["ticker"] == ticker for r in existing
    ):
        raise ValueError(...)
    add_watchlist_ticker(conn, ticker, user_id)
```

### WR-02: Ordering asymmetry between add and remove increases failure-mode severity for remove

**File:** `backend/app/services/watchlist.py:115-129`

**Issue:** `remove_ticker_from_watchlist` calls `await
market_source.remove_ticker(ticker)` *before* persisting the DB delete
(`with conn: remove_watchlist_ticker(...)`), the opposite order from
`add_ticker_to_watchlist`. If the market-source call succeeds but the
subsequent DB delete raises (e.g. a disk-level sqlite error — rare, but
possible), the ticker stops streaming live prices (removed from
`PriceCache` and the source) yet remains listed in the user's watchlist
indefinitely, showing null/stale price fields via `_to_item`'s "no cached
price" branch, until a follow-up remove call happens to succeed. This is a
worse residual-inconsistency shape than the equivalent failure in the
add path once WR-01/CR-01 fixes are applied (add commits DB last under the
proposed fix; remove commits DB last already, but only after the
side-effecting call, with no rollback path available since "un-removing"
from the market source isn't equivalent to the original add).

**Fix:** Either flip the order to match `add`'s DB-first pattern (persist
the delete first, then tell the market source — if the market-source call
then fails, the user simply sees stale price data next tick rather than a
watchlist row that never converges), or apply the same
try/except-and-compensate pattern used in the CR-01 fix so a failure in
either step is reported accurately and leaves no orphaned state.

### WR-03: Connection-setup duplication between `open_conn()` and `get_connection()` has already drifted

**File:** `backend/app/db_utils.py:1-32` (docstring), cf.
`backend/db/connection.py:69-74`

**Issue:** `db_utils.py`'s module docstring (lines 25-27) states that
`open_conn()` connections are "configured the same way `get_connection()`
configures its connections (row factory, pragmas)". This is not accurate:
`get_connection()` sets `PRAGMA journal_mode = WAL` for file-backed
databases (`db/connection.py:72-73`); `open_conn()` sets `row_factory`,
`PRAGMA foreign_keys = ON`, and `PRAGMA busy_timeout = 5000` but never sets
`journal_mode`. In practice this happens to be harmless today because
`journal_mode = WAL` is a persistent property of the database file once set
by any connection, not a per-connection setting — but the claim in the
docstring is factually wrong, and the two pragma-setup blocks are
copy-pasted rather than shared, which is exactly how this kind of drift
happens. If a future pragma is added to one function assuming the other
"already matches" (per the docstring's claim), the two connection paths
will silently diverge for a pragma that *is* per-connection (e.g.
`synchronous`), unlike `journal_mode`.

**Fix:** Extract the shared pragma setup into one helper used by both
modules (or have `db_utils.open_conn()` re-assert `journal_mode = WAL` too,
purely for documentation-accuracy/defensive-consistency, even though it's
a no-op), and correct the docstring to state precisely which pragmas are
shared vs. `get_connection()`-only:

```python
# db/connection.py and app/db_utils.py both import this
def _configure_connection(conn: sqlite3.Connection) -> None:
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 5000")
```

---

_Reviewed: 2026-07-29T00:00:00Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
