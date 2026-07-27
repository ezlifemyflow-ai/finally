"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { ChatResponse } from "@/types/api";
import { ChatMessageBubble } from "./ChatMessageBubble";
import type { ChatMessage } from "./types";

interface ChatPanelProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onTradesExecuted: () => void;
  onWatchlistChanged: () => void;
}

let idCounter = 0;
function nextId(): string {
  idCounter += 1;
  return `msg-${idCounter}`;
}

// Defensive extraction of "actions taken" from /api/chat -- per
// backend/CLAUDE.md this is `trades` / `watchlist_changes`, each entry
// carrying its own `status: "executed" | "failed"`. Guarded with
// Array.isArray so a shape drift degrades to "just show the message"
// rather than throwing.
function actionsFromResponse(res: ChatResponse) {
  return {
    trades: Array.isArray(res.trades) ? res.trades : undefined,
    watchlistChanges: Array.isArray(res.watchlist_changes) ? res.watchlist_changes : undefined,
  };
}

export function ChatPanel({ collapsed, onToggleCollapsed, onTradesExecuted, onWatchlistChanged }: ChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: nextId(),
      role: "assistant",
      content:
        "I'm FinAlly, your AI trading assistant. Ask me about your portfolio, or tell me what to trade or watch.",
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || sending) return;

    setMessages((prev) => [...prev, { id: nextId(), role: "user", content: text }]);
    setInput("");
    setSending(true);

    try {
      const res = await api.chat(text);
      const actions = actionsFromResponse(res);
      setMessages((prev) => [
        ...prev,
        { id: nextId(), role: "assistant", content: res.message ?? "(no response)", ...actions },
      ]);
      if (actions.trades?.some((t) => t.status === "executed")) onTradesExecuted();
      if (actions.watchlistChanges?.some((w) => w.status === "executed")) onWatchlistChanged();
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: nextId(),
          role: "assistant",
          isError: true,
          content:
            err instanceof ApiError
              ? `Something went wrong: ${err.message}`
              : "Couldn't reach the AI assistant. Please try again.",
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={onToggleCollapsed}
        aria-label="Expand AI chat panel"
        className="flex h-full w-10 flex-col items-center justify-center gap-2 rounded-lg border border-border bg-base-800 text-ink-dim hover:bg-base-700"
      >
        <span className="rotate-180 text-xs uppercase tracking-widest [writing-mode:vertical-rl]">
          AI Chat
        </span>
      </button>
    );
  }

  return (
    <section className="flex h-full flex-col rounded-lg border border-border bg-base-800">
      <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-dim">AI Assistant</h2>
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label="Collapse AI chat panel"
          className="rounded px-1.5 py-0.5 text-xs text-ink-faint hover:bg-base-600 hover:text-ink"
        >
          ⟩⟩
        </button>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {messages.map((m) => (
          <ChatMessageBubble key={m.id} message={m} />
        ))}
        {sending && (
          <div className="flex justify-start">
            <div className="flex items-center gap-1.5 rounded-lg bg-base-700 px-3 py-2 text-xs text-ink-faint">
              <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-accent-blue" />
              <span
                className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-accent-blue"
                style={{ animationDelay: "0.2s" }}
              />
              <span
                className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-accent-blue"
                style={{ animationDelay: "0.4s" }}
              />
              <span className="ml-1">Thinking…</span>
            </div>
          </div>
        )}
      </div>

      <form onSubmit={send} className="flex gap-2 border-t border-border p-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about your portfolio…"
          aria-label="Chat message"
          disabled={sending}
          className="min-w-0 flex-1 rounded border border-border-strong bg-base-900 px-2.5 py-1.5 text-sm text-ink placeholder:text-ink-faint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-blue"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="rounded bg-accent-purple px-3 py-1.5 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </section>
  );
}
