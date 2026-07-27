import { defineConfig, devices } from "@playwright/test";

/**
 * E2E config for FinAlly (PLAN.md section 12).
 *
 * Points at a real, already-running container -- either the
 * docker-compose.test.yml stack (BASE_URL=http://finally-under-test:8000
 * from inside the `playwright` service) or a container run directly on
 * the host (BASE_URL defaults to http://localhost:8000). This config
 * never builds or starts the app itself; that's the compose file's job
 * (or the harness script that ran `docker run` before invoking
 * `npx playwright test`).
 */
export default defineConfig({
  testDir: "./tests",
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:8000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    actionTimeout: 10_000,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1600, height: 1000 } },
    },
  ],
});
