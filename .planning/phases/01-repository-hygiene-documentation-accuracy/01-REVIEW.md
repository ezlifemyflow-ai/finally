---
phase: 01-repository-hygiene-documentation-accuracy
reviewed: 2026-07-28T16:01:56Z
depth: standard
files_reviewed: 1
files_reviewed_list:
  - backend/CLAUDE.md
findings:
  critical: 0
  warning: 0
  info: 1
  total: 1
status: issues_found
---

# Phase 1: Code Review Report

**Reviewed:** 2026-07-28T16:01:56Z
**Depth:** standard
**Files Reviewed:** 1
**Status:** issues_found (info only — no blockers or warnings)

## Summary

The reviewed change (commit `ec6c2da`) replaces a stale claim in `backend/CLAUDE.md`'s "API Layer" section — the previous text said static frontend serving was "not wired yet" and pointed at a `# TODO` in `app/main.py`. That `# TODO` no longer exists in `app/main.py`; the file has mounted `StaticFiles` at `/` for some time.

I verified every factual claim in the new text against the current source:

- `app/main.py:132-134` — `frontend_dir = Path(__file__).resolve().parent.parent.parent / "frontend" / "out"`, mounted via `app.mount("/", StaticFiles(directory=str(frontend_dir), html=True), name="static")`. Matches the doc's code quote exactly.
- Registration order in `app/main.py:114-134` — `create_stream_router` → `portfolio_router` → `watchlist_router` → `chat_router` → `health_router` → static mount, mount registered last. Matches the doc's claim and ordering.
- `frontend_dir.is_dir()` conditional with `logger.warning(...)` fallback and no 404 for `/api/*` when the export is missing — matches `app/main.py:133-136`.
- The added `/api/chat` to the served-routes list — confirmed `chat_router` is included (`app/main.py:120`).
- No remaining `# TODO` in `app/main.py` and no other stale "not wired yet" language left elsewhere in `backend/CLAUDE.md`.

I also spot-checked several other claims in the file that were touched incidentally by the same diff region (Database API section, module-layout table, DB-connection convention, ruff lint command) against `backend/db/connection.py`, `backend/db/crud.py`, `backend/app/api/portfolio.py`, `backend/app/api/watchlist.py`, `backend/app/api/health.py`, `backend/app/llm/mock.py`, `backend/app/schemas.py`, and `backend/pyproject.toml`. All matched the described behavior (sync vs. async route handlers, `TradeError` → HTTP 400 translation, ticker-detection regex, `ChatRequest` length bounds, ruff `select`/`ignore`/`line-length` config, and the `ruff check app/ db/ tests/` command matching the actual `db/` package location). No further inaccuracies found.

This is a narrowly-scoped, accurate documentation fix. No functional/behavioral risk; only a pre-existing minor structural nit noted below.

## Info

### IN-01: Duplicate `### Module layout` heading (pre-existing, not introduced by this change)

**File:** `backend/CLAUDE.md:114` and `backend/CLAUDE.md:164`
**Issue:** Two distinct `## `-level sections ("API Layer" and "LLM / Chat API") each contain an identically-named `### Module layout` subsection. This predates the reviewed change and isn't something this diff touched, but since GitHub/most Markdown renderers de-duplicate heading anchors by suffixing (`#module-layout`, `#module-layout-1`), any future cross-reference link to the second table would silently point at the wrong anchor if headings are reordered. No current in-repo link targets either anchor (checked via grep across the repo), so this has no active impact today — it's a latent readability/navigability nit only.
**Fix:** Rename one heading to be more specific, e.g. `### Module layout (API layer)` and `### Module layout (chat/LLM)`, so the two subsections have distinct, stable anchors.

---

_Reviewed: 2026-07-28T16:01:56Z_
_Reviewer: Claude (gsd-code-reviewer)_
_Depth: standard_
