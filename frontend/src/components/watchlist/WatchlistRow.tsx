"use client";

import { usePriceStream } from "@/context/PriceStreamContext";
import { usePriceFlash } from "@/hooks/usePriceFlash";
import { formatPercent, formatPrice } from "@/lib/format";
import { Sparkline } from "./Sparkline";

const DIRECTION_TEXT: Record<string, string> = {
  up: "text-signal-up",
  down: "text-signal-down",
  flat: "text-ink-dim",
};

const FLASH_ANIMATION: Record<string, string> = {
  up: "animate-flash-up",
  down: "animate-flash-down",
  flat: "",
};

interface WatchlistRowProps {
  ticker: string;
  selected: boolean;
  onSelect: (ticker: string) => void;
  onRemove: (ticker: string) => void;
}

export function WatchlistRow({ ticker, selected, onSelect, onRemove }: WatchlistRowProps) {
  const { prices, getHistory } = usePriceStream();
  const update = prices[ticker];
  const flash = usePriceFlash(update);
  const history = getHistory(ticker);

  return (
    <tr
      className={`cursor-pointer border-b border-border/60 transition-colors hover:bg-base-700 ${
        selected ? "bg-base-700" : ""
      }`}
      onClick={() => onSelect(ticker)}
      aria-selected={selected}
    >
      <td className="py-2 pl-4 pr-2">
        <span className="font-mono text-sm font-semibold text-ink">{ticker}</span>
      </td>
      <td className="px-2 py-2 text-right">
        <span
          key={flash.token}
          className={`inline-block rounded px-1.5 font-mono text-sm tabular-nums text-ink ${FLASH_ANIMATION[flash.direction]}`}
        >
          {formatPrice(update?.price ?? null)}
        </span>
      </td>
      <td className="px-2 py-2 text-right">
        <span
          className={`font-mono text-xs tabular-nums ${
            update ? DIRECTION_TEXT[update.direction] : "text-ink-faint"
          }`}
        >
          {update ? formatPercent(update.change_percent) : "—"}
        </span>
      </td>
      <td className="px-2 py-2">
        <Sparkline data={history} />
      </td>
      <td className="py-2 pl-2 pr-3 text-right">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove(ticker);
          }}
          aria-label={`Remove ${ticker} from watchlist`}
          className="rounded px-1.5 py-0.5 text-xs text-ink-faint hover:bg-base-600 hover:text-signal-down"
        >
          ✕
        </button>
      </td>
    </tr>
  );
}
