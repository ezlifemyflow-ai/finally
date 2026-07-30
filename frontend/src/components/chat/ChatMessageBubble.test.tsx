import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ChatMessage } from "./types";
import { ChatMessageBubble } from "./ChatMessageBubble";

function makeMessage(overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id: "m1",
    role: "assistant",
    content: "You're up 4% today.",
    ...overrides,
  };
}

describe("ChatMessageBubble", () => {
  it("aligns a user message to the right and tints it with the blue accent", () => {
    const { container } = render(<ChatMessageBubble message={makeMessage({ role: "user" })} />);

    const row = container.firstElementChild!;
    expect(row.className).toContain("justify-end");
    expect(row.firstElementChild!.className).toContain("bg-accent-blue/20");
  });

  it("aligns an assistant message to the left on the neutral surface color", () => {
    const { container } = render(<ChatMessageBubble message={makeMessage()} />);

    const row = container.firstElementChild!;
    expect(row.className).toContain("justify-start");
    expect(row.firstElementChild!.className).toContain("bg-base-700");
  });

  it("outlines an errored message with the down-signal border", () => {
    const { container } = render(
      <ChatMessageBubble message={makeMessage({ isError: true, content: "Chat failed." })} />
    );

    expect(container.firstElementChild!.firstElementChild!.className).toContain("border-signal-down");
    expect(screen.getByText("Chat failed.")).toBeInTheDocument();
  });

  it("renders an executed trade in green with a check glyph and the fill price", () => {
    const { container } = render(
      <ChatMessageBubble
        message={makeMessage({
          trades: [
            { ticker: "AAPL", side: "buy", quantity: 5, price: 190.5, status: "executed", error: null },
          ],
        })}
      />
    );

    const item = container.querySelector("li")!;
    expect(item.textContent).toContain("buy 5 AAPL @ $190.50");
    expect(item.textContent).toContain("✓");
    expect(item.className).toContain("text-signal-up");
  });

  it("omits the @ price suffix on an executed trade with no known fill price", () => {
    const { container } = render(
      <ChatMessageBubble
        message={makeMessage({
          trades: [
            { ticker: "AAPL", side: "buy", quantity: 5, price: null, status: "executed", error: null },
          ],
        })}
      />
    );

    const item = container.querySelector("li")!;
    expect(item.textContent).toContain("buy 5 AAPL");
    // The `typeof t.price === "number"` guard must swallow the suffix entirely,
    // not render a dangling "@ —".
    expect(item.textContent).not.toContain("@");
  });

  it("renders a rejected trade in red with a cross glyph and the server's reason", () => {
    const { container } = render(
      <ChatMessageBubble
        message={makeMessage({
          trades: [
            {
              ticker: "ZZZZ",
              side: "buy",
              quantity: 100,
              price: null,
              status: "failed",
              error: "Insufficient cash",
            },
          ],
        })}
      />
    );

    const item = container.querySelector("li")!;
    expect(item.textContent).toContain("ZZZZ: Insufficient cash");
    expect(item.textContent).toContain("✕");
    expect(item.className).toContain("text-signal-down");
  });

  it("renders an executed watchlist add in blue with a plus glyph", () => {
    const { container } = render(
      <ChatMessageBubble
        message={makeMessage({
          watchlistChanges: [{ ticker: "PYPL", action: "add", status: "executed", error: null }],
        })}
      />
    );

    const item = container.querySelector("li")!;
    expect(item.textContent).toContain("Added PYPL to watchlist");
    expect(item.textContent).toContain("+");
    expect(item.className).toContain("text-accent-blue");
  });

  it("renders an executed watchlist removal with a minus glyph", () => {
    const { container } = render(
      <ChatMessageBubble
        message={makeMessage({
          watchlistChanges: [{ ticker: "NFLX", action: "remove", status: "executed", error: null }],
        })}
      />
    );

    const item = container.querySelector("li")!;
    expect(item.textContent).toContain("Removed NFLX from watchlist");
    // U+2212 MINUS SIGN, matching the glyph in ChatMessageBubble.tsx -- not an ASCII hyphen.
    expect(item.textContent).toContain("−");
    expect(item.className).toContain("text-accent-blue");
  });

  it("renders a rejected watchlist change with the server's reason", () => {
    const { container } = render(
      <ChatMessageBubble
        message={makeMessage({
          watchlistChanges: [
            { ticker: "NFLX", action: "remove", status: "failed", error: "not found" },
          ],
        })}
      />
    );

    const item = container.querySelector("li")!;
    expect(item.textContent).toContain("NFLX: not found");
    expect(item.className).toContain("text-signal-down");
  });

  it("falls back to 'failed' when a rejected watchlist change carries no reason", () => {
    const { container } = render(
      <ChatMessageBubble
        message={makeMessage({
          watchlistChanges: [{ ticker: "NFLX", action: "add", status: "failed", error: null }],
        })}
      />
    );

    expect(container.querySelector("li")!.textContent).toContain("NFLX: failed");
  });

  it("renders no action list at all for a plain message with no trades or watchlist changes", () => {
    const { container } = render(<ChatMessageBubble message={makeMessage()} />);

    expect(container.querySelectorAll("ul")).toHaveLength(0);
    expect(screen.getByText("You're up 4% today.")).toBeInTheDocument();
  });
});
