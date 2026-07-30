import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatPercent, formatSignedCurrency } from "@/lib/format";
import { tooltipProbe } from "@/test/rechartsStubs";
import type { Position } from "@/types/api";
import { HeatmapTooltip, PortfolioHeatmap, TreemapCell } from "./PortfolioHeatmap";

/**
 * File-scoped recharts stubs (D-01). `TreemapCell` and `HeatmapTooltip` are
 * exported by plan 03-01 (D-02) precisely so this suite can exercise the
 * color/threshold logic directly instead of leaving it to recharts.
 */
vi.mock("recharts", async () => (await import("@/test/rechartsStubs")).rechartsStubs);

// Same numbers as PositionsTable.test.tsx so fixtures stay comparable across suites.
const winner: Position = {
  ticker: "AAPL",
  quantity: 10,
  avg_cost: 150,
  current_price: 190,
  has_live_price: true,
  market_value: 1900,
  unrealized_pnl: 400,
  pnl_percent: 26.67,
};

const loser: Position = {
  ticker: "TSLA",
  quantity: 5,
  avg_cost: 300,
  current_price: 250,
  has_live_price: true,
  market_value: 1250,
  unrealized_pnl: -250,
  pnl_percent: -16.67,
};

/**
 * The `<svg>` root is required, not cosmetic: without it React resolves
 * `<rect>`/`<text>` in the HTML namespace and jsdom spams console.error
 * ("the tag <rect> is unrecognized in this browser").
 */
function renderCell(props: {
  width?: number;
  height?: number;
  name?: string;
  pnlPercent?: number;
}): HTMLElement {
  const { container } = render(
    <svg>
      <TreemapCell x={0} y={0} {...props} />
    </svg>,
  );
  return container;
}

describe("PortfolioHeatmap", () => {
  beforeEach(() => {
    tooltipProbe.props = {};
  });

  it("shows an empty state with no positions", () => {
    render(<PortfolioHeatmap positions={[]} />);
    // The source writes the ampersand as `&amp;`, so an exact full-string
    // match on the rendered text is fragile -- anchor on a stable fragment.
    expect(screen.getByText(/size-by-weight/)).toBeInTheDocument();
    expect(screen.queryByTestId("treemap")).toBeNull();
  });

  it("maps a single position to one treemap cell", () => {
    render(<PortfolioHeatmap positions={[winner]} />);
    const data = JSON.parse(screen.getByTestId("treemap").getAttribute("data-json")!);
    expect(data).toEqual([{ name: "AAPL", size: 1900, pnlPercent: 26.67, pnlAbsolute: 400 }]);
  });

  it("maps multiple positions in input order and preserves a negative P&L", () => {
    render(<PortfolioHeatmap positions={[winner, loser]} />);
    const data = JSON.parse(screen.getByTestId("treemap").getAttribute("data-json")!);
    expect(data).toEqual([
      { name: "AAPL", size: 1900, pnlPercent: 26.67, pnlAbsolute: 400 },
      { name: "TSLA", size: 1250, pnlPercent: -16.67, pnlAbsolute: -250 },
    ]);
  });

  it("clamps a zero market value to 0.01 so recharts never gets a zero-area cell", () => {
    const worthless: Position = { ...winner, market_value: 0, unrealized_pnl: 0, pnl_percent: 0 };
    render(<PortfolioHeatmap positions={[worthless]} />);
    const data = JSON.parse(screen.getByTestId("treemap").getAttribute("data-json")!);
    expect(data).toEqual([{ name: "AAPL", size: 0.01, pnlPercent: 0, pnlAbsolute: 0 }]);
  });

  it("renders the P&L legend", () => {
    render(<PortfolioHeatmap positions={[winner]} />);
    expect(screen.getByText("Loss")).toBeInTheDocument();
    expect(screen.getByText("Flat")).toBeInTheDocument();
    expect(screen.getByText("Profit")).toBeInTheDocument();
    expect(screen.getByText("Sized by weight")).toBeInTheDocument();
  });
});

describe("TreemapCell", () => {
  it("fills neutral gray at exactly zero P&L", () => {
    const container = renderCell({ width: 100, height: 60, name: "AAPL", pnlPercent: 0 });
    expect(container.querySelector("rect")!.getAttribute("fill")).toBe("#232937");
  });

  it("fills saturated green at the +8% saturation cap", () => {
    const container = renderCell({ width: 100, height: 60, name: "AAPL", pnlPercent: 8 });
    expect(container.querySelector("rect")!.getAttribute("fill")).toBe("#3fb950");
  });

  it("clamps green past the saturation cap", () => {
    const container = renderCell({ width: 100, height: 60, name: "AAPL", pnlPercent: 20 });
    expect(container.querySelector("rect")!.getAttribute("fill")).toBe("#3fb950");
  });

  it("fills saturated red at the -8% saturation cap", () => {
    const container = renderCell({ width: 100, height: 60, name: "TSLA", pnlPercent: -8 });
    expect(container.querySelector("rect")!.getAttribute("fill")).toBe("#f85149");
  });

  it("clamps red past the saturation cap", () => {
    const container = renderCell({ width: 100, height: 60, name: "TSLA", pnlPercent: -20 });
    expect(container.querySelector("rect")!.getAttribute("fill")).toBe("#f85149");
  });

  it("falls back to neutral gray for a non-finite P&L", () => {
    const container = renderCell({ width: 100, height: 60, name: "AAPL", pnlPercent: NaN });
    expect(container.querySelector("rect")!.getAttribute("fill")).toBe("#232937");
  });

  it("shows the ticker label just past the label threshold (45x29)", () => {
    const container = renderCell({ width: 45, height: 29, name: "AAPL", pnlPercent: 26.67 });
    expect(container.querySelector("text")).not.toBeNull();
    expect(container.textContent).toContain("AAPL");
  });

  it("hides the ticker label one pixel below the width threshold (44x29)", () => {
    const container = renderCell({ width: 44, height: 29, name: "AAPL", pnlPercent: 26.67 });
    expect(container.textContent).not.toContain("AAPL");
  });

  it("hides the ticker label one pixel below the height threshold (45x28)", () => {
    const container = renderCell({ width: 45, height: 28, name: "AAPL", pnlPercent: 26.67 });
    expect(container.textContent).not.toContain("AAPL");
  });

  it("shows the P&L text just past the P&L threshold (61x41)", () => {
    const container = renderCell({ width: 61, height: 41, name: "AAPL", pnlPercent: 26.67 });
    expect(container.textContent).toContain(formatPercent(26.67));
  });

  it("hides the P&L text one pixel below the width threshold (60x41)", () => {
    const container = renderCell({ width: 60, height: 41, name: "AAPL", pnlPercent: 26.67 });
    expect(container.textContent).not.toContain(formatPercent(26.67));
  });

  it("hides the P&L text one pixel below the height threshold (61x40)", () => {
    const container = renderCell({ width: 61, height: 40, name: "AAPL", pnlPercent: 26.67 });
    expect(container.textContent).not.toContain(formatPercent(26.67));
  });

  it("colors a positive P&L label green", () => {
    const container = renderCell({ width: 100, height: 60, name: "AAPL", pnlPercent: 26.67 });
    const pnlText = [...container.querySelectorAll("text")].find(
      (t) => t.textContent === formatPercent(26.67),
    );
    expect(pnlText!.getAttribute("fill")).toBe("#3fb950");
  });

  it("colors a negative P&L label red", () => {
    const container = renderCell({ width: 100, height: 60, name: "TSLA", pnlPercent: -16.67 });
    const pnlText = [...container.querySelectorAll("text")].find(
      (t) => t.textContent === formatPercent(-16.67),
    );
    expect(pnlText!.getAttribute("fill")).toBe("#f85149");
  });

  it("colors an exactly-zero P&L label muted gray", () => {
    const container = renderCell({ width: 100, height: 60, name: "AAPL", pnlPercent: 0 });
    const pnlText = [...container.querySelectorAll("text")].find(
      (t) => t.textContent === formatPercent(0),
    );
    expect(pnlText!.getAttribute("fill")).toBe("#8b93a7");
  });

  it("always strokes the rect with the surface color so adjacent cells stay separated", () => {
    const container = renderCell({ width: 10, height: 10, name: "AAPL", pnlPercent: 5 });
    expect(container.querySelector("rect")!.getAttribute("stroke")).toBe("#0d1117");
  });
});

describe("HeatmapTooltip", () => {
  const datum = { name: "AAPL", size: 1900, pnlPercent: 26.67, pnlAbsolute: 400 };

  /**
   * The signed-P&L row is the tooltip's last div (name, weight, P&L). Its text
   * is "+$400.00 (+26.67%)", so a `getByText` string match would need the whole
   * composed string -- positional lookup is both shorter and less brittle.
   */
  function pnlRow(container: HTMLElement): Element {
    const rows = container.querySelectorAll("div");
    return rows[rows.length - 1]!;
  }

  it("renders nothing when active is omitted", () => {
    const { container } = render(<HeatmapTooltip payload={[{ payload: datum }]} />);
    expect(container.firstChild).toBeNull();
  });

  it("renders nothing when explicitly inactive", () => {
    const { container } = render(<HeatmapTooltip active={false} payload={[{ payload: datum }]} />);
    expect(container.firstChild).toBeNull();
  });

  it("renders nothing when active with an empty payload", () => {
    const { container } = render(<HeatmapTooltip active payload={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("renders the cell name, weight and P&L when active", () => {
    const { container } = render(<HeatmapTooltip active payload={[{ payload: datum }]} />);
    expect(container.textContent).toContain("AAPL");
    expect(container.textContent).toContain(`Weight: ${formatSignedCurrency(1900)}`);
    expect(container.textContent).toContain(formatSignedCurrency(400));
    expect(container.textContent).toContain(formatPercent(26.67));
  });

  it("colors a positive absolute P&L as an uptick", () => {
    const { container } = render(<HeatmapTooltip active payload={[{ payload: datum }]} />);
    expect(pnlRow(container).className).toContain("text-signal-up");
  });

  it("colors a negative absolute P&L as a downtick", () => {
    const down = { name: "TSLA", size: 1250, pnlPercent: -16.67, pnlAbsolute: -250 };
    const { container } = render(<HeatmapTooltip active payload={[{ payload: down }]} />);
    expect(pnlRow(container).className).toContain("text-signal-down");
  });

  it("treats an absolute P&L of exactly zero as an uptick (the source tests >= 0)", () => {
    const flat = { name: "MSFT", size: 500, pnlPercent: 0, pnlAbsolute: 0 };
    const { container } = render(<HeatmapTooltip active payload={[{ payload: flat }]} />);
    expect(pnlRow(container).className).toContain("text-signal-up");
    expect(pnlRow(container).className).not.toContain("text-signal-down");
  });
});
