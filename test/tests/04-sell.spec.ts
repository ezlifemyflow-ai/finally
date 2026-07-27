import { test, expect } from "@playwright/test";
import { apiPortfolio, gotoApp, positionRow } from "./helpers";

// PLAN.md section 12: "Sell shares: cash increases, position updates or
// disappears if fully sold." Covers both halves:
//   - a partial sell of the AAPL position from 03-buy.spec.ts (updates, stays)
//   - a fresh buy+full-sell of a second ticker (disappears entirely)
// Partial-selling AAPL (rather than fully closing it) is deliberate: later
// specs (05-visualization) need at least one open position for the heatmap.
test.describe.serial("4. Sell shares", () => {
  test("partial sell: cash increases, position quantity updates, row stays", async ({ page }) => {
    await gotoApp(page);

    const before = await apiPortfolio(page);
    const beforePos = before.positions.find((p) => p.ticker === "AAPL");
    expect(beforePos, "AAPL position from 03-buy.spec.ts must exist").toBeDefined();
    expect(beforePos!.quantity).toBeCloseTo(10, 6);

    await page.locator("#trade-ticker").fill("AAPL");
    await page.locator("#trade-qty").fill("4");
    await page.getByRole("button", { name: "Sell", exact: true }).click();

    await expect(page.getByText("Filled: sell 4 AAPL", { exact: false })).toBeVisible({
      timeout: 10_000,
    });

    const after = await apiPortfolio(page);
    const afterPos = after.positions.find((p) => p.ticker === "AAPL");
    expect(afterPos, "AAPL position should remain open after a partial sell").toBeDefined();
    expect(afterPos!.quantity).toBeCloseTo(6, 6);
    expect(after.cash_balance).toBeGreaterThan(before.cash_balance);

    await expect(positionRow(page, "AAPL")).toHaveCount(1);
    await expect(positionRow(page, "AAPL")).toContainText("6");
  });

  test("full sell: position disappears from the positions table entirely", async ({ page }) => {
    await gotoApp(page);

    await page.locator("#trade-ticker").fill("JPM");
    await page.locator("#trade-qty").fill("3");
    await page.getByRole("button", { name: "Buy", exact: true }).click();
    await expect(page.getByText("Filled: buy 3 JPM", { exact: false })).toBeVisible({ timeout: 10_000 });
    await expect(positionRow(page, "JPM")).toHaveCount(1);

    const before = await apiPortfolio(page);
    expect(before.cash_balance).toBeGreaterThan(0);

    await page.locator("#trade-ticker").fill("JPM");
    await page.locator("#trade-qty").fill("3");
    await page.getByRole("button", { name: "Sell", exact: true }).click();
    await expect(page.getByText("Filled: sell 3 JPM", { exact: false })).toBeVisible({ timeout: 10_000 });

    const after = await apiPortfolio(page);
    expect(after.positions.find((p) => p.ticker === "JPM")).toBeUndefined();
    await expect(positionRow(page, "JPM")).toHaveCount(0);
  });
});
