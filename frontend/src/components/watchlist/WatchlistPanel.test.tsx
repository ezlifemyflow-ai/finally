import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PriceStreamProvider } from "@/context/PriceStreamContext";
import { installMockEventSource } from "@/test/mockEventSource";
import type { useWatchlist } from "@/hooks/useWatchlist";
import { WatchlistPanel } from "./WatchlistPanel";

function makeWatchlist(overrides: Partial<ReturnType<typeof useWatchlist>> = {}): ReturnType<typeof useWatchlist> {
  return {
    tickers: ["AAPL", "GOOGL"],
    loading: false,
    error: null,
    addTicker: vi.fn().mockResolvedValue(true),
    removeTicker: vi.fn().mockResolvedValue(true),
    refresh: vi.fn().mockResolvedValue(undefined),
    actionError: null,
    ...overrides,
  };
}

function renderPanel(watchlist: ReturnType<typeof useWatchlist>) {
  return render(
    <PriceStreamProvider>
      <WatchlistPanel selected={null} onSelect={vi.fn()} watchlist={watchlist} />
    </PriceStreamProvider>
  );
}

describe("WatchlistPanel", () => {
  beforeEach(() => installMockEventSource());
  afterEach(() => vi.unstubAllGlobals());

  it("renders every watched ticker", () => {
    renderPanel(makeWatchlist());
    expect(screen.getByText("AAPL")).toBeInTheDocument();
    expect(screen.getByText("GOOGL")).toBeInTheDocument();
    expect(screen.getByText("2 tickers")).toBeInTheDocument();
  });

  it("submits a new ticker via the add form", async () => {
    const watchlist = makeWatchlist();
    renderPanel(watchlist);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Add ticker to watchlist"), "pypl");
    await user.click(screen.getByRole("button", { name: "Add" }));

    expect(watchlist.addTicker).toHaveBeenCalledWith("pypl");
  });

  it("calls removeTicker when a row's remove button is clicked", async () => {
    const watchlist = makeWatchlist();
    renderPanel(watchlist);
    const user = userEvent.setup();

    await user.click(screen.getByLabelText("Remove AAPL from watchlist"));

    expect(watchlist.removeTicker).toHaveBeenCalledWith("AAPL");
  });

  it("surfaces an action error from the watchlist hook", () => {
    renderPanel(makeWatchlist({ actionError: "Ticker not found" }));
    expect(screen.getByText("Ticker not found")).toBeInTheDocument();
  });
});
