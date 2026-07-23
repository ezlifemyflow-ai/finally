import { formatPrice } from "@/lib/format";
import type { ChatMessage } from "./types";

export function ChatMessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";
  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div
        className={`max-w-[90%] rounded-lg px-3 py-2 text-sm ${
          isUser ? "bg-accent-blue/20 text-ink" : "bg-base-700 text-ink"
        } ${message.isError ? "border border-signal-down/60" : ""}`}
      >
        <p className="whitespace-pre-wrap leading-snug">{message.content}</p>

        {!!message.trades?.length && (
          <ul className="mt-2 space-y-1 border-t border-border pt-2 text-xs">
            {message.trades.map((t, i) => {
              const ok = t.status === "executed";
              return (
                <li key={i} className={`flex items-start gap-1.5 ${ok ? "text-signal-up" : "text-signal-down"}`}>
                  <span aria-hidden>{ok ? "✓" : "✕"}</span>
                  <span className="font-mono">
                    {t.side ?? "trade"} {t.quantity ?? ""} {t.ticker}
                    {ok && typeof t.price === "number" ? ` @ ${formatPrice(t.price)}` : ""}
                    {!ok && t.error ? `: ${t.error}` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        )}

        {!!message.watchlistChanges?.length && (
          <ul className="mt-2 space-y-1 border-t border-border pt-2 text-xs">
            {message.watchlistChanges.map((w, i) => {
              const ok = w.status === "executed";
              return (
                <li key={i} className={`flex items-start gap-1.5 ${ok ? "text-accent-blue" : "text-signal-down"}`}>
                  <span aria-hidden>{ok ? (w.action === "add" ? "+" : "−") : "✕"}</span>
                  <span className="font-mono">
                    {ok
                      ? `${w.action === "add" ? "Added" : "Removed"} ${w.ticker} ${
                          w.action === "add" ? "to" : "from"
                        } watchlist`
                      : `${w.ticker}: ${w.error ?? "failed"}`}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
