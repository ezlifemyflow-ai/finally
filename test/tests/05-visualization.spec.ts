import { test, expect } from "@playwright/test";
import { apiPortfolio, gotoApp, heatmapSection, pnlSection } from "./helpers";

// PLAN.md section 12: "Portfolio visualization: heatmap renders with correct
// colors, P&L chart has data points." Relies on the AAPL position left open
// by 03-buy/04-sell (partial sell) and the >= 2 portfolio_snapshots recorded
// by the trades executed in 03/04 (a snapshot is written after every trade).
const UP_FILLS = new Set(["#132b1c", "#1a4028", "#236b3a", "#2f8f48", "#3fb950"]);
const DOWN_FILLS = new Set(["#2c1615", "#40201f", "#6b2624", "#8f2f2b", "#f85149"]);
const FLAT_FILL = "#2a3040";

test.describe.serial("5. Portfolio visualization", () => {
  test("heatmap renders a cell per open position, colored plausibly by P&L sign", async ({ page }) => {
    await gotoApp(page);

    const portfolio = await apiPortfolio(page);
    expect(portfolio.positions.length).toBeGreaterThan(0);

    const heatmap = heatmapSection(page);
    const rects = heatmap.locator("svg rect[fill]");
    await expect(rects.first()).toBeVisible({ timeout: 10_000 });
    expect(await rects.count()).toBeGreaterThanOrEqual(portfolio.positions.length);

    for (const position of portfolio.positions) {
      // Recharts' custom <TreemapCell> content renders `<g><rect/><text>
      // {name}</text><text>{pct}</text></g>` per cell -- find the <rect>
      // that's a direct sibling-via-parent of this ticker's exact-text
      // label (Playwright's `:has()` + `:text-is()` CSS extensions handle
      // this reliably; a chained `xpath=preceding-sibling::rect` locator
      // does NOT work here -- it silently resolves to zero elements when
      // chained off a `<locator>.locator(xpath=...)` call against SVG
      // content, timing out instead of erroring).
      const fill = await heatmap
        .locator(`svg g:has(> text:text-is("${position.ticker}")) > rect`)
        .first()
        .getAttribute("fill");
      expect(fill, `no <rect> found for ${position.ticker}`).not.toBeNull();
      if (position.pnl_percent > 0.5) {
        expect(UP_FILLS.has(fill!), `${position.ticker}: +${position.pnl_percent}% should be an "up" fill, got ${fill}`).toBe(true);
      } else if (position.pnl_percent < -0.5) {
        expect(DOWN_FILLS.has(fill!), `${position.ticker}: ${position.pnl_percent}% should be a "down" fill, got ${fill}`).toBe(true);
      } else {
        expect(fill).toBe(FLAT_FILL);
      }
    }
  });

  test("P&L chart has at least one data point after trades", async ({ page }) => {
    await gotoApp(page);
    const pnl = pnlSection(page);
    // PnlChart renders its "will chart here" placeholder for < 2 snapshots;
    // 03-buy.spec.ts and 04-sell.spec.ts's trades have recorded several by
    // now, so the placeholder must be gone and a real chart (SVG) present.
    await expect(pnl.getByText("will chart here", { exact: false })).toHaveCount(0);
    await expect(pnl.locator("svg")).toBeVisible();

    const history = await page.request.get("/api/portfolio/history");
    expect(history.ok()).toBe(true);
    const body = await history.json();
    expect(body.snapshots.length).toBeGreaterThanOrEqual(2);
  });
});
