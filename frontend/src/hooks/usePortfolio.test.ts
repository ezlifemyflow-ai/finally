import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePortfolio } from "./usePortfolio";
import { api, ApiError } from "@/lib/api";
import type { Portfolio, Trade, TradeResponse } from "@/types/api";

// The hook branches on `err instanceof ApiError` to decide between surfacing the
// server's message verbatim and falling back to a generic string. A plain-object
// stub would make `instanceof` permanently false, so the mock declares a REAL
// class here. The factory is hoisted above the imports, so it must not close over
// anything in module scope.
vi.mock("@/lib/api", () => ({
  api: {
    getPortfolio: vi.fn(),
    trade: vi.fn(),
    getPortfolioHistory: vi.fn(),
    getWatchlist: vi.fn(),
    addWatchlistTicker: vi.fn(),
    removeWatchlistTicker: vi.fn(),
    chat: vi.fn(),
  },
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status = 400) {
      super(message);
      this.name = "ApiError";
      this.status = status;
    }
  },
}));

/** Large enough that the poll interval can never fire mid-assertion. */
const NO_POLL = 100000;

const basePortfolio: Portfolio = {
  cash_balance: 10000,
  positions: [],
  total_value: 10000,
};

const updatedPortfolio: Portfolio = {
  cash_balance: 9047.5,
  positions: [
    {
      ticker: "AAPL",
      quantity: 5,
      avg_cost: 190.5,
      current_price: 190.5,
      has_live_price: true,
      market_value: 952.5,
      unrealized_pnl: 0,
      pnl_percent: 0,
    },
  ],
  total_value: 10000,
};

const executedTrade: Trade = {
  id: "trade-1",
  ticker: "AAPL",
  side: "buy",
  quantity: 5,
  price: 190.5,
  executed_at: "2026-01-01T00:00:00Z",
};

const tradeResponse: TradeResponse = { trade: executedTrade, portfolio: updatedPortfolio };

describe("usePortfolio", () => {
  beforeEach(() => {
    vi.mocked(api.getPortfolio).mockReset();
    vi.mocked(api.trade).mockReset();
  });

  it("loads the portfolio on mount and clears loading", async () => {
    vi.mocked(api.getPortfolio).mockResolvedValue(basePortfolio);

    const { result } = renderHook(() => usePortfolio(NO_POLL));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.portfolio).toEqual(basePortfolio);
    expect(result.current.error).toBeNull();
    expect(api.getPortfolio).toHaveBeenCalledTimes(1);
  });

  it("re-polls on the pollIntervalMs seam", async () => {
    vi.mocked(api.getPortfolio).mockResolvedValue(basePortfolio);

    renderHook(() => usePortfolio(50));

    // Real timers with a short DI interval -- fake timers are deliberately
    // avoided here (they interact badly with waitFor/userEvent).
    await waitFor(() =>
      expect(vi.mocked(api.getPortfolio).mock.calls.length).toBeGreaterThan(1)
    );
  });

  it("surfaces the server message verbatim when the load fails with an ApiError", async () => {
    vi.mocked(api.getPortfolio).mockRejectedValue(new ApiError("service down", 503));

    const { result } = renderHook(() => usePortfolio(NO_POLL));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe("service down");
    expect(result.current.portfolio).toBeNull();
  });

  it("falls back to a generic message when the load fails with a non-ApiError", async () => {
    vi.mocked(api.getPortfolio).mockRejectedValue(new Error("boom"));

    const { result } = renderHook(() => usePortfolio(NO_POLL));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe("Unable to reach the portfolio service.");
  });

  it("executeTrade returns true and replaces the portfolio on success", async () => {
    vi.mocked(api.getPortfolio).mockResolvedValue(basePortfolio);
    vi.mocked(api.trade).mockResolvedValue(tradeResponse);

    const { result } = renderHook(() => usePortfolio(NO_POLL));
    await waitFor(() => expect(result.current.loading).toBe(false));

    let outcome: boolean | undefined;
    await act(async () => {
      outcome = await result.current.executeTrade("AAPL", 5, "buy");
    });

    expect(outcome).toBe(true);
    expect(api.trade).toHaveBeenCalledWith("AAPL", 5, "buy");
    expect(result.current.portfolio).toEqual(updatedPortfolio);
    expect(result.current.tradeError).toBeNull();
  });

  it("executeTrade returns false and surfaces the server message on an ApiError", async () => {
    vi.mocked(api.getPortfolio).mockResolvedValue(basePortfolio);
    vi.mocked(api.trade).mockRejectedValue(new ApiError("Insufficient cash", 400));

    const { result } = renderHook(() => usePortfolio(NO_POLL));
    await waitFor(() => expect(result.current.loading).toBe(false));

    let outcome: boolean | undefined;
    await act(async () => {
      outcome = await result.current.executeTrade("AAPL", 5, "buy");
    });

    expect(outcome).toBe(false);
    expect(result.current.tradeError).toBe("Insufficient cash");
    // A failed trade must not disturb the last-known portfolio.
    expect(result.current.portfolio).toEqual(basePortfolio);
  });

  it("executeTrade falls back to a generic message on a non-ApiError", async () => {
    vi.mocked(api.getPortfolio).mockResolvedValue(basePortfolio);
    vi.mocked(api.trade).mockRejectedValue(new Error("socket hang up"));

    const { result } = renderHook(() => usePortfolio(NO_POLL));
    await waitFor(() => expect(result.current.loading).toBe(false));

    let outcome: boolean | undefined;
    await act(async () => {
      outcome = await result.current.executeTrade("AAPL", 5, "buy");
    });

    expect(outcome).toBe(false);
    expect(result.current.tradeError).toBe("Trade failed. Please try again.");
  });

  it("flips tradePending true while the trade is in flight and back to false after it settles", async () => {
    vi.mocked(api.getPortfolio).mockResolvedValue(basePortfolio);

    let resolveTrade: (value: TradeResponse) => void = () => {};
    vi.mocked(api.trade).mockReturnValue(
      new Promise<TradeResponse>((resolve) => {
        resolveTrade = resolve;
      })
    );

    const { result } = renderHook(() => usePortfolio(NO_POLL));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.tradePending).toBe(false);

    let pending: Promise<boolean> | undefined;
    act(() => {
      pending = result.current.executeTrade("AAPL", 5, "buy");
    });

    await waitFor(() => expect(result.current.tradePending).toBe(true));

    await act(async () => {
      resolveTrade(tradeResponse);
      await pending;
    });

    await waitFor(() => expect(result.current.tradePending).toBe(false));
    expect(result.current.portfolio).toEqual(updatedPortfolio);
  });
});
