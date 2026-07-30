import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatPrice, formatTime } from "@/lib/format";
import { tooltipProbe } from "@/test/rechartsStubs";
import type { PortfolioSnapshot } from "@/types/api";
import { PnlChart } from "./PnlChart";

/**
 * File-scoped recharts stubs (D-01) -- jsdom reports 0x0 for
 * `ResponsiveContainer`, so real recharts renders nothing assertable. The
 * factory must be the async dynamic-import form because Vitest hoists
 * `vi.mock` factories above imports.
 */
vi.mock("recharts", async () => (await import("@/test/rechartsStubs")).rechartsStubs);

const snapshots: PortfolioSnapshot[] = [
  { id: "s1", total_value: 10000, recorded_at: "2026-07-30T14:00:00Z" },
  { id: "s2", total_value: 10250.5, recorded_at: "2026-07-30T14:00:30Z" },
  { id: "s3", total_value: 9875.25, recorded_at: "2026-07-30T14:01:00Z" },
];

describe("PnlChart", () => {
  beforeEach(() => {
    // Module-level mutable handle: a probe written by one test would otherwise
    // leak into the next (same idea as MockEventSource.reset()).
    tooltipProbe.props = {};
  });

  it("shows the empty state with no snapshots", () => {
    render(<PnlChart snapshots={[]} />);
    expect(screen.getByText(/Portfolio value snapshots will chart here/)).toBeInTheDocument();
    expect(screen.queryByTestId("area-chart")).toBeNull();
  });

  it("still shows the empty state with a single snapshot (threshold is < 2)", () => {
    render(<PnlChart snapshots={[snapshots[0]!]} />);
    expect(screen.getByText(/Portfolio value snapshots will chart here/)).toBeInTheDocument();
    expect(screen.queryByTestId("area-chart")).toBeNull();
  });

  it("renders the chart and passes the snapshots through unchanged", () => {
    render(<PnlChart snapshots={snapshots} />);
    const chart = screen.getByTestId("area-chart");
    expect(chart.getAttribute("data-len")).toBe(String(snapshots.length));
    expect(JSON.parse(chart.getAttribute("data-json")!)).toEqual(snapshots);
  });

  it("draws the break-even reference line at the starting cash balance", () => {
    render(<PnlChart snapshots={snapshots} />);
    expect(screen.getByTestId("reference-line").getAttribute("data-y")).toBe("10000");
  });

  it("wires the area series to total_value with the accent-blue stroke and gradient fill", () => {
    render(<PnlChart snapshots={snapshots} />);
    const area = screen.getByTestId("area");
    expect(area.getAttribute("data-key")).toBe("total_value");
    expect(area.getAttribute("data-stroke")).toBe("#209dd7");
    expect(area.getAttribute("data-fill")).toBe("url(#pnl-gradient)");
  });

  it("renders both axes", () => {
    render(<PnlChart snapshots={snapshots} />);
    expect(screen.getByTestId("x-axis")).toBeInTheDocument();
    expect(screen.getByTestId("y-axis")).toBeInTheDocument();
  });

  it("renders the formatted value and time when the tooltip is active", () => {
    const point = snapshots[1]!;
    // Probe must be set BEFORE render -- the stub merges it into the element
    // PnlChart handed recharts as `content`, driving the un-exported PnlTooltip.
    tooltipProbe.props = { active: true, payload: [{ value: point.total_value, payload: point }] };

    render(<PnlChart snapshots={snapshots} />);

    const tooltip = screen.getByTestId("tooltip");
    // Formatters are imported rather than hardcoded so this stays timezone-independent.
    expect(tooltip.textContent).toContain(formatPrice(point.total_value));
    expect(tooltip.textContent).toContain(formatTime(point.recorded_at));
  });

  it("renders nothing inside the tooltip when it is inactive", () => {
    render(<PnlChart snapshots={snapshots} />);
    expect(screen.getByTestId("tooltip").textContent).toBe("");
  });
});
