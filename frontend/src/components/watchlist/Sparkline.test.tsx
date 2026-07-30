import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { HistoryPoint } from "@/context/PriceStreamContext";
import { Sparkline } from "./Sparkline";

/**
 * Recharts is stubbed file-scoped (phase-3 decision D-01): `ResponsiveContainer`
 * measures its parent and jsdom reports 0x0, so real recharts renders nothing
 * assertable. The stubs surface what the component handed recharts as `data-*`.
 *
 * The factory MUST be the async dynamic-import form -- Vitest hoists `vi.mock`
 * factories above imports, so it cannot close over an outer-scope binding.
 *
 * Deliberately NOT in `src/test/setup.ts`: `WatchlistRow.test.tsx` renders a
 * real `Sparkline` against real recharts, and that coverage has to survive.
 */
vi.mock("recharts", async () => (await import("@/test/rechartsStubs")).rechartsStubs);

function points(...prices: number[]): HistoryPoint[] {
  return prices.map((price, i) => ({ t: 1_700_000_000 + i, price }));
}

describe("Sparkline", () => {
  it("renders the placeholder and no chart with no data", () => {
    render(<Sparkline data={[]} />);
    expect(screen.getByText("…")).toBeInTheDocument();
    expect(screen.queryByTestId("line-chart")).toBeNull();
  });

  it("still renders the placeholder with a single point (threshold is < 2, not < 1)", () => {
    render(<Sparkline data={points(190)} />);
    expect(screen.getByText("…")).toBeInTheDocument();
    expect(screen.queryByTestId("line-chart")).toBeNull();
  });

  it("renders the chart once two points are available", () => {
    render(<Sparkline data={points(190, 191)} />);
    const chart = screen.getByTestId("line-chart");
    expect(chart).toBeInTheDocument();
    expect(chart.getAttribute("data-len")).toBe("2");
  });

  it("strokes a rising series green", () => {
    render(<Sparkline data={points(190, 195, 200)} />);
    const line = screen.getByTestId("line");
    expect(line.getAttribute("data-stroke")).toBe("#3fb950");
    expect(line.getAttribute("data-key")).toBe("price");
  });

  it("strokes a falling series red", () => {
    render(<Sparkline data={points(200, 195, 190)} />);
    expect(screen.getByTestId("line").getAttribute("data-stroke")).toBe("#f85149");
  });

  it("strokes a flat series (first equals last) muted gray", () => {
    // Trend is first-vs-last only, so the 120 mid-point is irrelevant.
    // Note this gray differs from MainChart's flat color (#209dd7) -- assert the literal.
    render(<Sparkline data={points(100, 120, 100)} />);
    expect(screen.getByTestId("line").getAttribute("data-stroke")).toBe("#5b6377");
  });

  it("passes the history points through to the chart unchanged", () => {
    const data = points(190, 191.5, 189.25);
    render(<Sparkline data={data} />);
    const passed = JSON.parse(screen.getByTestId("line-chart").getAttribute("data-json")!);
    expect(passed).toEqual(data);
  });
});
