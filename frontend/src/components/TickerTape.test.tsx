import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PriceStreamProvider } from "@/context/PriceStreamContext";
import { installMockEventSource, MockEventSource } from "@/test/mockEventSource";
import type { PriceUpdate } from "@/types/api";
import { TickerTape } from "./TickerTape";

/**
 * TickerTape reads prices straight from `usePriceStream()` rather than props,
 * so it is driven here through a real `<PriceStreamProvider>` plus the
 * `MockEventSource` stand-in -- the same shape `WatchlistRow.test.tsx` uses.
 * Phase-3 decision D-04 forbids refactoring the component to accept prices as
 * props purely to make it easier to test.
 *
 * The single most important assertion in this file is the x2 duplication
 * contract: `TickerTape` renders the whole list twice on purpose so the CSS
 * `-50%` marquee loop is seamless. That means `getByText` throws on anything
 * this component renders, and a future change that renders the list once would
 * silently break the animation. Both halves of that contract are pinned below.
 */

function makeUpdate(
  ticker: string,
  price: number,
  changePercent: number,
  direction: PriceUpdate["direction"]
): PriceUpdate {
  return {
    ticker,
    price,
    previous_price: price - 1,
    timestamp: 1,
    change: price * (changePercent / 100),
    change_percent: changePercent,
    direction,
  };
}

function renderTape() {
  return render(
    <PriceStreamProvider>
      <TickerTape />
    </PriceStreamProvider>
  );
}

/** The item spans of the "a" pass only -- the "b" pass is the duplicate. */
function firstPassTickers(count: number): (string | null | undefined)[] {
  const track = document.querySelector(".marquee-track");
  expect(track).not.toBeNull();
  return Array.from(track!.children)
    .slice(0, count)
    .map((item) => item.querySelector("span")?.textContent);
}

describe("TickerTape", () => {
  beforeEach(() => installMockEventSource());
  afterEach(() => vi.unstubAllGlobals());

  it("shows a waiting state and no marquee track before the first price frame arrives", () => {
    renderTape();

    // `getAllByText` even here: the file-wide rule is that nothing TickerTape
    // renders is queried with `getByText`, and the length pins that the empty
    // branch is the one that rendered (it is not duplicated like the marquee).
    expect(screen.getAllByText(/Waiting for market data/)).toHaveLength(1);
    expect(document.querySelector(".marquee-track")).toBeNull();
  });

  it("renders every ticker exactly twice so the -50% marquee loop is seamless", () => {
    renderTape();
    const source = MockEventSource.latest();

    act(() => {
      source.emit({ AAPL: makeUpdate("AAPL", 190, 2.6, "up") });
    });

    expect(screen.getAllByText("AAPL")).toHaveLength(2);
    // The duplication is the contract, not an accident: rendering the list once
    // would break the loop, so the ambiguity must stay observable here.
    expect(() => screen.getByText("AAPL")).toThrow(/multiple elements/i);
  });

  it("sorts tickers alphabetically regardless of the order they arrive in", () => {
    renderTape();
    const source = MockEventSource.latest();

    act(() => {
      source.emit({
        TSLA: makeUpdate("TSLA", 250, -1.2, "down"),
        AAPL: makeUpdate("AAPL", 190, 2.6, "up"),
        GOOGL: makeUpdate("GOOGL", 175, 0, "flat"),
      });
    });

    expect(firstPassTickers(3)).toEqual(["AAPL", "GOOGL", "TSLA"]);
    expect(document.querySelector(".marquee-track")!.children).toHaveLength(6);
  });

  it("formats prices as USD currency in both marquee passes", () => {
    renderTape();
    const source = MockEventSource.latest();

    act(() => {
      source.emit({ AAPL: makeUpdate("AAPL", 190, 2.6, "up") });
    });

    expect(screen.getAllByText("$190.00")).toHaveLength(2);
  });

  it("renders an upward tick with the up arrow and the up signal color", () => {
    renderTape();
    const source = MockEventSource.latest();

    act(() => {
      source.emit({ AAPL: makeUpdate("AAPL", 190, 2.6, "up") });
    });

    const cells = screen.getAllByText("▲ +2.60%");
    expect(cells).toHaveLength(2);
    for (const cell of cells) {
      expect(cell.className).toContain("text-signal-up");
    }
  });

  it("renders a downward tick with the down arrow and a U+2212 minus sign", () => {
    renderTape();
    const source = MockEventSource.latest();

    act(() => {
      source.emit({ TSLA: makeUpdate("TSLA", 250, -1.2, "down") });
    });

    const cells = screen.getAllByText("▼ −1.20%");
    expect(cells).toHaveLength(2);
    for (const cell of cells) {
      expect(cell.className).toContain("text-signal-down");
    }
  });

  it("renders a flat tick with the neutral marker and dimmed color", () => {
    renderTape();
    const source = MockEventSource.latest();

    act(() => {
      source.emit({ GOOGL: makeUpdate("GOOGL", 175, 0, "flat") });
    });

    const cells = screen.getAllByText("· 0.00%");
    expect(cells).toHaveLength(2);
    for (const cell of cells) {
      expect(cell.className).toContain("text-ink-dim");
    }
  });
});
