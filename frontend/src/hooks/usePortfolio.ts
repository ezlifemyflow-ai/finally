"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { Portfolio, TradeSide } from "@/types/api";

interface UsePortfolioResult {
  portfolio: Portfolio | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  executeTrade: (ticker: string, quantity: number, side: TradeSide) => Promise<boolean>;
  tradeError: string | null;
  tradePending: boolean;
}

export function usePortfolio(pollIntervalMs = 15000): UsePortfolioResult {
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tradeError, setTradeError] = useState<string | null>(null);
  const [tradePending, setTradePending] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const data = await api.getPortfolio();
      setPortfolio(data);
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to reach the portfolio service.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    // Positions' current_price/pnl drift with live prices server-side too, so
    // a light poll keeps cash/positions in sync even without a trade or chat
    // action in between (snapshots also refresh every 30s server-side).
    const id = setInterval(refresh, pollIntervalMs);
    return () => clearInterval(id);
  }, [refresh, pollIntervalMs]);

  const executeTrade = useCallback(
    async (ticker: string, quantity: number, side: TradeSide) => {
      setTradePending(true);
      setTradeError(null);
      try {
        const result = await api.trade(ticker, quantity, side);
        setPortfolio(result.portfolio);
        return true;
      } catch (err) {
        setTradeError(err instanceof ApiError ? err.message : "Trade failed. Please try again.");
        return false;
      } finally {
        setTradePending(false);
      }
    },
    []
  );

  return { portfolio, loading, error, refresh, executeTrade, tradeError, tradePending };
}
