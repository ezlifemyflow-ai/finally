---
phase: 2
slug: data-integrity-hardening
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-07-29
---

# Phase 2 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | pytest 8.3+ with pytest-asyncio (`asyncio_mode = "auto"`, function-scoped loop) |
| **Config file** | `backend/pyproject.toml` → `[tool.pytest.ini_options]` (`testpaths = ["tests"]`) |
| **Quick run command** | `cd backend && uv run --extra dev pytest tests/<file> -q` (~2-3s) |
| **Full suite command** | `cd backend && uv run --extra dev pytest -q` (verified: 192 passed in 6.14s) |
| **Estimated runtime** | ~6 seconds (full suite) |

Lint gate: `cd backend && uv run --extra dev ruff check app/ db/ tests/` (verified: All checks passed!). Baseline: 192/192 green, ruff clean, as of 2026-07-29.

---

## Sampling Rate

- **After every task commit:** Run the single targeted file command from the Per-Task table below (~2-3s), plus `uv run --extra dev ruff check app/ db/ tests/`.
- **After every plan wave:** `cd backend && uv run --extra dev pytest -q` — full suite, ~6s. Cheap enough to run every time.
- **Before `/gsd:verify-work`:** Full suite green (≥192 passing, strictly greater than 192 since every requirement adds tests) and ruff clean.
- **Max feedback latency:** ~6 seconds.

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 02-TBD | TBD | 0 | DATA-01 | V12 (advisory) | No `get_connection()` call outside `app/main.py` + `db/connection.py` | unit (static) | `uv run --extra dev pytest tests/test_db_connection_guard.py::TestGetConnectionCallSites -q` | ❌ Wave 0 (new file) |
| 02-TBD | TBD | 0 | DATA-01 | — | Scanner detects direct / attribute / aliased calls; ignores prose (positive control) | unit (control) | `uv run --extra dev pytest tests/test_db_connection_guard.py::TestScannerItself -q` | ❌ Wave 0 (new file) |
| 02-TBD | TBD | 0 | DATA-01 | — | Scan is non-trivial (≥25 files, includes `app/main.py`) | unit (control) | `uv run --extra dev pytest tests/test_db_connection_guard.py::TestGetConnectionCallSites::test_scan_actually_covered_the_source_tree -q` | ❌ Wave 0 (new file) |
| 02-TBD | TBD | 1 | DATA-01 | — | Deleted default ticker is not resurrected by a repeat `get_connection()` (seed-gate regression) | unit | `uv run --extra dev pytest tests/db/test_connection.py -q` | ✅ file exists, test missing |
| 02-TBD | TBD | 1 | DATA-02 | V13 | `GET /api/portfolio/history` with no `?limit` returns ≤500 rows | integration | `uv run --extra dev pytest tests/api/test_routes.py -k history -q` | ✅ file exists, test missing |
| 02-TBD | TBD | 1 | DATA-02 | V13 | Explicit `?limit=N` still overrides the default | integration | `uv run --extra dev pytest tests/api/test_routes.py -k history -q` | ✅ file exists, test missing |
| 02-TBD | TBD | 1 | DATA-02 | — | Existing history tests (1 snapshot / 0 snapshots) still pass | integration | `uv run --extra dev pytest tests/api/test_routes.py -k history -q` | ✅ exists (`test_routes.py:81,89`) |
| 02-TBD | TBD | 1 | DATA-03 | V5 | Service raises `ValueError` when adding a *new* ticker at the cap | unit | `uv run --extra dev pytest tests/services/test_watchlist_service.py -q` | ✅ file exists, test missing |
| 02-TBD | TBD | 1 | DATA-03 | V5 | Re-adding an *existing* ticker at the cap still succeeds (idempotency) | unit | `uv run --extra dev pytest tests/services/test_watchlist_service.py -q` | ✅ file exists, test missing |
| 02-TBD | TBD | 1 | DATA-03 | V7 | `POST /api/watchlist` at cap → 400 with the cap message in `detail` (also fixes the pre-existing 500 bug) | integration | `uv run --extra dev pytest tests/api/test_routes.py -k watchlist -q` | ✅ file exists, test missing |
| 02-TBD | TBD | 1 | DATA-03 | V5 | LLM `watchlist_changes` add at cap → 200 with `status="failed"` + error text | integration | `uv run --extra dev pytest tests/api/test_chat.py -q` | ✅ file exists, test missing |
| 02-TBD | TBD | 2 | QUAL-01 | — | Full suite green (192 baseline + new tests) | suite | `uv run --extra dev pytest -q` | ✅ |

*Task IDs and wave assignments are TBD until the planner produces PLAN.md — this table will be reconciled against actual plan/task IDs during planning.*

---

## Wave 0 Requirements

- [ ] `backend/tests/test_db_connection_guard.py` — new file; covers DATA-01 (call-site scan + scanner self-test + coverage-of-tree control). No framework install needed.

*No other gaps. pytest, pytest-asyncio, httpx, ruff, and all fixtures (`tmp_path`-based `db_path`, `client`, `conn`, `cache`, `FakeMarketDataSource`) already exist and are in use. No `conftest.py` changes required.*

---

## Manual-Only Verifications

*None — all phase behaviors have automated verification.*

---

## Security Domain

Security posture for this phase is narrow: backend-only, no new endpoint, no new input surface, no new dependency. Two of the three changes are hardening controls in their own right.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no | Single-user localhost by explicit design (PLAN.md §2). Out of scope per `.planning/PROJECT.md`. |
| V3 Session Management | no | No sessions exist. |
| V4 Access Control | no | No auth model; `user_id="default"` hardcoded throughout. Documented, accepted risk. |
| V5 Input Validation | yes | Pydantic v2 `field_validator` + `normalize_ticker` already validate ticker shape. DATA-03's cap is a resource-bound validation control; DATA-02's `limit` bound is a response-size control. Continue using `Query(gt=0)` rather than hand-rolled bounds. |
| V6 Cryptography | no | No crypto in this phase. |
| V7 Error Handling & Logging | yes | Error messages must not leak internals. Fixing the `POST /api/watchlist` 500→400 gap converts an unhandled-exception 500 (which could expose a traceback) into a controlled 400 with a curated message. Keep the message business-level, never include a path or stack. |
| V12 Files & Resources | yes (advisory) | The guard test reads source files under a fixed, code-controlled root via `rglob` — no user input, no traversal risk. |
| V13 API & Web Service | yes | `GET /api/portfolio/history` currently permits an unbounded response. DATA-02 bounds the default path. |

### Known Threat Patterns for FastAPI + SQLite (this phase's surface)

| Pattern | STRIDE | Standard Mitigation | Status after this phase |
|---------|--------|---------------------|------------------------|
| Unbounded response / memory amplification on `GET /api/portfolio/history` | Denial of Service | Default + maximum page size on list endpoints | Partially mitigated. Default path bounded at 500 (D-05). Explicit `?limit=999999999` still unbounded by design (locked decision). |
| Resource exhaustion via unbounded watchlist (each ticker multiplies per-tick GBM work and SSE payload size for every connected client) | Denial of Service | Hard cap on collection size, enforced server-side at the single write path | Mitigated by DATA-03. |
| LLM-driven action amplification (a model or prompt-injected input adding hundreds of tickers) | Denial of Service / Tampering | Server-side validation applied to LLM actions on the same code path as human actions | Mitigated by DATA-03 — the cap sits in `app/services/watchlist.py`, so the LLM cannot bypass it. |
| SQL injection | Tampering | Parameterized queries only | Already mitigated — every statement in `db/crud.py` uses `?` placeholders. This phase adds no SQL. |
| Information disclosure via unhandled exception | Information Disclosure | Catch domain errors at the route boundary; return curated messages | Improved by the 500→400 fix. |
| Unauthenticated access to every endpoint | Spoofing / Elevation | Auth or network isolation | Unchanged and out of scope — documented accepted risk. |

**No new attack surface is introduced by this phase.** The guard test executes only at test time and reads only repo-controlled files.

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references (`test_db_connection_guard.py`)
- [ ] No watch-mode flags
- [ ] Feedback latency < 10s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
