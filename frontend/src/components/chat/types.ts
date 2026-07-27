import type { ChatTradeResult, ChatWatchlistResult } from "@/types/api";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  isError?: boolean;
  trades?: ChatTradeResult[];
  watchlistChanges?: ChatWatchlistResult[];
}
