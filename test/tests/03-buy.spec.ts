import { test, expect } from "@playwright/test";
import { apiPortfolio, gotoApp, positionRow } from "./helpers";

// PLAN.md section 12: "Buy shares: cash decreases, position appears in the
// positions table, portfolio updates." Buys 10 AAPL -- this position is
// intentionally left open (not fully sold) so later specs (05-visualization,
// which needs a non-empty heatmap) can rely on it still being there.
test.describe.serial("3. Buy shares", () => {
  test("buying AAPL decreases cash by exactly qty * fill price and creates the position", async ({
    page,
  }) => {
    await gotoApp(page);

    const before = await apiPortfolio(page);
    expect(before.positions.find((p) => p.ticker === "AAPL")).toBeUndefined();

    await page.locator("#trade-ticker").fill("AAPL");
    await page.locator("#trade-qty").fill("10");
    await page.getByRole("button", { name: "Buy", exact: true }).click();

    await expect(page.getByText("Filled: buy 10 AAPL", { exact: false })).toBeVisible({
      timeout: 10_000,
    });

    const after = await apiPortfolio(page);
    const position = after.positions.find((p) => p.ticker === "AAPL");
    expect(position).toBeDefined();
    expect(position!.quantity).toBeCloseTo(10, 6);

    const expectedCash = before.cash_balance - 10 * position!.avg_cost;
    expect(after.cash_balance).toBeCloseTo(expectedCash, 6);
    expect(after.cash_balance).toBeLessThan(before.cash_balance);

    // Reflected in the positions table too.
    await expect(positionRow(page, "AAPL")).toHaveCount(1);
    await expect(positionRow(page, "AAPL")).toContainText("10");

    // Portfolio total in the header updates (still ~$10,000 modulo the tiny
    // cost-basis-vs-market-price gap between click and fill). "Portfolio
    // Value" text is ambiguous page-wide (header label + PnL panel
    // heading), so scope to the <header> landmark specifically.
    const headerText = await page.locator("header").innerText();
    expect(headerText).toMatch(/\$[\d,]+\.\d{2}/);
  });
});
