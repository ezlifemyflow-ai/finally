import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useWatchlist } from "./useWatchlist";
import { api, ApiError } from "@/lib/api";
import type { WatchlistItem } from "@/types/api";

// The hook picks between the server's message and a generic fallback via
// `err instanceof ApiError`, so the mock must expose a REAL class -- a plain
// object stub would make the server-message branch unreachable and the test
// would prove nothing. The factory is hoisted, so it closes over nothing.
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

function makeItem(ticker: string): WatchlistItem {
  return {
    ticker,
    added_at: "2026-01-01T00:00:00Z",
    price: 190.5,
    previous_price: 190.0,
    change: 0.5,
    change_percent: 0.26,
    direction: "up",
  };
}

/** Mounts the hook with AAPL + GOOGL already loaded, settled and ready to act on. */
async function renderLoaded() {
  vi.mocked(api.getWatchlist).mockResolvedValue({
    tickers: [makeItem("AAPL"), makeItem("GOOGL")],
  });
  const rendered = renderHook(() => useWatchlist());
  await waitFor(() => expect(rendered.result.current.loading).toBe(false));
  return rendered;
}

describe("useWatchlist", () => {
  beforeEach(() => {
    vi.mocked(api.getWatchlist).mockReset();
    vi.mocked(api.addWatchlistTicker).mockReset();
    vi.mocked(api.removeWatchlistTicker).mockReset();
  });

  it("maps loaded watchlist items down to ticker strings", async () => {
    const { result } = await renderLoaded();

    expect(result.current.tickers).toEqual(["AAPL", "GOOGL"]);
    expect(result.current.error).toBeNull();
  });

  it("surfaces the server message verbatim when the load fails with an ApiError", async () => {
    vi.mocked(api.getWatchlist).mockRejectedValue(new ApiError("watchlist unavailable", 503));

    const { result } = renderHook(() => useWatchlist());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe("watchlist unavailable");
    expect(result.current.tickers).toEqual([]);
  });

  it("falls back to a generic message when the load fails with a non-ApiError", async () => {
    vi.mocked(api.getWatchlist).mockRejectedValue(new Error("boom"));

    const { result } = renderHook(() => useWatchlist());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBe("Unable to load the watchlist.");
  });

  it("normalizes an added ticker to trimmed uppercase before calling the api", async () => {
    const { result } = await renderLoaded();
    vi.mocked(api.addWatchlistTicker).mockResolvedValue(makeItem("PYPL"));

    let outcome: boolean | undefined;
    await act(async () => {
      outcome = await result.current.addTicker(" pypl ");
    });

    expect(outcome).toBe(true);
    expect(api.addWatchlistTicker).toHaveBeenCalledWith("PYPL");
    expect(result.current.tickers).toEqual(["AAPL", "GOOGL", "PYPL"]);
  });

  it("does not append a duplicate when the added ticker is already present", async () => {
    const { result } = await renderLoaded();
    vi.mocked(api.addWatchlistTicker).mockResolvedValue(makeItem("AAPL"));

    await act(async () => {
      await result.current.addTicker("aapl");
    });

    expect(result.current.tickers).toEqual(["AAPL", "GOOGL"]);
    expect(result.current.tickers).toHaveLength(2);
  });

  it("returns false without touching the api for a whitespace-only ticker", async () => {
    const { result } = await renderLoaded();

    let outcome: boolean | undefined;
    await act(async () => {
      outcome = await result.current.addTicker("   ");
    });

    expect(outcome).toBe(false);
    expect(api.addWatchlistTicker).not.toHaveBeenCalled();
  });

  it("surfaces the server message when an add fails with an ApiError", async () => {
    const { result } = await renderLoaded();
    vi.mocked(api.addWatchlistTicker).mockRejectedValue(
      new ApiError("Watchlist is full (max 25 tickers).", 400)
    );

    let outcome: boolean | undefined;
    await act(async () => {
      outcome = await result.current.addTicker("PYPL");
    });

    expect(outcome).toBe(false);
    expect(result.current.actionError).toBe("Watchlist is full (max 25 tickers).");
    expect(result.current.tickers).toEqual(["AAPL", "GOOGL"]);
  });

  it("falls back to a generic message when an add fails with a non-ApiError", async () => {
    const { result } = await renderLoaded();
    vi.mocked(api.addWatchlistTicker).mockRejectedValue(new Error("socket hang up"));

    await act(async () => {
      await result.current.addTicker("PYPL");
    });

    expect(result.current.actionError).toBe("Couldn't add that ticker.");
  });

  it("removes a ticker from the list on success", async () => {
    const { result } = await renderLoaded();
    vi.mocked(api.removeWatchlistTicker).mockResolvedValue(undefined);

    let outcome: boolean | undefined;
    await act(async () => {
      outcome = await result.current.removeTicker("AAPL");
    });

    expect(outcome).toBe(true);
    expect(api.removeWatchlistTicker).toHaveBeenCalledWith("AAPL");
    expect(result.current.tickers).toEqual(["GOOGL"]);
  });

  it("surfaces the server message when a remove fails with an ApiError", async () => {
    const { result } = await renderLoaded();
    vi.mocked(api.removeWatchlistTicker).mockRejectedValue(new ApiError("Ticker not found", 404));

    let outcome: boolean | undefined;
    await act(async () => {
      outcome = await result.current.removeTicker("AAPL");
    });

    expect(outcome).toBe(false);
    expect(result.current.actionError).toBe("Ticker not found");
    expect(result.current.tickers).toEqual(["AAPL", "GOOGL"]);
  });

  it("falls back to a generic message when a remove fails with a non-ApiError", async () => {
    const { result } = await renderLoaded();
    vi.mocked(api.removeWatchlistTicker).mockRejectedValue(new Error("socket hang up"));

    await act(async () => {
      await result.current.removeTicker("AAPL");
    });

    expect(result.current.actionError).toBe("Couldn't remove that ticker.");
  });

  it("clears a stale actionError at the start of the next successful action", async () => {
    const { result } = await renderLoaded();
    vi.mocked(api.addWatchlistTicker).mockRejectedValueOnce(new Error("socket hang up"));

    await act(async () => {
      await result.current.addTicker("PYPL");
    });
    expect(result.current.actionError).toBe("Couldn't add that ticker.");

    vi.mocked(api.addWatchlistTicker).mockResolvedValue(makeItem("PYPL"));
    await act(async () => {
      await result.current.addTicker("PYPL");
    });

    expect(result.current.actionError).toBeNull();
    expect(result.current.tickers).toEqual(["AAPL", "GOOGL", "PYPL"]);
  });
});
