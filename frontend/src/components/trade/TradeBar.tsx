"use client";

import { useState } from "react";
import type { TradeSide } from "@/types/api";

interface TradeBarProps {
  selectedTicker: string | null;
  onTrade: (ticker: string, quantity: number, side: TradeSide) => Promise<boolean>;
  tradePending: boolean;
  tradeError: string | null;
}

export function TradeBar({ selectedTicker, onTrade, tradePending, tradeError }: TradeBarProps) {
  const [ticker, setTicker] = useState("");
  const [quantity, setQuantity] = useState("");
  const [lastResult, setLastResult] = useState<{ side: TradeSide; ticker: string; qty: number } | null>(
    null
  );

  const effectiveTicker = (ticker || selectedTicker || "").trim().toUpperCase();
  const parsedQty = Number(quantity);
  const canSubmit = effectiveTicker.length > 0 && parsedQty > 0 && !tradePending;

  const submit = async (side: TradeSide) => {
    if (!canSubmit) return;
    const ok = await onTrade(effectiveTicker, parsedQty, side);
    if (ok) {
      setLastResult({ side, ticker: effectiveTicker, qty: parsedQty });
      setQuantity("");
    }
  };

  return (
    <div className="border-t border-border bg-base-800 px-4 py-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor="trade-ticker" className="text-[10px] uppercase tracking-wider text-ink-faint">
            Ticker
          </label>
          <input
            id="trade-ticker"
            value={ticker}
            onChange={(e) => setTicker(e.target.value)}
            placeholder={selectedTicker ?? "AAPL"}
            maxLength={10}
            className="w-28 rounded border border-border-strong bg-base-900 px-2.5 py-1.5 text-sm uppercase text-ink placeholder:text-ink-faint placeholder:normal-case focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="trade-qty" className="text-[10px] uppercase tracking-wider text-ink-faint">
            Quantity
          </label>
          <input
            id="trade-qty"
            type="number"
            min="0"
            step="any"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="0"
            className="w-28 rounded border border-border-strong bg-base-900 px-2.5 py-1.5 text-sm tabular-nums text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue"
          />
        </div>
        <button
          type="button"
          onClick={() => submit("buy")}
          disabled={!canSubmit}
          className="rounded bg-signal-up px-4 py-1.5 text-sm font-bold text-base-950 transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Buy
        </button>
        <button
          type="button"
          onClick={() => submit("sell")}
          disabled={!canSubmit}
          className="rounded bg-signal-down px-4 py-1.5 text-sm font-bold text-base-950 transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          Sell
        </button>
        <span className="pb-1.5 text-[11px] text-ink-faint">Market order · instant fill · no fees</span>
      </div>

      {tradeError && <p className="mt-2 text-xs text-signal-down">{tradeError}</p>}
      {!tradeError && lastResult && (
        <p className="mt-2 text-xs text-signal-up">
          Filled: {lastResult.side} {lastResult.qty} {lastResult.ticker}
        </p>
      )}
    </div>
  );
}
