import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PriceStreamProvider } from "@/context/PriceStreamContext";
import { formatPrice, formatTime } from "@/lib/format";
import { installMockEventSource, MockEventSource } from "@/test/mockEventSource";
import { tooltipProbe } from "@/test/rechartsStubs";
import type { PriceUpdate } from "@/types/api";
import { MainChart } from "./MainChart";

/**
 * Real recharts is unassertable in jsdom -- `ResponsiveContainer` measures its
 * parent, jsdom reports 0x0, and the chart renders nothing at all (phase-3
 * decision D-01). The stubs surface what the component handed recharts as
 * `data-*` attributes instead. The mock is deliberately file-scoped: it must
 * never move into `src/test/setup.ts`, or `WatchlistRow.test.tsx` would
 * silently stop exercising real recharts.
 *
 * The async dynamic-import form is required -- Vitest hoists `vi.mock`
 * factories above imports, so the factory must close over nothing.
 */
vi.mock("recharts", async () => (await import("@/test/rechartsStubs")).rechartsStubs);

/**
 * MainChart reads prices and history from `usePriceStream()` rather than
 * props, so it is driven through a real `<PriceStreamProvider>` with the
 * `MockEventSource` stand-in and is NOT refactored to take prices as props
 * (D-04).
 *
 * The trend color is derived from first-vs-last price across the accumulated
 * history, NOT from the SSE `direction` field -- the two are asserted
 * separately below so a change that conflates them fails loudly. Note also
 * that MainChart's flat color (#209dd7, the terminal's blue) differs from
 * Sparkline's; the literal is asserted rather than a shared constant.
 */

function tick(price: number, t: number, overrides: Partial<PriceUpdate> = {}) {
  act(() => {
    MockEventSource.latest().emit({
      AAPL: {
        ticker: "AAPL",
        price,
        previous_price: price,
        timestamp: t,
        change: 0,
        change_percent: 0,
        direction: "flat",
        ...overrides,
      },
    });
  });
}

function renderChart(ticker: string | null) {
  return render(
    <PriceStreamProvider>
      <MainChart ticker={ticker} />
    </PriceStreamProvider>
  );
}

describe("MainChart", () => {
  beforeEach(() => {
    installMockEventSource();
    tooltipProbe.props = {};
  });
  afterEach(() => vi.unstubAllGlobals());

  it("prompts the user to pick a ticker when none is selected", () => {
    renderChart(null);

    expect(screen.getByText(/Select a ticker from the watchlist/)).toBeInTheDocument();
    expect(screen.queryByTestId("area-chart")).toBeNull();
  });

  it("shows the accumulating state and an empty price placeholder before any tick arrives", () => {
    renderChart("AAPL");

    expect(screen.getByText(/Accumulating live price history/)).toBeInTheDocument();
    expect(screen.getByText(formatPrice(null))).toBeInTheDocument();
    expect(screen.getByText("Since page load · 0 ticks")).toBeInTheDocument();
    expect(screen.queryByTestId("area-chart")).toBeNull();
  });

  it("still accumulates after a single tick -- a chart needs two points, not one", () => {
    renderChart("AAPL");
    tick(190, 1);

    expect(screen.getByText(/Accumulating live price history/)).toBeInTheDocument();
    expect(screen.getByText("Since page load · 1 ticks")).toBeInTheDocument();
    expect(screen.queryByTestId("area-chart")).toBeNull();
  });

  it("renders a rising series as a green area chart once two ticks have accumulated", () => {
    renderChart("AAPL");
    tick(190, 1);
    tick(195, 2);

    expect(screen.getByTestId("area-chart")).toHaveAttribute("data-len", "2");
    const area = screen.getByTestId("area");
    expect(area).toHaveAttribute("data-key", "price");
    expect(area).toHaveAttribute("data-stroke", "#3fb950");
    expect(screen.getByText("$195.00")).toBeInTheDocument();
    expect(screen.getByText("Since page load · 2 ticks")).toBeInTheDocument();
  });

  it("renders a falling series in red", () => {
    renderChart("AAPL");
    tick(195, 1);
    tick(190, 2);

    expect(screen.getByTestId("area")).toHaveAttribute("data-stroke", "#f85149");
  });

  it("treats first-equals-last as flat even when prices moved in between", () => {
    renderChart("AAPL");
    tick(190, 1);
    tick(200, 2);
    tick(190, 3);

    // Blue, not Sparkline's flat color -- and this also pins that the trend
    // comes from first-vs-last history, not from the SSE `direction` field
    // (every tick above is emitted as "flat").
    expect(screen.getByTestId("area-chart")).toHaveAttribute("data-len", "3");
    expect(screen.getByTestId("area")).toHaveAttribute("data-stroke", "#209dd7");
  });

  it("colors the percent badge from the SSE direction of the latest tick", () => {
    renderChart("AAPL");

    tick(195, 1, { direction: "up", change_percent: 2.6 });
    expect(screen.getByText("+2.60%").className).toContain("text-signal-up");

    tick(190, 2, { direction: "down", change_percent: -1.2 });
    expect(screen.getByText("−1.20%").className).toContain("text-signal-down");
  });

  it("renders formatted price and time in the tooltip when recharts marks it active", () => {
    // Written before render: the stub merges `tooltipProbe.props` into whatever
    // element MainChart passed as recharts' `content`, which is how the
    // un-exported ChartTooltip is driven without a production refactor (D-04).
    tooltipProbe.props = {
      active: true,
      payload: [{ value: 190.5, payload: { t: 1700000000000 } }],
    };

    renderChart("AAPL");
    tick(190, 1);
    tick(195, 2);

    const tooltip = screen.getByTestId("tooltip");
    expect(tooltip.textContent).toContain(formatPrice(190.5));
    // ChartTooltip divides by 1000 -- formatTime's Unix-seconds branch. Computed
    // rather than hardcoded so the assertion is timezone-independent.
    expect(tooltip.textContent).toContain(formatTime(1700000000000 / 1000));
  });

  it("renders nothing in the tooltip while it is inactive", () => {
    renderChart("AAPL");
    tick(190, 1);
    tick(195, 2);

    expect(screen.getByTestId("tooltip").textContent).toBe("");
  });
});
