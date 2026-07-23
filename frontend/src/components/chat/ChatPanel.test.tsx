import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChatPanel } from "./ChatPanel";
import { api } from "@/lib/api";

vi.mock("@/lib/api", () => ({
  api: { chat: vi.fn() },
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status = 400) {
      super(message);
      this.status = status;
    }
  },
}));

function renderPanel() {
  return render(
    <ChatPanel
      collapsed={false}
      onToggleCollapsed={vi.fn()}
      onTradesExecuted={vi.fn()}
      onWatchlistChanged={vi.fn()}
    />
  );
}

describe("ChatPanel", () => {
  beforeEach(() => {
    vi.mocked(api.chat).mockReset();
  });

  it("renders the initial assistant greeting", () => {
    renderPanel();
    expect(screen.getByText(/I'm FinAlly/)).toBeInTheDocument();
  });

  it("shows a loading indicator while waiting for the response, then renders the reply", async () => {
    let resolveChat: (value: { message: string }) => void = () => {};
    vi.mocked(api.chat).mockReturnValue(
      new Promise((resolve) => {
        resolveChat = resolve;
      })
    );

    renderPanel();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText("Chat message"), "How is my portfolio doing?");
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText("Thinking…")).toBeInTheDocument();

    resolveChat({ message: "You're up 4% today." });

    await waitFor(() => expect(screen.queryByText("Thinking…")).not.toBeInTheDocument());
    expect(await screen.findByText("You're up 4% today.")).toBeInTheDocument();
  });

  it("renders inline trade confirmations from the response", async () => {
    vi.mocked(api.chat).mockResolvedValue({
      message: "Done.",
      trades: [
        { ticker: "AAPL", side: "buy", quantity: 5, price: 190.5, status: "executed", error: null },
        { ticker: "ZZZZ", status: "failed", price: null, error: "Insufficient cash" },
      ],
    });

    renderPanel();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Chat message"), "buy 5 AAPL");
    await user.click(screen.getByRole("button", { name: "Send" }));

    // Distinct from the echoed user message ("buy 5 AAPL") -- this targets
    // the trade-confirmation line specifically, which also includes the fill price.
    expect(await screen.findByText(/AAPL @ \$190\.50/)).toBeInTheDocument();
    expect(await screen.findByText(/Insufficient cash/)).toBeInTheDocument();
  });

  it("shows a graceful error message if the request fails", async () => {
    vi.mocked(api.chat).mockRejectedValue(new Error("network down"));

    renderPanel();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Chat message"), "hello");
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText(/Couldn't reach the AI assistant/)).toBeInTheDocument();
  });
});
