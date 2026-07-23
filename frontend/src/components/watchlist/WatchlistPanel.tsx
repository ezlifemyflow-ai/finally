"use client";

import { useState } from "react";
import type { useWatchlist } from "@/hooks/useWatchlist";
import { WatchlistRow } from "./WatchlistRow";

interface WatchlistPanelProps {
  selected: string | null;
  onSelect: (ticker: string) => void;
  watchlist: ReturnType<typeof useWatchlist>;
}

export function WatchlistPanel({ selected, onSelect, watchlist }: WatchlistPanelProps) {
  const { tickers, loading, error, addTicker, removeTicker, actionError } = watchlist;
  const [draft, setDraft] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || submitting) return;
    setSubmitting(true);
    const ok = await addTicker(draft);
    setSubmitting(false);
    if (ok) setDraft("");
  };

  return (
    <section className="flex h-full flex-col rounded-lg border border-border bg-base-800">
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-dim">Watchlist</h2>
        <span className="font-mono text-[11px] text-ink-faint">{tickers.length} tickers</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <div className="p-4 text-sm text-ink-faint">Loading watchlist…</div>
        ) : error ? (
          <div className="p-4 text-sm text-signal-down">{error}</div>
        ) : tickers.length === 0 ? (
          <div className="p-4 text-sm text-ink-faint">
            No tickers yet. Add one below to start streaming prices.
          </div>
        ) : (
          <table className="w-full border-collapse">
            <thead className="sticky top-0 z-10 bg-base-800 text-[10px] uppercase tracking-wider text-ink-faint">
              <tr>
                <th className="py-1.5 pl-4 pr-2 text-left font-medium">Ticker</th>
                <th className="px-2 py-1.5 text-right font-medium">Price</th>
                <th className="px-2 py-1.5 text-right font-medium">Chg%</th>
                <th className="px-2 py-1.5 text-left font-medium">Trend</th>
                <th className="py-1.5 pl-2 pr-3" />
              </tr>
            </thead>
            <tbody>
              {tickers.map((ticker) => (
                <WatchlistRow
                  key={ticker}
                  ticker={ticker}
                  selected={selected === ticker}
                  onSelect={onSelect}
                  onRemove={removeTicker}
                />
              ))}
            </tbody>
          </table>
        )}
      </div>

      <form onSubmit={handleAdd} className="flex gap-2 border-t border-border p-3">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add ticker (e.g. PYPL)"
          maxLength={10}
          aria-label="Add ticker to watchlist"
          className="min-w-0 flex-1 rounded border border-border-strong bg-base-900 px-2.5 py-1.5 text-sm uppercase text-ink placeholder:text-ink-faint placeholder:normal-case focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue"
        />
        <button
          type="submit"
          disabled={submitting}
          className="rounded bg-accent-purple px-3 py-1.5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          Add
        </button>
      </form>
      {actionError && <div className="px-3 pb-3 text-xs text-signal-down">{actionError}</div>}
    </section>
  );
}
