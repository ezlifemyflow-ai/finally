/**
 * Types mirroring the backend API contract exactly (see PLAN.md S8 and the
 * Frontend Engineer task brief). Kept in one file since the surface is small
 * and it's useful to see the whole contract at a glance.
 */

export type TradeSide = "buy" | "sell";
export type PriceDirection = "up" | "down" | "flat";

/** One ticker's live price update, as sent over the SSE stream (keyed by ticker in the event payload). */
export interface PriceUpdate {
  ticker: string;
  price: number;
  previous_price: number;
  timestamp: number;
  change: number;
  change_percent: number;
  direction: PriceDirection;
}

/** The full SSE event payload: every tracked ticker's latest update, keyed by ticker. */
export type PriceStreamEvent = Record<string, PriceUpdate>;

export interface Position {
  ticker: string;
  quantity: number;
  avg_cost: number;
  current_price: number;
  has_live_price: boolean;
  market_value: number;
  unrealized_pnl: number;
  pnl_percent: number;
}

export interface Portfolio {
  cash_balance: number;
  positions: Position[];
  total_value: number;
}

export interface Trade {
  id: string;
  ticker: string;
  side: TradeSide;
  quantity: number;
  price: number;
  executed_at: string;
}

export interface TradeResponse {
  trade: Trade;
  portfolio: Portfolio;
}

export interface PortfolioSnapshot {
  id: string;
  total_value: number;
  recorded_at: string;
}

export interface PortfolioHistoryResponse {
  snapshots: PortfolioSnapshot[];
}

export interface WatchlistItem {
  ticker: string;
  added_at: string;
  price: number | null;
  previous_price: number | null;
  change: number | null;
  change_percent: number | null;
  direction: PriceDirection | null;
}

export interface WatchlistResponse {
  tickers: WatchlistItem[];
}

/**
 * /api/chat shape, per backend/CLAUDE.md "LLM / Chat API" (the confirmed
 * final contract -- app/schemas.py's ChatTradeResult/ChatWatchlistResult).
 * Every action -- trade or watchlist change -- comes back in a single list
 * with a `status`, rather than split into separate executed/failed arrays.
 * Fields stay optional and extra keys are tolerated (`[key: string]: unknown`)
 * since this is still a cross-team contract; render defensively.
 */
export type ActionStatus = "executed" | "failed";

export interface ChatTradeResult {
  ticker: string;
  side?: TradeSide;
  quantity?: number;
  price: number | null;
  status: ActionStatus;
  error: string | null;
}

export interface ChatWatchlistResult {
  ticker: string;
  action: "add" | "remove";
  status: ActionStatus;
  error: string | null;
}

export interface ChatResponse {
  message: string;
  trades?: ChatTradeResult[];
  watchlist_changes?: ChatWatchlistResult[];
  [key: string]: unknown;
}

export interface ApiErrorBody {
  detail?: string;
}
