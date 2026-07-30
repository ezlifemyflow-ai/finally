import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, type Mock } from "vitest";
import type { TradeSide } from "@/types/api";
import { TradeBar } from "./TradeBar";

/**
 * `TradeBarProps` is deliberately not exported from the component -- adding an
 * export purely for test convenience would be a production API change (D-04),
 * so the four-field shape is mirrored locally instead.
 */
interface TradeBarTestProps {
  selectedTicker: string | null;
  onTrade: (ticker: string, quantity: number, side: TradeSide) => Promise<boolean>;
  tradePending: boolean;
  tradeError: string | null;
}

type TradeBarOverrides = Partial<Omit<TradeBarTestProps, "onTrade">> & { onTrade?: Mock };

function renderBar(overrides: TradeBarOverrides = {}) {
  const onTrade: Mock = overrides.onTrade ?? vi.fn().mockResolvedValue(true);
  const props: TradeBarTestProps = {
    selectedTicker: "AAPL",
    tradePending: false,
    tradeError: null,
    ...overrides,
    onTrade,
  };
  return { ...render(<TradeBar {...props} />), onTrade };
}

const buyButton = () => screen.getByRole("button", { name: "Buy" });
const sellButton = () => screen.getByRole("button", { name: "Sell" });
const quantityInput = () => screen.getByLabelText("Quantity");

describe("TradeBar", () => {
  it("disables both sides while the quantity field is empty, even with a ticker selected", () => {
    renderBar();

    expect(buyButton()).toBeDisabled();
    expect(sellButton()).toBeDisabled();
  });

  it("keeps both sides disabled for a zero quantity (a fill must move at least some shares)", async () => {
    renderBar();
    const user = userEvent.setup();

    await user.type(quantityInput(), "0");

    expect(buyButton()).toBeDisabled();
    expect(sellButton()).toBeDisabled();
  });

  it("keeps both sides disabled when no ticker is selected and none is typed", () => {
    renderBar({ selectedTicker: null });

    expect(buyButton()).toBeDisabled();
    expect(sellButton()).toBeDisabled();
  });

  it("keeps both sides disabled while a trade is already in flight", async () => {
    renderBar({ tradePending: true });
    const user = userEvent.setup();

    await user.type(quantityInput(), "5");

    expect(buyButton()).toBeDisabled();
    expect(sellButton()).toBeDisabled();
  });

  it("submits a buy for the selected ticker with the quantity as a number", async () => {
    const { onTrade } = renderBar();
    const user = userEvent.setup();

    await user.type(quantityInput(), "5");
    expect(buyButton()).toBeEnabled();
    await user.click(buyButton());

    await waitFor(() => expect(onTrade).toHaveBeenCalledTimes(1));
    expect(onTrade).toHaveBeenCalledWith("AAPL", 5, "buy");
  });

  it("lets a typed ticker override the selected one and uppercases it before submitting", async () => {
    const { onTrade } = renderBar({ selectedTicker: "AAPL" });
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Ticker"), "tsla");
    await user.type(quantityInput(), "2");
    await user.click(sellButton());

    await waitFor(() => expect(onTrade).toHaveBeenCalledTimes(1));
    expect(onTrade).toHaveBeenCalledWith("TSLA", 2, "sell");
  });

  it("clears the quantity and confirms the fill when the trade succeeds", async () => {
    renderBar({ onTrade: vi.fn().mockResolvedValue(true) });
    const user = userEvent.setup();

    await user.type(quantityInput(), "5");
    await user.click(buyButton());

    expect(await screen.findByText("Filled: buy 5 AAPL")).toBeInTheDocument();
    // An emptied `<input type="number">` reads back as null, not "".
    await waitFor(() => expect(quantityInput()).toHaveValue(null));
  });

  it("retains the quantity and shows no fill line when the trade is rejected", async () => {
    const { onTrade } = renderBar({ onTrade: vi.fn().mockResolvedValue(false) });
    const user = userEvent.setup();

    await user.type(quantityInput(), "5");
    await user.click(buyButton());

    await waitFor(() => expect(onTrade).toHaveBeenCalledTimes(1));
    expect(quantityInput()).toHaveValue(5);
    expect(screen.queryByText(/Filled:/)).not.toBeInTheDocument();
  });

  it("surfaces a trade error and suppresses the fill line even after a successful submit", async () => {
    const { onTrade } = renderBar({
      tradeError: "Insufficient cash",
      onTrade: vi.fn().mockResolvedValue(true),
    });
    const user = userEvent.setup();

    expect(screen.getByText("Insufficient cash")).toBeInTheDocument();

    await user.type(quantityInput(), "5");
    await user.click(buyButton());

    await waitFor(() => expect(onTrade).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Filled:/)).not.toBeInTheDocument();
    expect(screen.getByText("Insufficient cash")).toBeInTheDocument();
  });
});
