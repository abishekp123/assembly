import json
from pathlib import Path

import httpx
import pytest

from assembly.intent.models import Interpretation, Prompt
from assembly.intent.parser import parse
from assembly.intent.provider import OpenAIExtractor, ProviderSettings, interpret

CASES = json.loads((Path(__file__).parent / "fixtures/intent.json").read_text())
PROMPT = Prompt(text="Under CAD 1200 for gaming, 32 GB RAM.")


@pytest.mark.parametrize("case", CASES)
def test_offline_evaluation(case: dict[str, object]) -> None:
    output = parse(Prompt(text=case["text"]))
    assert output.needs_review
    fields = output.draft.model_dump()
    for key in ("currency", "budget_minor", "min_memory_gb", "min_storage_gb", "wifi"):
        assert fields[key] == case[key]
    assert bool(output.draft.clarifications) == case["clarify"]
    assert bool(output.draft.unsupported) == case["unsupported"]


def completion() -> dict:
    return {
        "choices": [
            {
                "finish_reason": "stop",
                "message": {"content": parse(PROMPT).draft.model_dump_json(), "refusal": None},
            }
        ],
        "usage": {"prompt_tokens": 100, "completion_tokens": 10},
    }


def test_retry_then_validate_and_account() -> None:
    calls = []
    waits = []

    def handle(req: httpx.Request) -> httpx.Response:
        calls.append(req)
        if len(calls) == 1:
            return httpx.Response(429, headers={"retry-after": "0.1"})
        body = json.loads(req.content)
        assert body["response_format"]["json_schema"]["strict"] is True
        assert body["messages"][1] == {"role": "user", "content": PROMPT.text}
        assert not body["store"]
        assert "tools" not in body
        return httpx.Response(200, json=completion())

    with httpx.Client(transport=httpx.MockTransport(handle)) as client:
        provider = OpenAIExtractor(
            ProviderSettings("fake", "test", 1000000, 2000000), client, waits.append
        )
        output = interpret(PROMPT, provider)
    assert output.source == "openai" and output.usage.estimated_usd_micros == 120
    assert waits == [0.1] and len(calls) == 2


@pytest.mark.parametrize(
    "mode",
    [
        "extra",
        "inferred_evidence",
        "refusal",
        "length",
        "invalid_json",
        "timeout",
        "rate_limited",
        "unavailable",
    ],
)
def test_provider_failures_retain_reviewable_form(mode: str) -> None:
    def handle(req: httpx.Request) -> httpx.Response:
        body = completion()
        choice = body["choices"][0]
        if mode == "extra":
            draft = json.loads(choice["message"]["content"])
            choice["message"]["content"] = json.dumps(draft | {"compatible": True})
        elif mode == "inferred_evidence":
            draft = json.loads(choice["message"]["content"])
            choice["message"]["content"] = json.dumps(
                draft | {"mandatory_phrases": ["Buy model A"]}
            )
        elif mode == "refusal":
            choice["message"]["refusal"] = "declined"
        elif mode == "length":
            choice["finish_reason"] = "length"
        elif mode == "invalid_json":
            return httpx.Response(200, text="not JSON")
        elif mode == "timeout":
            raise httpx.ReadTimeout("test timeout")
        elif mode == "rate_limited":
            return httpx.Response(429, headers={"retry-after": "120"})
        else:
            return httpx.Response(503)
        return httpx.Response(200, json=body)

    with httpx.Client(transport=httpx.MockTransport(handle)) as client:
        output = interpret(
            PROMPT, OpenAIExtractor(ProviderSettings("fake", "test"), client, lambda _: None)
        )
    assert output.source == "parser" and output.needs_review
    assert output.draft.budget_minor == 119999
    assert output.provider_issue == (
        mode if mode in {"timeout", "refusal", "rate_limited", "unavailable"} else "invalid_output"
    )


def test_mock_provider_substitutable() -> None:
    class MockExtractor:
        def extract(self, prompt: Prompt) -> Interpretation:
            return Interpretation(source="mock", draft=parse(prompt).draft)

    assert interpret(PROMPT, MockExtractor()).source == "mock"
