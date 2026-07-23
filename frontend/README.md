# FinAlly Frontend

Next.js (App Router) + TypeScript, built as a static export (`output: 'export'`)
and served by the FastAPI backend at the same origin in production. See
`../CLAUDE.md` / `../planning/PLAN.md` for the full product spec.

## Scripts

```bash
npm install

npm run dev      # next dev on :3000, proxies /api/* -> http://localhost:8000
                 # (see next.config.js rewrites -- dev-only, no-op in the export build)
npm run build    # static export -> ./out
npm test         # vitest run (unit tests, jsdom + React Testing Library)
npm run test:watch
npm run lint
```

Run the backend separately for local development:

```bash
cd ../backend && uv run uvicorn app.main:app --reload --port 8000
```

## Static export output

`npm run build` produces `frontend/out/` -- a fully static site (no Node
server required). This is what gets mounted by FastAPI's `StaticFiles` (see
the `# TODO` in `backend/app/main.py`) and copied into the production Docker
image.

## Charting: Recharts, everywhere

Recharts (SVG-based) is used for the sparklines, the main ticker chart, the
portfolio value line chart, and the P&L treemap. One library was chosen
deliberately over mixing in a second (e.g. a canvas-based lib for the main
chart) because:

- The chart surfaces here are small and low-frequency (SSE ticks arrive at
  ~500ms, not 60fps), so Recharts' SVG re-renders are not a bottleneck at
  this data volume (10 tickers, a few hundred points of client-accumulated
  history each).
- Recharts is the only option among the common choices with a first-class
  `Treemap` (needed for the portfolio heatmap) alongside line/area charts,
  so one dependency covers every visualization in the spec instead of two.
- `isAnimationActive={false}` is set on the live-updating charts (main
  chart, sparklines, P&L chart) so a fast-arriving SSE tick doesn't queue up
  a competing enter animation against the next one.

## State / data flow

- `src/context/PriceStreamContext.tsx` owns the single `EventSource`
  connection to `/api/stream/prices`, the latest-price map, the
  connection-status dot state, and a per-ticker history buffer (capped ~480
  points) that sparklines and the main chart read from -- accumulated
  client-side since page load, per PLAN.md S6/S10 (there is no historical
  prices REST endpoint).
- Price-flash (green/red background flash on a changed price) is driven by
  `src/hooks/usePriceFlash.ts`: it compares the new price to the last one
  seen, and on a real change bumps a `token` used as a React `key` on the
  price `<span>`. Remounting the node restarts the CSS keyframe animation
  (`flash-up`/`flash-down` in `tailwind.config.js`) on its own -- there is no
  `setTimeout` anywhere adding/removing a class.
- `src/hooks/usePortfolio.ts`, `usePortfolioHistory.ts`, `useWatchlist.ts`
  wrap the REST endpoints (`/api/portfolio*`, `/api/watchlist*`) with
  loading/error state and the mutation helpers the trade bar, watchlist
  panel, and chat panel call into.
- `src/lib/api.ts` is the single fetch layer -- every call is a same-origin
  relative path, so no base URL or CORS config is needed in `next dev`
  (via the rewrite) or in the production static export (served by the same
  FastAPI process).

## Testing

Vitest + React Testing Library + jsdom. `src/test/setup.ts` polyfills
`Element.prototype.scrollTo` (unimplemented in jsdom) and loads
`@testing-library/jest-dom` matchers. `src/test/mockEventSource.ts` is a
minimal `EventSource` stand-in so components that read the live price
context can be tested by manually emitting SSE-shaped payloads, without a
real network connection.

Covered: price-flash animation triggering on an actual price change (and
not on the very first observation, and not when the price is unchanged),
watchlist add/remove interactions, positions table P&L rendering
(color + sign), and the chat panel's loading indicator / message rendering
/ inline trade-and-watchlist confirmations / error fallback.
