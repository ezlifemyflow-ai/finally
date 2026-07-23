"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";

interface UseWatchlistResult {
  tickers: string[];
  loading: boolean;
  error: string | null;
  addTicker: (ticker: string) => Promise<boolean>;
  removeTicker: (ticker: string) => Promise<boolean>;
  refresh: () => Promise<void>;
  actionError: string | null;
}

export function useWatchlist(): UseWatchlistResult {
  const [tickers, setTickers] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const data = await api.getWatchlist();
      setTickers(data.tickers.map((t) => t.ticker));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to load the watchlist.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const addTicker = useCallback(async (ticker: string) => {
    const normalized = ticker.trim().toUpperCase();
    if (!normalized) return false;
    setActionError(null);
    try {
      const item = await api.addWatchlistTicker(normalized);
      setTickers((prev) => (prev.includes(item.ticker) ? prev : [...prev, item.ticker]));
      return true;
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Couldn't add that ticker.");
      return false;
    }
  }, []);

  const removeTicker = useCallback(async (ticker: string) => {
    setActionError(null);
    try {
      await api.removeWatchlistTicker(ticker);
      setTickers((prev) => prev.filter((t) => t !== ticker));
      return true;
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : "Couldn't remove that ticker.");
      return false;
    }
  }, []);

  return { tickers, loading, error, addTicker, removeTicker, refresh, actionError };
}
