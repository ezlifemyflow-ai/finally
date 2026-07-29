---
phase: 2
slug: data-integrity-hardening
status: draft
nyquist_compliant: true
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
| 02-01-T1 | 02-01 | 1 | DATA-01 | T-02-01, V12 | No `get_connection()` call outside `app/main.py` + `db/connection.py` | unit (static) | `uv run --extra dev pytest tests/test_db_connection_guard.py::TestGetConnectionCallSites -q` | created by this task | planned |
| 02-01-T1 | 02-01 | 1 | DATA-01 | T-02-02 | Scanner detects direct / attribute / aliased calls; ignores prose (positive+negative controls) | unit (control) | `uv run --extra dev pytest tests/test_db_connection_guard.py::TestScannerItself -q` | created by this task | planned |
| 02-01-T1 | 02-01 | 1 | DATA-01 | T-02-02 | Scan is non-trivial (>=25 files, includes `app/main.py` and `db/connection.py`) | unit (control) | `uv run --extra dev pytest tests/test_db_connection_guard.py::TestGetConnectionCallSites::test_scan_actually_covered_the_source_tree -q` | created by this task | planned |
| 02-01-T2 | 02-01 | 1 | DATA-01 | T-02-01 | Deleted default ticker is not resurrected by a repeat `get_connection()` (seed-gate regression) | unit | `uv run --extra dev pytest tests/db/test_connection.py -q` | file exists, test added | planned |
| 02-01-T3 | 02-01 | 1 | DATA-01 | T-02-04 | Stale resurrection-bug prose corrected in `db_utils.py`, `backend/CLAUDE.md`, `CONCERNS.md`; suite unaffected | suite + CLI grep | `uv run --extra dev pytest -q` plus the grep assertions in the task | n/a (docs) | planned |
| 02-02-T1 | 02-02 | 1 | DATA-02 | T-02-05, T-02-07 | `DEFAULT_HISTORY_LIMIT = 500` on the `Query` default; `gt=0` preserved; no `le=`; crud untouched | integration | `uv run --extra dev pytest tests/api/test_routes.py tests/db/test_crud.py -q` | file exists | planned |
| 02-02-T2 | 02-02 | 1 | DATA-02 | T-02-05 | No `?limit` returns <=500 rows (most recent window) against 600 seeded snapshots | integration | `uv run --extra dev pytest tests/api/test_routes.py -k history -q` | file exists, test added | planned |
| 02-02-T2 | 02-02 | 1 | DATA-02 | T-02-06 | Explicit `?limit=N` still overrides in both directions (no clamp, per D-05) | integration | `uv run --extra dev pytest tests/api/test_routes.py -k history -q` | file exists, test added | planned |
| 02-02-T2 | 02-02 | 1 | DATA-02 | T-02-07 | `?limit=0` still returns 422 | integration | `uv run --extra dev pytest tests/api/test_routes.py -k history -q` | file exists, test added | planned |
| 02-03-T1 | 02-03 | 2 | DATA-03 | T-02-09, T-02-13 | Service raises `ValueError` for a NEW ticker at the cap; no row written, market source untouched | unit | `uv run --extra dev pytest tests/services/test_watchlist_service.py -q` | file exists, tests added | planned |
| 02-03-T1 | 02-03 | 2 | DATA-03 | T-02-12 | Re-adding an EXISTING ticker at the cap still succeeds (idempotency survives the cap) | unit | `uv run --extra dev pytest tests/services/test_watchlist_service.py -q` | file exists, test added | planned |
| 02-03-T2 | 02-03 | 2 | DATA-03 | T-02-11 | `POST /api/watchlist` at cap -> 400 with the cap message in `detail` (fixes the pre-existing 500) | integration | `uv run --extra dev pytest tests/api/test_routes.py -q` | file exists, tests added | planned |
| 02-03-T3 | 02-03 | 2 | DATA-03 | T-02-10 | LLM `watchlist_changes` add at cap -> 200 with `status="failed"` + error text; watchlist did not grow | integration | `uv run --extra dev pytest tests/api/test_chat.py -q` | file exists, test added | planned |
| 02-03-T3 | 02-03 | 2 | QUAL-01 | — | Full suite green (>192 passing) and ruff clean — phase gate | suite | `uv run --extra dev pytest -q` and `uv run --extra dev ruff check app/ db/ tests/` | exists | planned |

*Reconciled against the actual plan/task IDs on 2026-07-29. Wave 0 gap (`tests/test_db_connection_guard.py`) is created by 02-01 Task 1, which is the first task of wave 1 and blocks nothing else.*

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

- [x] All tasks have `<automated>` verify or Wave 0 dependencies
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references (`test_db_connection_guard.py` — created by 02-01 Task 1)
- [x] No watch-mode flags
- [x] Feedback latency < 10s (~6s full suite)
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** reconciled with 02-01 / 02-02 / 02-03 PLAN.md on 2026-07-29
