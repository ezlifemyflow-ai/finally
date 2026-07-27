"""Unit tests for app.llm.client -- structured-output parsing and error handling.

`litellm.completion` is monkeypatched throughout: these tests must never
make a real network call.
"""

from __future__ import annotations

import json
from types import SimpleNamespace

import pytest

from app.llm.client import LLMResponseError, call_llm
from app.llm.schemas import ChatLLMResponse


class _FakeChoice:
    def __init__(self, content: str) -> None:
        self.message = SimpleNamespace(content=content)


class _FakeResponse:
    def __init__(self, content: str) -> None:
        self.choices = [_FakeChoice(content)]


class TestCallLLMSuccess:
    def test_parses_valid_structured_response(self, monkeypatch):
        payload = {
            "message": "Sure, buying that for you.",
            "trades": [{"ticker": "AAPL", "side": "buy", "quantity": 5}],
            "watchlist_changes": [{"ticker": "PYPL", "action": "add"}],
        }
        monkeypatch.setattr(
            "app.llm.client.completion", lambda **kwargs: _FakeResponse(json.dumps(payload))
        )

        result = call_llm([{"role": "user", "content": "buy 5 AAPL"}])

        assert isinstance(result, ChatLLMResponse)
        assert result.message == "Sure, buying that for you."
        assert result.trades[0].ticker == "AAPL"
        assert result.trades[0].side == "buy"
        assert result.trades[0].quantity == 5
        assert result.watchlist_changes[0].ticker == "PYPL"

    def test_omitted_optional_fields_default_to_empty_lists(self, monkeypatch):
        payload = {"message": "Just chatting, no actions."}
        monkeypatch.setattr(
            "app.llm.client.completion", lambda **kwargs: _FakeResponse(json.dumps(payload))
        )

        result = call_llm([{"role": "user", "content": "hi"}])

        assert result.trades == []
        assert result.watchlist_changes == []


class TestCallLLMFailureModes:
    def test_raises_on_non_json_content(self, monkeypatch):
        monkeypatch.setattr(
            "app.llm.client.completion", lambda **kwargs: _FakeResponse("not json at all")
        )
        with pytest.raises(LLMResponseError):
            call_llm([{"role": "user", "content": "hi"}])

    def test_raises_when_required_field_missing(self, monkeypatch):
        # Valid JSON, but missing the required "message" field.
        monkeypatch.setattr(
            "app.llm.client.completion", lambda **kwargs: _FakeResponse(json.dumps({"trades": []}))
        )
        with pytest.raises(LLMResponseError):
            call_llm([{"role": "user", "content": "hi"}])

    def test_raises_on_empty_content(self, monkeypatch):
        monkeypatch.setattr("app.llm.client.completion", lambda **kwargs: _FakeResponse(""))
        with pytest.raises(LLMResponseError):
            call_llm([{"role": "user", "content": "hi"}])

    def test_wraps_provider_exception(self, monkeypatch):
        def raise_exc(**kwargs):
            raise RuntimeError("network down")

        monkeypatch.setattr("app.llm.client.completion", raise_exc)
        with pytest.raises(LLMResponseError):
            call_llm([{"role": "user", "content": "hi"}])

    def test_malformed_error_carries_raw_content(self, monkeypatch):
        monkeypatch.setattr(
            "app.llm.client.completion", lambda **kwargs: _FakeResponse("{not valid json")
        )
        with pytest.raises(LLMResponseError) as exc_info:
            call_llm([{"role": "user", "content": "hi"}])
        assert exc_info.value.raw == "{not valid json"
