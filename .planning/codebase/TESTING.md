# Testing Patterns

**Analysis Date:** 2026-07-27

This codebase has three independent test suites: backend unit tests (pytest), frontend component/hook tests (Vitest + React Testing Library), and a full-stack E2E suite (Playwright, in the top-level `test/` directory, run against a real built Docker image). They do not share tooling or fixtures.

## Test Framework

### Backend - pytest

**Runner:**
- `pytest>=8.3.0` + `pytest-asyncio>=0.24.0` + `pytest-cov>=5.0.0`, declared under `[project.optional-dependencies] dev` in `backend/pyproject.toml`.
- Config: `[tool.pytest.ini_options]` in `backend/pyproject.toml` - `testpaths = ["tests"]`, `python_files = ["test_*.py"]`, `python_classes = ["Test*"]`, `python_functions = ["test_*"]`, `asyncio_mode = "auto"` (async `def test_*` functions run without an explicit `@pytest.mark.asyncio` decorator).

**Run Commands:**
```bash
cd backend
uv sync --extra dev                          # Install test/lint deps
uv run --extra dev pytest -v                  # Run all tests
uv run --extra dev pytest --cov=app           # With coverage
uv run --extra dev pytest tests/services/     # One subsystem
uv run --extra dev ruff check app/ db/ tests/ # Lint
```

**Scale:** 192 `test_*` functions across 20 test files (`backend/tests/`) as of this analysis.

### Frontend - Vitest + React Testing Library

**Runner:**
- `vitest@^2.1.8`, config at `frontend/vitest.config.ts`: `environment: "jsdom"`, `setupFiles: ["./src/test/setup.ts"]`, `globals: true`, `css: false`.
- Assertion/DOM matchers: `@testing-library/jest-dom` (registered via `frontend/src/test/setup.ts`'s `import "@testing-library/jest-dom/vitest"`).
- Rendering/interaction: `@testing-library/react` + `@testing-library/user-event`.

**Run Commands:**
```bash
cd frontend
npm install
npm test          # vitest run (single pass, CI mode)
npm run test:watch # vitest (watch mode)
```

**Note:** `node_modules` is not installed in this checkout, so the frontend suite could not be executed live during this analysis - patterns below are derived from static reading of the test files themselves.

### E2E - Playwright (test/)

**Runner:**
- `@playwright/test@^1.48.0`, isolated `package.json` at `test/package.json` (deliberately separate from `frontend/package.json` - "test tooling, not app code").
- Config: `test/playwright.config.ts`. Points at an already-running container; this config never builds or starts the app - that is `test/docker-compose.test.yml`'s job. `baseURL` defaults to `http://localhost:8000`, overridable via `BASE_URL` env var. `fullyParallel: false`, `workers: 1`, `retries: 0` - tests are intentionally sequential and order-dependent. Chromium only, viewport 1600x1000 (desktop-first per PLAN.md).

**Run Commands:**
```bash
# Full containerized run (spins up app + Playwright container):
docker compose -f test/docker-compose.test.yml up --build --abort-on-container-exit --exit-code-from playwright
docker compose -f test/docker-compose.test.yml down -v

# Against an already-running container on the host:
cd test
npm install
npx playwright test
npx playwright test --headed
npx playwright show-report
```

**Environment:** The containerized app under test runs with `LLM_MOCK=true` (`test/docker-compose.test.yml`), against a throwaway named Docker volume (`finally-test-data`) - never the real dev/prod `db/` volume - so every run starts from a clean, freshly-seeded DB ($10k cash, 10 default tickers, no positions, no chat history).

## Test File Organization

**Backend:**
- Tests live in `backend/tests/`, mirroring `backend/app/`'s and `backend/db/`'s package structure 1:1: `tests/api/`, `tests/db/`, `tests/llm/`, `tests/market/`, `tests/services/`.
- Naming: `test_<module_under_test>.py`, e.g. `app/llm/client.py` -> `tests/llm/test_client.py`. `tests/market/test_simulator_source.py` tests `SimulatorDataSource`'s integration with `PriceCache` beyond `test_simulator.py`'s pure-math tests.
- Each subdirectory that needs shared fixtures has its own `conftest.py` (`tests/api/conftest.py`, `tests/db/conftest.py`, `tests/services/conftest.py`) in addition to the root `tests/conftest.py`.

**Frontend:**
- Co-located: every test file sits next to the module it tests, same base name - `WatchlistPanel.tsx` + `WatchlistPanel.test.tsx` in `components/watchlist/`, `usePriceFlash.ts` + `usePriceFlash.test.ts` in `hooks/`.
- Shared test-only helpers live in `frontend/src/test/`: `setup.ts` (global setup, run once) and `mockEventSource.ts` (a reusable `EventSource` polyfill for jsdom, shared by any test exercising the SSE-driven `PriceStreamContext`).
- Only 6 test files currently exist (`ChatPanel.test.tsx`, `PositionsTable.test.tsx`, `WatchlistPanel.test.tsx`, `WatchlistRow.test.tsx`, `usePriceFlash.test.ts`) - most components (`MainChart.tsx`, `PnlChart.tsx`, `PortfolioHeatmap.tsx`, `TradeBar.tsx`, `Header.tsx`, `TickerTape.tsx`, `ConnectionDot.tsx`) and hooks (`usePortfolio.ts`, `usePortfolioHistory.ts`) have no dedicated test file yet.

**E2E:**
- `test/tests/`, one spec file per user-facing scenario from PLAN.md section 12, numerically prefixed to convey intended run order: `01-fresh-start.spec.ts`, `02-watchlist.spec.ts`, `03-buy.spec.ts`, `04-sell.spec.ts`, `05-visualization.spec.ts`, `06-chat.spec.ts`, `07-sse-resilience.spec.ts`.
- `test/tests/helpers.ts` centralizes all page-object-style locators (`watchlistSection`, `positionRow`, `apiPortfolio`, `gotoApp`, etc.) and default fixtures (`DEFAULT_TICKERS`) - new specs should reuse these rather than re-deriving selectors.

## Test Structure

**Backend - class-per-scenario-group, method-per-case:**
```python
class TestExecuteTradeBuy:
    def test_buy_success_updates_cash_and_position(self, conn, cache):
        cache.update("AAPL", 150.0)
        result = execute_trade(conn, cache, "AAPL", "buy", 10)
        assert result["trade"]["ticker"] == "AAPL"
        ...

    def test_weighted_average_cost_across_multiple_buys(self, conn, cache):
        ...
```
`Test*` classes group related cases (`TestGetPortfolioState`, `TestExecuteTradeBuy`, `TestCallLLMSuccess`, `TestCallLLMFailureModes`); each `test_*` method is a single, narrowly-scoped assertion story with a descriptive name that doubles as documentation.

**Frontend - describe/it, one behavior per it:**
```typescript
describe("usePriceFlash", () => {
  it("does not flash on the very first observed price (no prior baseline to compare)", () => {
    const { result } = renderHook(() => usePriceFlash(makeUpdate(100, "up")));
    expect(result.current.token).toBe(0);
  });
});
```
`it(...)` descriptions are full sentences describing observable behavior, not implementation. `beforeEach`/`afterEach` install/tear down global mocks (`installMockEventSource()` / `vi.unstubAllGlobals()`).

**E2E - test.describe.serial, numbered top-level comment linking back to PLAN.md:**
```typescript
// PLAN.md section 12: "Buy shares: cash decreases, position appears in the
// positions table, portfolio updates." Buys 10 AAPL -- this position is
// intentionally left open so later specs (05-visualization) can rely on it.
test.describe.serial("3. Buy shares", () => {
  test("buying AAPL decreases cash by exactly qty * fill price and creates the position", async ({ page }) => {
    ...
  });
});
```
**Critical convention:** E2E specs are stateful across files by design - `workers: 1`, `fullyParallel: false`, and specs are numbered so later specs (e.g. `05-visualization`) depend on state left behind by earlier ones (e.g. `03-buy`'s open AAPL position). Do not parallelize or reorder E2E specs without checking cross-spec dependencies documented in each spec's header comment.

## Mocking

### Backend

**Network/LLM calls - `monkeypatch.setattr`, never mock frameworks:**
```python
monkeypatch.setattr(
    "app.llm.client.completion", lambda **kwargs: _FakeResponse(json.dumps(payload))
)
```
Patches the imported symbol at its use site (`app.llm.client.completion`), not at its definition site (`litellm.completion`). `tests/llm/test_client.py` never calls the real network; `backend/CLAUDE.md` states a real OpenRouter/Cerebras call was only ever smoke-tested by hand, not part of the automated suite.

**Market data source - a hand-written fake, not a mock library:**
`tests/conftest.py` defines `FakeMarketDataSource(MarketDataSource)`, a full deterministic implementation of the same abstract interface the real `SimulatorDataSource`/`MassiveDataSource` implement, seeded with fixed known prices (`KNOWN_PRICES = {"AAPL": 150.0, "GOOGL": 100.0}` in `tests/api/conftest.py`) instead of GBM-randomized ones - this is what makes trade/valuation assertions exact rather than range-based. Reuse `FakeMarketDataSource` for any new test that needs a `MarketDataSource` without touching the real simulator.

**Database - always a real temp-file SQLite DB, never `:memory:` for app-level tests:**
```python
@pytest.fixture
def conn(tmp_path) -> sqlite3.Connection:
    connection = get_connection(tmp_path / "finally.db")
    yield connection
    connection.close()
```
`:memory:` is explicitly rejected by `app.db_utils.open_conn` and by `create_app(db_path=...)` (raises `ValueError`) because per-request connections can't share an in-memory DB across separate `sqlite3.connect()` calls - every test uses pytest's `tmp_path` fixture for a real, isolated file instead. Never point a test at the real `db/finally.db`, and never share a DB path across tests.

**FastAPI route tests - TestClient + full dependency injection via create_app(...):**
```python
@pytest.fixture
def app(db_path, price_cache, market_source):
    return create_app(
        db_path=db_path, price_cache=price_cache, market_source=market_source,
        snapshot_interval=10_000.0,
    )

@pytest.fixture
def client(app):
    with TestClient(app) as test_client:
        yield test_client
```
`create_app()` accepts `db_path`/`price_cache`/`market_source`/`snapshot_interval` as constructor parameters specifically so tests can inject fakes without any monkeypatching of internals - the project's primary DI seam for route-level tests.

### Frontend

**Global browser API - vi.stubGlobal + a hand-written class, not jsdom polyfill packages:**
```typescript
export function installMockEventSource() {
  MockEventSource.reset();
  vi.stubGlobal("EventSource", MockEventSource);
}
```
`frontend/src/test/mockEventSource.ts` implements a minimal `EventSource` (jsdom has none natively) with `.emit(data)` / `.emitError()` / `.emitOpen()` helper methods that tests call to simulate server pushes, exercising `PriceStreamContext`'s real `onmessage`/`onerror`/`onopen` wiring. Call `installMockEventSource()` in `beforeEach` and `vi.unstubAllGlobals()` in `afterEach` for any test that renders a component using `usePriceStream`/`PriceStreamProvider`.

**Module mocking - vi.mock with an inline factory, for the API client:**
```typescript
vi.mock("@/lib/api", () => ({
  api: { chat: vi.fn() },
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status = 400) { super(message); this.status = status; }
  },
}));
```
Used in `ChatPanel.test.tsx` to avoid real network calls. `vi.mocked(api.chat).mockReset()` in `beforeEach`, then `.mockResolvedValue(...)` / `.mockRejectedValue(...)` / `.mockReturnValue(new Promise(...))` per test to control timing.

**Dependency injection over module mocking - the preferred pattern for hook-driven components:**
Rather than mocking `useWatchlist` as a module, `WatchlistPanel` takes the hook's return value as a prop (`watchlist: ReturnType<typeof useWatchlist>`), so `WatchlistPanel.test.tsx` just constructs a plain object:
```typescript
function makeWatchlist(overrides: Partial<ReturnType<typeof useWatchlist>> = {}): ReturnType<typeof useWatchlist> {
  return {
    tickers: ["AAPL", "GOOGL"], loading: false, error: null,
    addTicker: vi.fn().mockResolvedValue(true),
    removeTicker: vi.fn().mockResolvedValue(true),
    refresh: vi.fn().mockResolvedValue(undefined),
    actionError: null,
    ...overrides,
  };
}
```
Prefer this pattern for new components that consume a data-fetching hook: accept the hook's result as a prop, and let a parent (or `page.tsx`) call the real hook - it avoids `vi.mock` entirely and gives tests full, type-checked control over every state permutation.

### E2E

No mocking at the browser/Playwright level - Playwright drives a real Chromium against the real containerized app. The only "mock" is server-side: `LLM_MOCK=true` swaps the real OpenRouter/Cerebras call for `app/llm/mock.py`'s deterministic responder, so `06-chat.spec.ts` can assert on exact, reproducible chat behavior (see `backend/CLAUDE.md`'s "LLM_MOCK=true exact behavior" section for the full rule set).

## Fixtures and Factories

**Backend:**
- `tests/conftest.py` (root): `FakeMarketDataSource` class and an `event_loop_policy` fixture for pytest-asyncio.
- `tests/services/conftest.py`: `conn` (seeded temp-file DB connection) and `cache` (empty `PriceCache`) - for testing `app/services/*` directly, no FastAPI involved.
- `tests/api/conftest.py`: `db_path`, `price_cache`, `market_source` (a `FakeMarketDataSource` seeded with `KNOWN_PRICES`), `app` (via `create_app(...)`), `client` (`TestClient`) - for route-level tests.
- No factory library (e.g. factory_boy) is used; test data is constructed inline as plain dicts/literals per test.

**Frontend:**
- No dedicated fixtures directory; sample data objects are declared as module-level consts at the top of each test file (see `PositionsTable.test.tsx`'s `winner`/`loser` `Position` objects) or built via small local factory functions returning typed objects (`makeUpdate(price, direction)` in `usePriceFlash.test.ts`, `makeWatchlist(overrides)` in `WatchlistPanel.test.tsx`) that accept a `Partial<T>` overrides object for per-test customization.

**E2E:**
- `test/tests/helpers.ts`'s `DEFAULT_TICKERS` constant is the closest thing to a shared fixture - the 10 seed tickers per PLAN.md section 7. No test-data factories; specs assert against the real seeded DB state and real trade math via `apiPortfolio(page)` (reads `/api/portfolio` directly, bypassing UI rounding/formatting, so numeric assertions can be exact via `toBeCloseTo`).

## Coverage

**Backend:** `pytest-cov` configured (`[tool.coverage.run]`/`[tool.coverage.report]` in `backend/pyproject.toml`), `source = ["app", "db"]`, `omit = ["tests/*"]`. No enforced minimum threshold (no `fail_under` set) - coverage is measured (`uv run --extra dev pytest --cov=app`) but not gated.

**Frontend:** No coverage tooling configured in `frontend/package.json` (`npm test` runs `vitest run` with no `--coverage` flag, and no coverage thresholds are set in `vitest.config.ts`).

**Frontend coverage gap:** Most UI components have no test file at all (`MainChart.tsx`, `PnlChart.tsx`, `PortfolioHeatmap.tsx`, `TradeBar.tsx`, `Header.tsx`, `TickerTape.tsx`, `ConnectionDot.tsx`, `Sparkline.tsx`, `ChatMessageBubble.tsx`) and neither do `usePortfolio.ts` or `usePortfolioHistory.ts`. Only chat, watchlist, positions-table, and price-flash logic currently have direct test coverage.

## Test Types

**Backend unit tests:** The large majority of the 192 tests. Scoped per PLAN.md section 12: market data (simulator GBM math, Massive response parsing, both conforming to `MarketDataSource`), portfolio (trade execution, P&L, edge cases), LLM (structured-output parsing, malformed-response handling, mock-mode rules), API routes (status codes, response shapes, error handling).

**Backend integration-ish tests:** `tests/api/*` tests exercise the full FastAPI stack (routing -> services -> DB) via `TestClient`, but still with a fake market source and temp DB.

**Frontend component/hook tests:** Render real components with React Testing Library against fake props/hooks/mocked globals; no snapshot testing observed - all assertions are behavior/DOM-content based (`screen.getByText`, `screen.getByRole`, `toBeInTheDocument`, `toHaveBeenCalledWith`).

**E2E:** Full-stack, real browser, real (containerized) backend, real SQLite DB, `LLM_MOCK=true` for chat determinism. Covers all seven PLAN.md section 12 scenarios including SSE reconnection resilience (`07-sse-resilience.spec.ts`, which restarts the app container mid-test via the Docker socket).

## Common Patterns

**Backend async testing (asyncio_mode = "auto", no decorator needed):**
```python
async def test_add_ticker_starts_source_and_writes_db(self, conn, cache):
    source = FakeMarketDataSource(cache)
    await add_ticker_to_watchlist(conn, source, cache, "PYPL")
```

**Backend error-path testing (pytest.raises):**
```python
def test_raises_on_non_json_content(self, monkeypatch):
    monkeypatch.setattr("app.llm.client.completion", lambda **kwargs: _FakeResponse("not json at all"))
    with pytest.raises(LLMResponseError):
        call_llm([{"role": "user", "content": "hi"}])
```

**Backend floating-point comparisons (always pytest.approx, never ==, for money/derived math):**
```python
assert state["cash_balance"] == pytest.approx(10000.0 - 1500.0)
assert pos["market_value"] == pytest.approx(1650.0)
```

**Frontend async user interaction (userEvent + waitFor/findBy*, never fixed setTimeout):**
```typescript
const user = userEvent.setup();
await user.type(screen.getByLabelText("Chat message"), "How is my portfolio doing?");
await user.click(screen.getByRole("button", { name: "Send" }));
expect(await screen.findByText("Thinking...")).toBeInTheDocument();
resolveChat({ message: "You're up 4% today." });
await waitFor(() => expect(screen.queryByText("Thinking...")).not.toBeInTheDocument());
```

**E2E polling for async server-driven UI changes (no fixed sleeps beyond a short poll interval):**
```typescript
export async function waitForPriceChange(page: Page, ticker: string, initial: string | null, timeoutMs = 20_000): Promise<string> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const current = await readWatchlistPrice(page, ticker);
    if (current && current !== initial) return current;
    await page.waitForTimeout(400);
  }
  throw new Error(`Price for ${ticker} did not change from ${initial} within ${timeoutMs}ms`);
}
```

## Known Gaps

- **Missing `frontend/src/lib/api.ts`:** `useWatchlist.ts` and `ChatPanel.tsx` import `{ api, ApiError }` from `@/lib/api`, but no `frontend/src/lib/` directory exists in the current tree (verified via `git ls-tree -r HEAD` and confirmed the file existed on a prior branch via `git log --all -- frontend/src/lib/api.ts`). `ChatPanel.test.tsx` still passes because it fully replaces the module with `vi.mock("@/lib/api", () => ({...}))`. `WatchlistPanel.test.tsx` also passes because `WatchlistPanel.tsx` only type-imports `useWatchlist` and receives its result as a prop, never importing `useWatchlist.ts` (and transitively `@/lib/api`) at runtime. However, any test or build step that does trigger the real module graph - a production `next build`, or a future test of `useWatchlist.ts`/`usePortfolio.ts`/`usePortfolioHistory.ts` directly - will fail until this module is recreated. Recreate `frontend/src/lib/api.ts` (a typed REST client exporting `api.getWatchlist/addWatchlistTicker/removeWatchlistTicker/chat/...` and an `ApiError extends Error` class with a `status` field) before relying on frontend build or full-suite test results.
- **node_modules not installed** in this checkout, so `npm test` could not be run live to confirm current pass/fail status - run `npm install` in both `frontend/` and `test/` before trusting any "tests pass" claim.
- **No coverage threshold enforcement** on either side - coverage is measured but not gated, so regressions in coverage will not fail CI/local runs automatically.
- **Sparse frontend component coverage** - see Coverage section above; most presentational components (charts, heatmap, header, trade bar) have zero test coverage.

---

*Testing analysis: 2026-07-27*
