import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PriceStreamProvider } from "@/context/PriceStreamContext";
import { installMockEventSource, MockEventSource } from "@/test/mockEventSource";
import { WatchlistRow } from "./WatchlistRow";

function renderRow() {
  return render(
    <PriceStreamProvider>
      <table>
        <tbody>
          <WatchlistRow ticker="AAPL" selected={false} onSelect={vi.fn()} onRemove={vi.fn()} />
        </tbody>
      </table>
    </PriceStreamProvider>
  );
}

describe("WatchlistRow price flash", () => {
  beforeEach(() => installMockEventSource());
  afterEach(() => vi.unstubAllGlobals());

  it("applies the up-flash animation class when a ticker's price rises", async () => {
    renderRow();
    const source = MockEventSource.latest();

    act(() => {
      source.emit({
        AAPL: {
          ticker: "AAPL",
          price: 190,
          previous_price: 189,
          timestamp: 1,
          change: 1,
          change_percent: 0.5,
          direction: "flat",
        },
      });
    });

    act(() => {
      source.emit({
        AAPL: {
          ticker: "AAPL",
          price: 195,
          previous_price: 190,
          timestamp: 2,
          change: 5,
          change_percent: 2.6,
          direction: "up",
        },
      });
    });

    const priceCell = await screen.findByText("$195.00");
    expect(priceCell.className).toContain("animate-flash-up");
  });

  it("applies the down-flash animation class when a ticker's price falls", async () => {
    renderRow();
    const source = MockEventSource.latest();

    act(() => {
      source.emit({
        AAPL: {
          ticker: "AAPL",
          price: 190,
          previous_price: 191,
          timestamp: 1,
          change: -1,
          change_percent: -0.5,
          direction: "flat",
        },
      });
    });

    act(() => {
      source.emit({
        AAPL: {
          ticker: "AAPL",
          price: 180,
          previous_price: 190,
          timestamp: 2,
          change: -10,
          change_percent: -5.2,
          direction: "down",
        },
      });
    });

    const priceCell = await screen.findByText("$180.00");
    expect(priceCell.className).toContain("animate-flash-down");
  });
});
