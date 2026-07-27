"""Business logic for portfolio valuation, trade execution, and watchlist management.

Kept separate from ``app.api`` route handlers so it is directly importable
and unit-testable without spinning up FastAPI, and so other engineers (e.g.
the LLM chat engineer) can call ``execute_trade`` / watchlist helpers
directly without going through HTTP.
"""

from .portfolio import TradeError, execute_trade, get_portfolio_state
from .watchlist import (
    add_ticker_to_watchlist,
    get_watchlist_with_prices,
    remove_ticker_from_watchlist,
)

__all__ = [
    "TradeError",
    "execute_trade",
    "get_portfolio_state",
    "add_ticker_to_watchlist",
    "remove_ticker_from_watchlist",
    "get_watchlist_with_prices",
]
