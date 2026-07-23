import { execSync } from "node:child_process";
import { test, expect } from "@playwright/test";
import { gotoApp, readWatchlistPrice, waitForPriceChange } from "./helpers";

// PLAN.md section 12: "SSE resilience: disconnect and verify reconnection."
//
// Chromium's `BrowserContext.setOffline()` (CDP `Network.emulateNetworkConditions`
// with offline:true) was tried first and does NOT work for this: it blocks
// *new* connection attempts but does not interrupt an already-established
// long-lived streaming HTTP response (confirmed by hand -- the connection
// dot stayed "Live" for 20s+ of simulated offline while the existing SSE
// stream kept delivering already-in-flight server data over the loopback
// connection). That's a Chromium/CDP limitation on this kind of
// connection, not something fixable with a longer wait, so per the task's
// guidance ("simulate a network drop OR kill/restart the container's
// connection") this test actually restarts the app container instead --
// that genuinely severs the SSE TCP connection server-side, which is what
// drives EventSource's onerror -> the connection dot's "reconnecting"
// state, and its subsequent auto-retry (`retry: 1000` from
// app/market/stream.py) -> recovery to "Live" once the container is back
// up is the real, product-level resilience behavior PLAN.md asks for.
//
// Requires the Docker CLI to be available wherever this test runs (true
// for host-run Playwright against `docker run`; for the nested
// docker-compose.test.yml `playwright` service, the docker socket +
// CLI would need to be mounted in -- see that file's comments).
const APP_CONTAINER = process.env.E2E_APP_CONTAINER ?? "finally-e2e";

test.describe.serial("7. SSE resilience", () => {
  test("connection dot reflects reconnecting while the server is down, then recovers to Live and resumes streaming", async ({
    page,
  }) => {
    await gotoApp(page);
    const statusDot = page.getByRole("status", { name: /Market data connection/ });
    await expect(statusDot).toContainText("Live", { timeout: 15_000 });

    execSync(`docker restart ${APP_CONTAINER}`, { stdio: "ignore" });

    // While the container is down/restarting, the SSE connection is
    // actually severed -> EventSource's onerror fires and the dot leaves
    // "Live" (reconnecting while retrying, or "Offline" if the browser
    // briefly gives up before the next scheduled retry).
    await expect(statusDot).not.toContainText("Live", { timeout: 20_000 });
    await expect(statusDot).toContainText(/Reconnecting|Offline/, { timeout: 5_000 });

    // Once the container finishes restarting and starts accepting
    // connections again, EventSource's built-in retry (every 1s per the
    // server's `retry: 1000` directive) re-establishes the stream.
    await expect(statusDot).toContainText("Live", { timeout: 45_000 });

    // Prices resume streaming after recovery, not just the status dot.
    const ticker = "AAPL";
    const initial = await readWatchlistPrice(page, ticker);
    const updated = await waitForPriceChange(page, ticker, initial, 20_000);
    expect(updated).not.toBe(initial);
  });
});
