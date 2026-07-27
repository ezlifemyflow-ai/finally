/**
 * Thin fetch wrapper for the backend's /api/* routes (see backend/CLAUDE.md
 * and src/types/api.ts for the contract). Same-origin in production (static
 * export served by FastAPI); proxied via next.config.js rewrites in dev.
 */
import type {
  ChatResponse,
  Portfolio,
  PortfolioHistoryResponse,
  TradeResponse,
  TradeSide,
  WatchlistItem,
  WatchlistResponse,
  ApiErrorBody,
} from "@/types/api";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      headers: { "Content-Type": "application/json" },
      ...init,
    });
  } catch {
    throw new ApiError("Network error -- couldn't reach the server.", 0);
  }

  if (!res.ok) {
    let detail = res.statusText || "Request failed";
    try {
      const body = (await res.json()) as ApiErrorBody;
      if (body?.detail) detail = body.detail;
    } catch {
      // Non-JSON error body -- fall back to statusText.
    }
    throw new ApiError(detail, res.status);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const api = {
  getPortfolio: () => request<Portfolio>("/api/portfolio"),

  trade: (ticker: string, quantity: number, side: TradeSide) =>
    request<TradeResponse>("/api/portfolio/trade", {
      method: "POST",
      body: JSON.stringify({ ticker, quantity, side }),
    }),

  getPortfolioHistory: (limit?: number) =>
    request<PortfolioHistoryResponse>(
      `/api/portfolio/history${limit ? `?limit=${limit}` : ""}`
    ),

  getWatchlist: () => request<WatchlistResponse>("/api/watchlist"),

  addWatchlistTicker: (ticker: string) =>
    request<WatchlistItem>("/api/watchlist", {
      method: "POST",
      body: JSON.stringify({ ticker }),
    }),

  removeWatchlistTicker: (ticker: string) =>
    request<void>(`/api/watchlist/${encodeURIComponent(ticker)}`, {
      method: "DELETE",
    }),

  chat: (message: string) =>
    request<ChatResponse>("/api/chat", {
      method: "POST",
      body: JSON.stringify({ message }),
    }),
};
