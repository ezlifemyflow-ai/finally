import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Position } from "@/types/api";
import { PositionsTable } from "./PositionsTable";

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

describe("PositionsTable", () => {
  it("shows an empty state with no positions", () => {
    render(<PositionsTable positions={[]} />);
    expect(screen.getByText(/No open positions/)).toBeInTheDocument();
  });

  it("renders a profitable position in green with a + sign", () => {
    render(<PositionsTable positions={[winner]} />);
    const pnlCell = screen.getByText("+$400.00");
    expect(pnlCell.className).toContain("text-signal-up");
    expect(screen.getByText("+26.67%")).toBeInTheDocument();
  });

  it("renders a losing position in red with a − sign", () => {
    render(<PositionsTable positions={[loser]} />);
    const pnlCell = screen.getByText("−$250.00");
    expect(pnlCell.className).toContain("text-signal-down");
    expect(screen.getByText("−16.67%")).toBeInTheDocument();
  });

  it("renders quantity, avg cost, and current price for each row", () => {
    render(<PositionsTable positions={[winner]} />);
    expect(screen.getByText("10")).toBeInTheDocument();
    expect(screen.getByText("$150.00")).toBeInTheDocument();
    expect(screen.getByText("$190.00")).toBeInTheDocument();
  });
});
