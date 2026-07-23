import { test, expect } from "@playwright/test";
import { apiPortfolio, chatSection, gotoApp, positionRow } from "./helpers";

// PLAN.md section 12: "AI chat (mocked): send a message, receive a response,
// trade execution appears inline." Runs with LLM_MOCK=true (per
// backend/CLAUDE.md's "LLM_MOCK=true exact behavior"): an all-caps ticker
// token + the substring "buy" mocks a 5-share BUY, executed through the
// real trade path, not a canned string.
test.describe.serial("6. AI chat (mocked)", () => {
  test("a chat-triggered buy executes for real and shows inline in the conversation", async ({ page }) => {
    await gotoApp(page);
    const chat = chatSection(page);

    const before = await apiPortfolio(page);
    expect(before.positions.find((p) => p.ticker === "NVDA")).toBeUndefined();

    await chat.getByLabel("Chat message").fill("please buy 5 shares of NVDA for me");
    await chat.getByRole("button", { name: "Send" }).click();

    // Assistant reply is mock-prefixed and the trade line item shows
    // "executed" styling (a checkmark) plus the ticker/side/qty/fill price.
    await expect(chat.getByText("[mock]", { exact: false })).toBeVisible({ timeout: 10_000 });
    await expect(chat.getByText(/buy 5 NVDA/i)).toBeVisible({ timeout: 10_000 });

    const after = await apiPortfolio(page);
    const position = after.positions.find((p) => p.ticker === "NVDA");
    expect(position, "NVDA position should exist after the chat-driven buy").toBeDefined();
    expect(position!.quantity).toBeCloseTo(5, 6);
    expect(after.cash_balance).toBeCloseTo(before.cash_balance - 5 * position!.avg_cost, 6);

    // ... and reflected elsewhere in the UI (positions table), not just the
    // chat transcript -- the chat panel calls onTradesExecuted() to refresh
    // the rest of the workstation.
    await expect(positionRow(page, "NVDA")).toHaveCount(1, { timeout: 10_000 });
    await expect(positionRow(page, "NVDA")).toContainText("5");
  });

  test("a message with no recognizable action gets a canned analytical reply", async ({ page }) => {
    await gotoApp(page);
    const chat = chatSection(page);

    await chat.getByLabel("Chat message").fill("how is my portfolio doing today?");
    await chat.getByRole("button", { name: "Send" }).click();

    await expect(chat.getByText("[mock]", { exact: false }).last()).toBeVisible({ timeout: 10_000 });
  });
});
