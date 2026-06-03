"""Read a shopper brief on stdin. External calls require --live and explicit credentials."""

import argparse
import os
import sys

import httpx
from pydantic import ValidationError

from assembly.intent.models import Prompt
from assembly.intent.provider import OpenAIExtractor, ProviderSettings, interpret


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true")
    args = parser.parse_args()
    raw = sys.stdin.buffer.read(8001)
    try:
        prompt = Prompt(text=raw.decode("utf-8"))
        if len(raw) > 8000:
            raise ValueError("Oversized input")
    except (ValueError, ValidationError):
        print("Provide 1–2000 characters of UTF-8 shopper text.", file=sys.stderr)
        return 2
    with httpx.Client(trust_env=False) as client:
        provider = None
        if args.live:
            try:
                settings = ProviderSettings(
                    os.environ["OPENAI_API_KEY"],
                    os.environ["ASSEMBLY_OPENAI_MODEL"],
                    _rate("ASSEMBLY_INPUT_RATE"),
                    _rate("ASSEMBLY_OUTPUT_RATE"),
                )
            except (ValueError, KeyError):
                print(
                    "Live mode requires a key, model and valid optional token rates.",
                    file=sys.stderr,
                )
                return 2
            provider = OpenAIExtractor(settings, client)
        print(interpret(prompt, provider).model_dump_json(indent=2))
    return 0


def _rate(name: str) -> int | None:
    value = os.environ.get(name)
    return int(value) if value is not None else None


if __name__ == "__main__":
    raise SystemExit(main())
