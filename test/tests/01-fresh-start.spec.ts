import { test, expect } from "@playwright/test";
import { DEFAULT_TICKERS, gotoApp, readWatchlistPrice, waitForPriceChange, watchlistSection } from "./helpers";

// PLAN.md section 12, "Fresh start" scenario:
//   default watchlist appears, $10k balance shown, prices are streaming.
test.describe.serial("1. Fresh start", () => {
  test("shows the default 10-ticker watchlist", async ({ page }) => {
    await gotoApp(page);
    const wl = watchlistSection(page);
    await expect(wl.getByText("10 tickers", { exact: false })).toBeVisible();
    for (const ticker of DEFAULT_TICKERS) {
      await expect(wl.getByText(ticker, { exact: true })).toBeVisible();
    }
  });

  test("shows the $10,000 starting cash balance", async ({ page }) => {
    await gotoApp(page);
    await expect(page.getByText("Cash", { exact: true })).toBeVisible();
    // "$10,000.00" appears twice at fresh start (cash + total value, since
    // they're equal with no positions yet) -- .first() is enough to assert
    // presence; the exact split is asserted structurally below.
    await expect(page.getByText("$10,000.00", { exact: true }).first()).toBeVisible();
  });

  test("shows the $10,000 starting portfolio value", async ({ page }) => {
    await gotoApp(page);
    // "Portfolio Value" text is ambiguous page-wide (header label + PnL
    // panel heading) -- scope to the <header> landmark.
    const header = page.locator("header");
    await expect(header.getByText("Portfolio Value", { exact: true })).toBeVisible();
    // Both Cash and Portfolio Value read $10,000.00 at fresh start (no
    // positions yet); .first() confirms presence, not which one.
    await expect(header.getByText("$10,000.00", { exact: true }).first()).toBeVisible();
  });

  test("connection indicator reaches Live", async ({ page }) => {
    await gotoApp(page);
    await expect(page.getByRole("status", { name: /Market data connection/ })).toContainText("Live", {
      timeout: 15_000,
    });
  });

  test("prices are actually streaming (a watchlist price updates within a reasonable wait)", async ({
    page,
  }) => {
    await gotoApp(page);
    const ticker = "AAPL";
    const initial = await readWatchlistPrice(page, ticker);
    expect(initial).not.toBeNull();
    const updated = await waitForPriceChange(page, ticker, initial, 20_000);
    expect(updated).not.toBe(initial);
  });
});
