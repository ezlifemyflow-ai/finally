import type { Page, Locator } from "@playwright/test";

/** The 10 seed tickers per PLAN.md section 7 / backend/CLAUDE.md. */
export const DEFAULT_TICKERS = [
  "AAPL",
  "GOOGL",
  "MSFT",
  "AMZN",
  "TSLA",
  "NVDA",
  "META",
  "JPM",
  "V",
  "NFLX",
];

const CURRENCY_RE = /\$[\d,]+\.\d{2}/;

export function section(page: Page, heading: string): Locator {
  return page.locator("section", {
    has: page.getByRole("heading", { name: heading, exact: true }),
  });
}

export function watchlistSection(page: Page): Locator {
  return section(page, "Watchlist");
}

export function positionsSection(page: Page): Locator {
  return section(page, "Positions");
}

export function heatmapSection(page: Page): Locator {
  return section(page, "Portfolio Heatmap");
}

export function pnlSection(page: Page): Locator {
  return section(page, "Portfolio Value");
}

export function chatSection(page: Page): Locator {
  return section(page, "AI Assistant");
}

/** The <tr> for a given ticker inside the watchlist table (not any other table on the page). */
export function watchlistRow(page: Page, ticker: string): Locator {
  return watchlistSection(page)
    .locator("tbody tr")
    .filter({ has: page.getByText(ticker, { exact: true }) });
}

/** The <tr> for a given ticker inside the positions table. */
export function positionRow(page: Page, ticker: string): Locator {
  return positionsSection(page)
    .locator("tbody tr")
    .filter({ has: page.getByText(ticker, { exact: true }) });
}

/** Reads the currently-displayed price (e.g. "$190.50") out of a watchlist row. */
export async function readWatchlistPrice(page: Page, ticker: string): Promise<string | null> {
  const row = watchlistRow(page, ticker);
  if ((await row.count()) === 0) return null;
  const text = await row.first().innerText();
  const match = text.match(CURRENCY_RE);
  return match ? match[0] : null;
}

/** Polls the watchlist row for `ticker` until its displayed price changes from `initial`. */
export async function waitForPriceChange(
  page: Page,
  ticker: string,
  initial: string | null,
  timeoutMs = 20_000
): Promise<string> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const current = await readWatchlistPrice(page, ticker);
    if (current && current !== initial) return current;
    await page.waitForTimeout(400);
  }
  throw new Error(`Price for ${ticker} did not change from ${initial} within ${timeoutMs}ms`);
}

export interface ApiPosition {
  ticker: string;
  quantity: number;
  avg_cost: number;
  current_price: number | null;
  has_live_price: boolean;
  market_value: number;
  unrealized_pnl: number;
  pnl_percent: number;
}

export interface ApiPortfolio {
  cash_balance: number;
  total_value: number;
  positions: ApiPosition[];
}

/** Reads the authoritative portfolio state straight from the REST API
 * (bypassing any UI rounding/formatting) so trade-math assertions can be
 * exact rather than string-parsed off the DOM. */
export async function apiPortfolio(page: Page): Promise<ApiPortfolio> {
  const res = await page.request.get("/api/portfolio");
  if (!res.ok()) throw new Error(`GET /api/portfolio failed: ${res.status()}`);
  return res.json();
}

export async function gotoApp(page: Page): Promise<void> {
  await page.goto("/");
  // The watchlist starts in a "Loading watchlist..." state fed by
  // GET /api/watchlist; wait for the real table before asserting on rows.
  await watchlistSection(page).locator("table").waitFor({ state: "visible" });
}
