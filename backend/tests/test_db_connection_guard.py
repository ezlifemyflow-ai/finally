"""Structural guard: `db.get_connection()` may only be called at startup.

`get_connection()` re-runs `executescript(schema.sql)` plus a seed-gate
`SELECT` on every single call. That is wasteful per request, and the
call-site split is also defense-in-depth: if the profile-existence gate in
`db/seed.py` were ever weakened, a post-startup `get_connection()` would go
back to being able to resurrect a default watchlist ticker the user had
deliberately deleted. Post-startup connections must therefore go through
`app.db_utils.open_conn()` -- via `app.deps.db_conn` for requests, or
directly for background tasks (see `app.main._snapshot_loop`). The full
rationale lives in `backend/CLAUDE.md`, "DB-connection convention".

This test enforces that convention statically, at the moment a contributor
writes a new call site, rather than relying on prose that has to be read
first. It uses the `ast` module rather than a text search because this
codebase *discusses* `get_connection()` in many docstrings and comments; a
regex over raw file contents yields nine false positives to one real call
site, which is why a grep-based check was rejected.
"""

from __future__ import annotations

import ast
from pathlib import Path

# backend/tests/test_db_connection_guard.py -> backend/tests -> backend
BACKEND_DIR = Path(__file__).resolve().parent.parent
SCAN_ROOTS = ("app", "db")
TARGET = "get_connection"

#: Files permitted to call `get_connection()`.
#: - `app/main.py`: the FastAPI lifespan, the one sanctioned startup call.
#: - `db/connection.py`: defines it; `init_db()` wraps it.
#: `tests/` is outside SCAN_ROOTS entirely -- test fixtures legitimately
#: call it per-test against fresh temp-file DBs, by design.
#: Note that `app/db_utils.py` and `app/deps.py` only *mention*
#: `get_connection()` in their docstrings; neither calls it, so neither
#: belongs here.
ALLOWED_CALLERS = {Path("app/main.py"), Path("db/connection.py")}


def _local_names_for(tree: ast.AST, target: str) -> set[str]:
    """Names bound to `target` in this module, including `import ... as` aliases."""
    names: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom):
            for alias in node.names:
                if alias.name == target:
                    names.add(alias.asname or alias.name)
    return names


def find_get_connection_calls(source: str, filename: str) -> list[int]:
    """Line numbers of every `get_connection(...)` call expression in `source`.

    Takes source *text* rather than a path so the scanner's own behavior can
    be pinned with one-line synthetic inputs (see `TestScannerItself`).
    """
    tree = ast.parse(source, filename=filename)
    bound = _local_names_for(tree, TARGET)
    lines: list[int] = []
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        func = node.func
        if isinstance(func, ast.Name) and func.id in bound:
            lines.append(node.lineno)
        elif isinstance(func, ast.Attribute) and func.attr == TARGET:
            lines.append(node.lineno)
    return sorted(lines)


def _scan() -> tuple[list[Path], list[str]]:
    """Return (scanned relative paths, violation descriptions).

    Allowlist membership is compared as `Path` objects derived from
    `relative_to(BACKEND_DIR)`, never as raw strings: on Windows the
    separator is `\\`, so `"app\\main.py" == "app/main.py"` is False and a
    string comparison would silently disable the allowlist.
    """
    scanned: list[Path] = []
    violations: list[str] = []
    for root in SCAN_ROOTS:
        for path in sorted((BACKEND_DIR / root).rglob("*.py")):
            rel = path.relative_to(BACKEND_DIR)
            scanned.append(rel)
            if rel in ALLOWED_CALLERS:
                continue
            for lineno in find_get_connection_calls(
                path.read_text(encoding="utf-8"), str(path)
            ):
                violations.append(f"{rel.as_posix()}:{lineno}")
    return scanned, violations


class TestGetConnectionCallSites:
    """The real invariant: no unsanctioned `get_connection()` call sites."""

    def test_no_unsanctioned_get_connection_calls(self):
        _scanned, violations = _scan()
        assert not violations, (
            "db.get_connection() called outside the sanctioned startup path:\n  "
            + "\n  ".join(violations)
            + "\n\nget_connection() re-runs schema creation and seeding. Post-startup "
            "code must use app.db_utils.open_conn() -- via app.deps.db_conn(request) "
            "in a route, or directly in a background task (see app.main._snapshot_loop). "
            "See backend/CLAUDE.md, 'DB-connection convention'."
        )

    def test_scan_actually_covered_the_source_tree(self):
        """Guard against a silently-empty scan that would pass forever."""
        scanned, _violations = _scan()
        assert len(scanned) >= 25, f"only scanned {len(scanned)} files"
        assert Path("app/main.py") in scanned
        assert Path("db/connection.py") in scanned


class TestScannerItself:
    """Positive/negative controls: prove the scanner can still fail."""

    def test_detects_direct_import_call(self):
        src = "from db import get_connection\n\ndef bad(p):\n    return get_connection(p)\n"
        assert find_get_connection_calls(src, "<synthetic>") == [4]

    def test_detects_module_attribute_call(self):
        src = "import db\n\ndef bad(p):\n    return db.get_connection(p)\n"
        assert find_get_connection_calls(src, "<synthetic>") == [4]

    def test_detects_aliased_import_call(self):
        src = "from db import get_connection as gc\n\ndef bad(p):\n    return gc(p)\n"
        assert find_get_connection_calls(src, "<synthetic>") == [4]

    def test_ignores_docstring_and_comment_mentions(self):
        src = (
            '"""Never call get_connection() here."""\n'
            "# get_connection(p) would reseed\n"
            "def ok(p):\n"
            "    return open_conn(p)\n"
        )
        assert find_get_connection_calls(src, "<synthetic>") == []
