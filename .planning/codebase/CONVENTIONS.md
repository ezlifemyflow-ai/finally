# Coding Conventions

**Analysis Date:** 2026-07-27

This is a two-language monorepo: a Python/FastAPI backend (`backend/`) and a TypeScript/Next.js frontend (`frontend/`), plus a standalone Playwright E2E suite (`test/`). Conventions differ per side and are documented separately below. `backend/CLAUDE.md` is the authoritative, actively-maintained backend developer guide — read it directly for anything not covered here; it is kept current by the backend engineers and is more detailed than this summary for module-by-module behavior contracts (DB-connection lifecycle, chat auto-execution rules, LLM mock behavior, etc).

## Naming Patterns

**Backend (Python) files:**
- `snake_case.py` throughout: `app/services/portfolio.py`, `app/market/massive_client.py`, `db/connection.py`.
- One responsibility per module; module name matches its primary export's domain (`app/llm/client.py` → `call_llm`, `app/llm/mock.py` → `build_mock_response`).
- Test files mirror the module under test 1:1: `app/llm/client.py` → `tests/llm/test_client.py`.

**Backend functions/variables:**
- `snake_case` for functions and variables: `execute_trade`, `get_portfolio_state`, `existing_qty`.
- Private/internal helpers prefixed with a single underscore: `_snapshot_loop`, `_EPSILON`, `_TICKER_RE`, `_validate_ticker`.
- Boolean-returning or boolean state uses `has_`/`is_` prefixes: `has_live_price`, `is_first_observation` (frontend equivalent).

**Backend types:**
- Pydantic models: `PascalCase` nouns ending in `Out`/`Request`/`Response` by direction — `PositionOut`, `TradeRequest`, `ChatResponse`. Enums: `PascalCase` class, lowercase member values (`TradeSide.buy = "buy"`).
- Custom exceptions subclass the closest stdlib type and end in `Error`: `class TradeError(ValueError)`, `class LLMResponseError(...)`.

**Frontend (TypeScript) files:**
- Components: `PascalCase.tsx` matching the exported component name — `WatchlistPanel.tsx`, `ChatMessageBubble.tsx`, `PnlChart.tsx`.
- Hooks: `camelCase.ts` prefixed `use` — `usePriceFlash.ts`, `usePortfolioHistory.ts`, `useWatchlist.ts`.
- Test files are co-located, same name + `.test.ts`/`.test.tsx` suffix — `usePriceFlash.ts` → `usePriceFlash.test.ts`, `WatchlistPanel.tsx` → `WatchlistPanel.test.tsx`.
- Directories group by feature/domain, not by type: `components/watchlist/`, `components/chat/`, `components/portfolio/`, `components/trade/`, `components/chart/`.

**Frontend functions/variables:**
- `camelCase` throughout: `addTicker`, `getHistory`, `lastPriceRef`.
- React hooks/components: exported as named exports (not default exports) — `export function usePriceFlash(...)`, `export function WatchlistPanel(...)`.
- Types/interfaces: `PascalCase` — `PriceUpdate`, `HistoryPoint`, `UseWatchlistResult`. Prop-bag interfaces named `<Component>Props` (`ChatPanelProps`).

## Code Style

**Backend formatting/linting:**
- Tool: `ruff` (`backend/pyproject.toml`, `[tool.ruff]`). `line-length = 100`, `target-version = "py312"`.
- Lint rule sets: `E`, `F`, `I` (isort-style import sorting), `N` (naming), `W`. `E501` (line-too-long) explicitly ignored — deferred to the formatter.
- Run: `uv run --extra dev ruff check app/ db/ tests/`.
- Every module has `from __future__ import annotations` at the top when it uses modern type-hint syntax (`str | None`, `list[str]`) — see `app/services/portfolio.py`, `app/schemas.py`, `app/api/watchlist.py`.
- Every module and every public function/class carries a docstring explaining *why*, not just *what* — this codebase leans heavily on docstrings-as-design-rationale (see `app/services/portfolio.py`'s module docstring on epsilon tolerance and atomic transactions, or `app/main.py`'s comment on router mount order). Match this style for new modules: explain non-obvious decisions inline, not just parameter shapes.

**Frontend formatting/linting:**
- TypeScript `strict: true` plus `noUncheckedIndexedAccess: true` (`frontend/tsconfig.json`) — index access on arrays/records returns `T | undefined`; code must guard accordingly (see `MockEventSource.instances[...]` null-checks).
- Path alias `@/*` → `./src/*` (used everywhere: `@/types/api`, `@/hooks/useWatchlist`, `@/test/mockEventSource`). Always use the `@/` alias for cross-directory imports; use relative `./` imports only for same-directory siblings.
- No dedicated ESLint config file was found in `frontend/` (`next lint` is defined as an npm script but no `eslint.config.mjs`/`.eslintrc*` exists) — do not assume custom lint rules are enforced beyond `next lint`'s defaults; TypeScript's `strict` compiler settings are the primary static-analysis guardrail.
- Tailwind CSS for all styling (`frontend/tailwind.config.js`); no CSS modules or styled-components. Custom theme tokens (colors like `bg-base-800`, `text-ink-dim`, `border-border`) are defined in the Tailwind config — reuse these tokens rather than raw hex/arbitrary values in new components.
- `"use client"` directive at the top of every interactive component/hook file that uses React state or browser APIs (`PriceStreamContext.tsx`, `useWatchlist.ts`, `ChatPanel.tsx`).

## Import Organization

**Backend:**
1. `from __future__ import annotations` (if present) first.
2. Standard library imports.
3. Third-party imports (`fastapi`, `pydantic`).
4. First-party imports, grouped by package: `app.*` then `db.*`, alphabetized within each group (enforced by ruff's `I` rule).

Example (`backend/app/main.py`):
```python
from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.api.chat import router as chat_router
...
from db import get_connection, get_watchlist, init_db, insert_portfolio_snapshot
```

**Frontend:**
1. External packages (`react`, `vitest`, `@testing-library/*`).
2. Internal absolute imports via `@/` alias, typically types before implementation.
3. Relative sibling imports (`./ChatMessageBubble`, `./types`) last.

Example (`frontend/src/components/chat/ChatPanel.tsx`):
```typescript
import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { ChatResponse } from "@/types/api";
import { ChatMessageBubble } from "./ChatMessageBubble";
import type { ChatMessage } from "./types";
```

## Error Handling

**Backend:**
- Business-rule violations raise a domain-specific exception (`TradeError(ValueError)` in `app/services/portfolio.py`), carrying a human-readable message meant to be surfaced verbatim to the end user/chat UI — not a generic message plus a separate error code.
- Route handlers translate domain exceptions to HTTP status codes at the boundary (e.g. `TradeError` → `HTTPException(400, ...)`); business-logic modules (`app/services/*`) never import FastAPI or raise `HTTPException` directly, keeping them importable/testable without a running app (see `backend/CLAUDE.md`'s note that `execute_trade` must be directly callable by the LLM chat engine).
- External/network failures (LLM calls) are wrapped in a custom error type (`LLMResponseError`) at the client boundary (`app/llm/client.py`) rather than letting raw provider exceptions propagate; callers (`app/api/chat.py`) catch this one type and degrade gracefully — the `/api/chat` endpoint **never returns 5xx** for an LLM failure, it returns 200 with a canned fallback message (see `backend/CLAUDE.md` "Request / response shape").
- Background tasks (`_snapshot_loop` in `app/main.py`) catch broad `Exception`, log via `logger.exception(...)`, and continue the loop — a single failed iteration must not kill a long-running background task.
- Multi-step DB writes that must be atomic are wrapped in `with conn:` (sqlite3's transaction context manager) so they commit or roll back as a unit — see `execute_trade`'s single `with conn:` block covering position, cash, trade log, and snapshot.

**Frontend:**
- All API-calling hooks (`useWatchlist`, presumably the missing `@/lib/api` module too) wrap calls in `try/catch`, distinguish a typed `ApiError` from generic failures via `instanceof`, and store a separate `error`/`actionError` string in state rather than throwing across component boundaries. Pattern:
```typescript
try {
  const item = await api.addWatchlistTicker(normalized);
  ...
} catch (err) {
  setActionError(err instanceof ApiError ? err.message : "Couldn't add that ticker.");
  return false;
}
```
- Components never crash on unexpected/malformed API response shapes — defensive extraction with `Array.isArray(...)` guards (see `ChatPanel.tsx`'s `actionsFromResponse`) so a backend contract drift degrades to "just show the message" instead of throwing.
- SSE parse failures are silently swallowed (`PriceStreamContext.tsx`'s `onmessage`: `try { payload = JSON.parse(event.data) } catch { return; }`) — a single malformed frame is dropped, not treated as a connection failure.

## Comments

- Both backend and frontend favor **rationale comments** over restating code: explain *why* a non-obvious choice was made (a workaround, a perf constraint, a design tradeoff), not what the next line does. Example (`PriceStreamContext.tsx`):
```typescript
// Build a fresh array each tick rather than mutating in place --
// this array is handed by reference straight into Recharts' `data`
// prop (MainChart, Sparkline), and mutating a live chart data array
// in place is asking for trouble (observed: it goes non-extensible
// after ~264 pushes and `.push()` starts throwing).
```
- Backend module/function docstrings routinely cross-reference `PLAN.md` sections and `backend/CLAUDE.md` for shared context (e.g. `"per PLAN.md 7, snapshots also happen immediately after every trade"`). Follow this pattern for new backend code — cite the plan section driving a design decision.
- No JSDoc block-comment convention on the frontend; inline `/** ... */` doc comments are used sparingly on exported types/functions to explain intent (`FlashState.token`'s doc comment in `usePriceFlash.ts`).

## Function Design

**Backend:** Business-logic functions take an open `sqlite3.Connection` (or `PriceCache`) as an explicit first argument rather than reaching for module-level globals or FastAPI dependency injection — this keeps `app/services/*` importable and testable independent of FastAPI (see `backend/CLAUDE.md` module-layout table). Route handlers stay thin: open a connection, delegate to a service function, shape the response, done — no business logic in `app/api/*.py`.

**Frontend:** Hooks encapsulate one piece of server/derived state each (`useWatchlist`, `usePortfolio`, `usePriceFlash`) and return a small, explicit result object (not a raw context value) — e.g. `{ tickers, loading, error, addTicker, removeTicker, refresh, actionError }`. Presentational components favor **prop injection over internal hook calls** for testability: `WatchlistPanel` takes `watchlist: ReturnType<typeof useWatchlist>` as a prop rather than calling `useWatchlist()` itself, so tests can pass a fully-controlled fake object without mocking modules (see `WatchlistPanel.test.tsx`'s `makeWatchlist()` helper).

## Module Design

- **Backend:** Package `__init__.py` files act as curated public-API re-export points — `app/market/__init__.py` re-exports `PriceCache`, `PriceUpdate`, `MarketDataSource`, `create_market_data_source`, `create_stream_router`; `app/services/__init__.py` re-exports the service-layer public functions; `db/__init__.py` re-exports `get_connection`, `init_db`, `DEFAULT_DB_PATH`, and all `db.crud` functions. Import from the package root (`from app.market import PriceCache`), not the submodule directly (`from app.market.cache import PriceCache`), matching what `backend/CLAUDE.md` documents as the intended import surface.
- **Frontend:** No barrel (`index.ts`) files observed — components/hooks are imported directly by file path via the `@/` alias. `frontend/src/types/api.ts` is a single flat file mirroring the entire backend API contract (deliberately, per its own header comment: "kept in one file since the surface is small and it's useful to see the whole contract at a glance").
- **Cross-cutting contract discipline:** the frontend's `types/api.ts` explicitly cites `backend/CLAUDE.md` in comments as the source of truth for response shapes (e.g. the `ChatResponse` type's comment block). When backend response shapes change, `backend/CLAUDE.md` and `frontend/src/types/api.ts` must be updated together.

## Known Gap Affecting Conventions

`frontend/src/hooks/useWatchlist.ts`, `frontend/src/components/chat/ChatPanel.tsx`, and their tests all import from `@/lib/api` (expected at `frontend/src/lib/api.ts`), but no `frontend/src/lib/` directory exists in the current tree (confirmed via `git ls-tree -r HEAD`, and via `git log --all -- frontend/src/lib/api.ts`, which shows the file existed on a prior branch). This module — expected to export `api` (a typed REST client) and `ApiError` — needs to be recreated before the frontend will build or before any test that imports the real module (not `vi.mock`-ed) will pass. See `TESTING.md` "Known Gaps" for the testing impact.

---

*Convention analysis: 2026-07-27*
