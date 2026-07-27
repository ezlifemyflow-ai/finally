import { test, expect } from "@playwright/test";
import { gotoApp, readWatchlistPrice, watchlistRow, watchlistSection } from "./helpers";

// PLAN.md section 12: "Add and remove a ticker from the watchlist."
// Uses a ticker outside the default 10 so it doesn't interfere with other
// specs that assume the default set is present (PYPL is not seeded).
const NEW_TICKER = "PYPL";

test.describe.serial("2. Watchlist add/remove", () => {
  test("adding a new ticker makes it appear and start streaming", async ({ page }) => {
    await gotoApp(page);

    await expect(watchlistRow(page, NEW_TICKER)).toHaveCount(0);

    await watchlistSection(page).getByPlaceholder("Add ticker (e.g. PYPL)").fill(NEW_TICKER);
    await watchlistSection(page).getByRole("button", { name: "Add" }).click();

    await expect(watchlistRow(page, NEW_TICKER)).toHaveCount(1, { timeout: 10_000 });

    // Confirm it actually starts streaming a live price (not stuck at "—").
    await expect
      .poll(async () => readWatchlistPrice(page, NEW_TICKER), { timeout: 15_000 })
      .not.toBeNull();
  });

  test("removing a ticker makes it disappear", async ({ page }) => {
    await gotoApp(page);
    await expect(watchlistRow(page, NEW_TICKER)).toHaveCount(1);

    await watchlistRow(page, NEW_TICKER).getByRole("button", { name: `Remove ${NEW_TICKER} from watchlist` }).click();

    await expect(watchlistRow(page, NEW_TICKER)).toHaveCount(0, { timeout: 10_000 });
  });
});
