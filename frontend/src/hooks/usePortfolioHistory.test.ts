import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePortfolioHistory } from "./usePortfolioHistory";
import { api } from "@/lib/api";
import type { PortfolioSnapshot } from "@/types/api";

// Same factory shape as the other two hook test files so the three stay
// consistent; this hook only touches getPortfolioHistory and never imports
// ApiError (its catch is deliberately empty).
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

const snapshots: PortfolioSnapshot[] = [
  { id: "s1", total_value: 10000, recorded_at: "2026-01-01T00:00:00Z" },
  { id: "s2", total_value: 10250.5, recorded_at: "2026-01-01T00:00:30Z" },
];

describe("usePortfolioHistory", () => {
  beforeEach(() => {
    vi.mocked(api.getPortfolioHistory).mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("requests exactly 200 snapshots on mount", async () => {
    vi.mocked(api.getPortfolioHistory).mockResolvedValue({ snapshots });

    const { result } = renderHook(() => usePortfolioHistory(0, NO_POLL));

    await waitFor(() => expect(result.current).toHaveLength(2));
    // Pins the literal limit the hook hardcodes against the backend's
    // DEFAULT_HISTORY_LIMIT bound added in phase 2.
    expect(api.getPortfolioHistory).toHaveBeenCalledWith(200);
  });

  it("re-fetches when refreshKey changes", async () => {
    vi.mocked(api.getPortfolioHistory).mockResolvedValue({ snapshots });

    const { rerender } = renderHook(({ key }) => usePortfolioHistory(key, NO_POLL), {
      initialProps: { key: 0 } as { key: number },
    });

    await waitFor(() => expect(api.getPortfolioHistory).toHaveBeenCalledTimes(1));

    rerender({ key: 1 });

    await waitFor(() => expect(api.getPortfolioHistory).toHaveBeenCalledTimes(2));
  });

  it("keeps the last-known series when a re-fetch fails", async () => {
    vi.mocked(api.getPortfolioHistory).mockResolvedValue({ snapshots });

    const { result, rerender } = renderHook(({ key }) => usePortfolioHistory(key, NO_POLL), {
      initialProps: { key: 0 } as { key: number },
    });

    await waitFor(() => expect(result.current).toHaveLength(2));

    vi.mocked(api.getPortfolioHistory).mockRejectedValue(new Error("boom"));
    rerender({ key: 1 });

    await waitFor(() => expect(api.getPortfolioHistory).toHaveBeenCalledTimes(2));
    // The catch is intentionally empty -- a transient failure leaves the
    // previous series on screen instead of blanking the chart.
    expect(result.current).toEqual(snapshots);
  });

  it("re-polls on the pollIntervalMs seam", async () => {
    vi.mocked(api.getPortfolioHistory).mockResolvedValue({ snapshots });

    renderHook(() => usePortfolioHistory(0, 50));

    // Real timers with a short DI interval -- no fake timers anywhere.
    await waitFor(() =>
      expect(vi.mocked(api.getPortfolioHistory).mock.calls.length).toBeGreaterThan(1)
    );
  });

  it("clears its own polling interval on unmount", async () => {
    vi.mocked(api.getPortfolioHistory).mockResolvedValue({ snapshots });
    const setSpy = vi.spyOn(globalThis, "setInterval");
    const clearSpy = vi.spyOn(globalThis, "clearInterval");

    const { result, unmount } = renderHook(() => usePortfolioHistory(0, NO_POLL));
    await waitFor(() => expect(result.current).toHaveLength(2));

    // Testing Library's own waitFor also schedules intervals, so identify the
    // hook's by its distinctive delay rather than asserting clearInterval was
    // called at all -- that weaker form would pass vacuously.
    const hookCallIndex = setSpy.mock.calls.findIndex((call) => call[1] === NO_POLL);
    expect(hookCallIndex).toBeGreaterThanOrEqual(0);
    const hookIntervalId = setSpy.mock.results[hookCallIndex]?.value;
    expect(clearSpy).not.toHaveBeenCalledWith(hookIntervalId);

    unmount();

    expect(clearSpy).toHaveBeenCalledWith(hookIntervalId);
  });
});
