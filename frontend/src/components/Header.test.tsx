import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PriceStreamProvider } from "@/context/PriceStreamContext";
import { installMockEventSource, MockEventSource } from "@/test/mockEventSource";
import type { Portfolio, PriceUpdate } from "@/types/api";
import { Header } from "./Header";

/**
 * Header takes its portfolio as a prop but pulls the connection status out of
 * `usePriceStream()`, so it is rendered inside a real `<PriceStreamProvider>`
 * with the `MockEventSource` stand-in rather than being refactored to accept
 * the status as a prop (phase-3 decision D-04).
 *
 * Two things here are load-bearing beyond "does it render":
 * - the session delta is a money figure whose sign is drawn with U+2212 MINUS
 *   SIGN, not an ASCII hyphen. The assertions below pin the exact glyph so a
 *   formatting change cannot quietly turn a loss into something that reads as
 *   a gain.
 * - the connection dot is the only signal that live prices have stopped being
 *   live. All four reachable states are exercised.
 *
 * Header also embeds `TickerTape`, which renders its list twice for the
 * marquee loop -- anything the tape may also render is queried with
 * `getAllByText`.
 */

const STARTING_CASH_TEXT = "$10,000.00";

function makePortfolio(overrides: Partial<Portfolio> = {}): Portfolio {
  return {
    cash_balance: 10000,
    positions: [],
    total_value: 10000,
    ...overrides,
  };
}

function makeUpdate(ticker: string, price: number): PriceUpdate {
  return {
    ticker,
    price,
    previous_price: price - 1,
    timestamp: 1,
    change: 1,
    change_percent: 0.5,
    direction: "up",
  };
}

function renderHeader(portfolio: Portfolio | null) {
  return render(
    <PriceStreamProvider>
      <Header portfolio={portfolio} />
    </PriceStreamProvider>
  );
}

describe("Header", () => {
  beforeEach(() => installMockEventSource());
  afterEach(() => vi.unstubAllGlobals());

  it("falls back to the starting cash for both cash and portfolio value when there is no portfolio", () => {
    renderHeader(null);

    // Both cells fall back to STARTING_CASH, so a single getByText would throw.
    expect(screen.getAllByText(STARTING_CASH_TEXT).length).toBeGreaterThanOrEqual(2);

    const delta = screen.getByText("+$0.00", { selector: "span" });
    expect(delta.className).toContain("text-ink-dim");
  });

  it("renders the portfolio's own cash balance and total value when one is supplied", () => {
    renderHeader(makePortfolio({ cash_balance: 4500, total_value: 10500 }));

    expect(screen.getByText("$4,500.00")).toBeInTheDocument();
    expect(screen.getByText("$10,500.00")).toBeInTheDocument();
  });

  it("signs a gaining session delta with a plus and colors it green", () => {
    renderHeader(makePortfolio({ cash_balance: 0, total_value: 10500 }));

    const delta = screen.getByText("+$500.00", { selector: "span" });
    expect(delta.textContent).toBe("+$500.00");
    expect(delta.className).toContain("text-signal-up");
  });

  it("signs a losing session delta with a U+2212 minus sign and colors it red", () => {
    renderHeader(makePortfolio({ cash_balance: 0, total_value: 9200 }));

    const delta = screen.getByText("−$800.00", { selector: "span" });
    expect(delta.textContent).toBe("−$800.00");
    expect(delta.className).toContain("text-signal-down");
  });

  it("treats a break-even session as non-negative: plus sign, neutral color", () => {
    renderHeader(makePortfolio({ total_value: 10000 }));

    const delta = screen.getByText("+$0.00", { selector: "span" });
    expect(delta.className).toContain("text-ink-dim");
  });

  it("starts with the connection dot offline before the stream opens", () => {
    renderHeader(null);

    expect(screen.getByRole("status")).toHaveAccessibleName("Market data connection: Offline");
  });

  it("flips the connection dot to live once the stream opens", () => {
    renderHeader(null);
    const source = MockEventSource.latest();

    act(() => {
      source.emitOpen();
    });

    expect(screen.getByRole("status")).toHaveAccessibleName("Market data connection: Live");
  });

  it("shows reconnecting while the stream is mid-retry", () => {
    renderHeader(null);
    const source = MockEventSource.latest();

    act(() => {
      source.emitError(MockEventSource.CONNECTING);
    });

    expect(screen.getByRole("status")).toHaveAccessibleName(
      "Market data connection: Reconnecting"
    );
  });

  it("shows offline again once the stream has given up", () => {
    renderHeader(null);
    const source = MockEventSource.latest();

    act(() => {
      source.emitOpen();
    });

    act(() => {
      source.emitError(MockEventSource.CLOSED);
    });

    expect(screen.getByRole("status")).toHaveAccessibleName("Market data connection: Offline");
  });

  it("feeds the embedded ticker tape from the same live price stream", () => {
    renderHeader(null);
    const source = MockEventSource.latest();

    act(() => {
      source.emit({ AAPL: makeUpdate("AAPL", 190) });
    });

    // Two, not one: the tape duplicates its list for the marquee loop.
    expect(screen.getAllByText("AAPL")).toHaveLength(2);
  });
});
