# Phase 2: Data Integrity Hardening - Context

**Gathered:** 2026-07-29
**Status:** Ready for planning

<domain>
## Phase Boundary

This phase closes three specific, already-identified data-correctness/scaling footguns in the backend — no new features, no UI work. Scope is fixed by ROADMAP.md and REQUIREMENTS.md (DATA-01, DATA-02, DATA-03):

1. The two-DB-connection-entry-point footgun (`db.get_connection()` vs `app.db_utils.open_conn()`) — make misuse structurally harder, not just documented.
2. Unbounded growth of `portfolio_snapshots` via `GET /api/portfolio/history` — bound the API response.
3. No enforced maximum watchlist size — add a cap applied uniformly to manual and LLM-driven adds.

All backend-only, independent of Phase 1 and Phase 3. Full backend pytest suite (192+/192, plus new tests for all three fixes) must stay green throughout.

</domain>

<decisions>
## Implementation Decisions

### DB-connection footgun (DATA-01)
- **D-01:** Fix mechanism is a **test-based structural guard**, not a rename. Add a backend pytest test that statically scans application source (e.g. AST or regex scan of `backend/app/` and `backend/db/`) for calls to `db.get_connection()` and fails if any exist outside the allowed call sites: `app/main.py`'s lifespan and `tests/`. This runs as part of the existing pytest suite — no new tooling (no custom ruff rule, no separate CI script).
- **D-02:** No runtime guard. `get_connection()` itself is **not** changed to refuse repeated calls — its documented "safe to call repeatedly" contract stays intact. Enforcement is static/test-time only, catching misuse at the point a contributor writes a new call site, not at runtime.
- Existing names (`get_connection`, `open_conn`) stay as-is — no rename.

### Retention/pagination (DATA-02)
- **D-03:** **API-side default limit only** — no pruning, no downsampling job. Rows keep accumulating in SQLite indefinitely; that's acceptable at this project's scale (course/demo, short-lived container). The fix is bounding what a single `GET /api/portfolio/history` call can return, not what the DB stores.
- **D-04:** **Scope narrowed to `portfolio_snapshots` only**, confirmed during discussion by reading the actual call graph:
  - `db.crud.get_trades()` has **no calling route today** — it's not exposed via any API endpoint, so there's no unbounded-read exposure to fix for `trades`.
  - `db.crud.get_recent_chat_messages()` already defaults `limit=20` — already bounded.
  - `portfolio_snapshots` is the only table with both unbounded growth (new row every 30s via the background snapshot task, forever) *and* an unbounded read path (`GET /api/portfolio/history`'s `limit` query param defaults to `None`, returning the entire history table).
  - This means DATA-02's requirement text (which names all three tables) is satisfied by fixing `portfolio_snapshots` — the other two tables were already effectively guarded, verified by inspection rather than assumed.
- **D-05:** Default limit when `?limit` is omitted from `GET /api/portfolio/history`: **500** (~4.2 hours of snapshot history at the 30s interval). Explicit query param still overrides this (existing `Query(default=None, gt=0)` behavior on the route is preserved; the service/route layer applies 500 only when the caller passes nothing).

### Watchlist max size cap (DATA-03)
- **D-06:** Cap is **25 tickers** (2.5x the default 10-ticker seed watchlist).
- **D-07:** Enforcement follows the **existing `TradeError`-style pattern**: `add_ticker_to_watchlist()` raises a plain `ValueError` with a human-readable message (e.g. `"Watchlist is full (max 25 tickers)"`) when the cap would be exceeded. No new error-handling code — `POST /api/watchlist` already translates domain `ValueError`s to HTTP 400 the same way ticker-normalization errors are handled today, and the chat route already surfaces a `ValueError` from watchlist changes as a per-item `failed` entry with the error text. One message string, used identically on both paths.

### Claude's Discretion
- Exact implementation of the static-scan pytest guard (AST-based vs regex-based source scan) — whichever is simplest and least brittle against the existing codebase's import style (`from db import get_connection`).
- Where the 25-ticker cap constant lives (e.g. a module-level constant in `app/services/watchlist.py`, following the same pattern as other magic numbers in that file).
- Whether the 500-snapshot default is applied in the route (`app/api/portfolio.py`) or pushed down into `get_portfolio_snapshots`/the service layer — whichever matches existing conventions better (route layer shapes HTTP concerns; service layer already does no HTTP-specific work per `backend/CLAUDE.md`'s layering rules).

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Project/requirements
- `.planning/PROJECT.md` — Active requirements, constraints, milestone Core Value
- `.planning/REQUIREMENTS.md` — DATA-01, DATA-02, DATA-03 (exact requirement text), Quality Bar (QUAL-01)
- `.planning/ROADMAP.md` — Phase 2 success criteria and dependencies
- `planning/PLAN.md` — Section 7 (Database schema), Section 8 (API endpoints) — the documented contract this phase must not violate

### Codebase analysis (source of the three footguns)
- `.planning/codebase/CONCERNS.md` — "Two DB connection entry points, easy to misuse" (lines ~17-21), "Unbounded growth of append-only tables" (lines ~23-27), "No watchlist size limit" (lines ~29-33), plus the "Fragile pattern" note on the DB-connection split (lines ~79-81)
- `backend/CLAUDE.md` — "DB-connection convention -- important gotcha" section: full rationale for why `get_connection()` vs `open_conn()` are deliberately distinct, and the exact resurrection-bug mechanism (`INSERT OR IGNORE` + `UNIQUE(user_id, ticker)`) this phase must not accidentally break while adding the guard

### Files this phase will touch
- `backend/db/connection.py` (`get_connection`), `backend/app/db_utils.py` (`open_conn`), `backend/app/deps.py` (`db_conn`), `backend/app/main.py` (lifespan call site, `_snapshot_loop`)
- `backend/app/api/portfolio.py`, `backend/db/crud.py` (`get_portfolio_snapshots`) — default limit
- `backend/app/services/watchlist.py`, `backend/app/api/watchlist.py`, `backend/app/schemas.py`, `backend/app/api/chat.py` (watchlist_changes handling) — cap enforcement

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `TradeError(ValueError)` pattern in `app/services/portfolio.py` — the watchlist cap should raise the same way (plain `ValueError`, human-readable message), reusing the error-translation code already present in both the REST route (`HTTPException(400, ...)`) and the chat route (per-item `failed` result).
- `tests/db/test_connection.py` already tests the `get_connection`/`open_conn` split's core bug (delete-then-reconnect resurrection) — the new structural-guard test is additive, not a replacement.

### Established Patterns
- Domain exceptions never import FastAPI (`backend/CLAUDE.md`'s Error Handling conventions) — the watchlist cap's `ValueError` must be raised from `app/services/watchlist.py`, not from the route layer.
- `app/services/*` modules are plain functions over `sqlite3.Connection` + `PriceCache`, directly callable by the chat engine — any new validation (watchlist cap) belongs there, not duplicated in both `app/api/watchlist.py` and `app/api/chat.py`.

### Integration Points
- `add_ticker_to_watchlist()` in `app/services/watchlist.py` is the single call site for both `POST /api/watchlist` and the LLM's `watchlist_changes` — enforcing the cap there automatically covers both paths (confirmed during discussion as the reason a single check suffices).
- `GET /api/portfolio/history` in `app/api/portfolio.py` already has a `Query(default=None, gt=0)` `limit` param — the default-limit fix only needs to fill in behavior for the `None` case, not change the route's existing signature.

</code_context>

<specifics>
## Specific Ideas

No UI or visual specifics — this is a backend-only, non-visual hardening phase. The three fixes are precisely scoped by the discussion above: test-based structural guard (no rename, no runtime guard), 500-row default snapshot limit (API-side only, no pruning), and a 25-ticker watchlist cap enforced once in the service layer.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope. The "all three tables" and "actual pruning" alternatives were considered and explicitly declined in favor of the narrower, evidence-based scope (see D-01 through D-05); they are not deferred work, they were assessed and ruled out for this milestone's scale.

### Reviewed Todos (not folded)
None — no pending todos matched this phase during `cross_reference_todos`.

</deferred>

---

*Phase: 2-Data Integrity Hardening*
*Context gathered: 2026-07-29*
