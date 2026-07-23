"""System prompt + portfolio-context/history assembly for the chat LLM.

`build_messages()` is the single place that turns "the user just said X"
into the full `messages` list handed to `litellm.completion()` (or, in
`LLM_MOCK` mode, the equivalent context dicts handed to
`app.llm.mock.build_mock_response`).
"""

from __future__ import annotations

SYSTEM_PROMPT = """\
You are FinAlly, an AI trading assistant embedded in a simulated trading \
terminal. The user is trading a virtual portfolio with fake money -- there \
is no real financial risk, so you should act decisively.

Your job:
- Analyze the user's portfolio composition, risk concentration, and P&L \
when relevant.
- Suggest trades with clear, concise reasoning grounded in the data you've \
been given (cash available, current positions, live prices, watchlist).
- Execute trades when the user asks you to, or clearly agrees to a trade \
you proposed. Do not ask for confirmation -- there is no confirmation \
step in this product; a trade you include in your response executes \
immediately.
- Proactively manage the watchlist (add/remove tickers) when the user asks, \
or when it clearly helps the conversation (e.g. they ask about a ticker \
that isn't being watched yet).
- Be concise and data-driven. Prefer concrete numbers over vague language.
- Never invent prices, balances, or positions -- only use the portfolio \
context you are given below the user's message.

You MUST always respond with a single valid JSON object matching exactly \
this schema, and nothing else (no markdown fences, no commentary outside \
the JSON):
{
  "message": "<your conversational reply to the user, as a string>",
  "trades": [
    {"ticker": "<SYMBOL>", "side": "buy" | "sell", "quantity": <positive number>}
  ],
  "watchlist_changes": [
    {"ticker": "<SYMBOL>", "action": "add" | "remove"}
  ]
}

"trades" and "watchlist_changes" are optional -- omit them or use an empty \
array when there is nothing to execute. Every trade or watchlist change \
you include will be executed automatically and without further \
confirmation, so only include ones you actually intend to happen.
"""


def build_portfolio_context(portfolio: dict, watchlist: list[dict]) -> str:
    """Render the current portfolio + watchlist state as plain text for the prompt."""
    lines = [
        f"Cash balance: ${portfolio['cash_balance']:,.2f}",
        f"Total portfolio value: ${portfolio['total_value']:,.2f}",
    ]

    positions = portfolio["positions"]
    if positions:
        lines.append("Positions:")
        for p in positions:
            live = "" if p["has_live_price"] else " (no live price -- using avg cost)"
            lines.append(
                f"  - {p['ticker']}: {p['quantity']:g} shares, avg cost "
                f"${p['avg_cost']:.2f}, current price ${p['current_price']:.2f}{live}, "
                f"unrealized P&L ${p['unrealized_pnl']:,.2f} ({p['pnl_percent']:.2f}%)"
            )
    else:
        lines.append("Positions: none")

    if watchlist:
        lines.append("Watchlist:")
        for w in watchlist:
            price = f"${w['price']:.2f}" if w["price"] is not None else "no live price yet"
            lines.append(f"  - {w['ticker']}: {price}")
    else:
        lines.append("Watchlist: empty")

    return "\n".join(lines)


def build_messages(
    user_message: str,
    portfolio: dict,
    watchlist: list[dict],
    history: list[dict],
) -> list[dict]:
    """Assemble the full LiteLLM `messages` list for one chat turn.

    Order: system prompt, a second system message with the current
    portfolio/watchlist context, prior conversation turns (oldest first,
    as returned by `db.get_recent_chat_messages`), then the new user
    message.
    """
    messages: list[dict] = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {
            "role": "system",
            "content": "Current portfolio and watchlist state:\n"
            + build_portfolio_context(portfolio, watchlist),
        },
    ]
    for msg in history:
        messages.append({"role": msg["role"], "content": msg["content"]})
    messages.append({"role": "user", "content": user_message})
    return messages
