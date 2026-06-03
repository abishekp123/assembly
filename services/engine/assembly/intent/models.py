from typing import Annotated, Literal, Protocol

from pydantic import Field, StringConstraints

from assembly.catalog.models import Money, Positive, Record

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)]
Notes = Annotated[tuple[Text, ...], Field(max_length=16)]
SupportedCurrency = Literal["CAD", "USD", "EUR", "GBP"]


class Prompt(Record):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class Draft(Record):
    # All fields are required on the wire, including nullable ones, for strict structured outputs.
    budget_minor: Money | None
    currency: SupportedCurrency | None
    min_memory_gb: Positive | None
    min_storage_gb: Positive | None
    wifi: bool | None
    intended_use: Notes
    performance_targets: Notes
    mandatory_phrases: Notes
    preferences: Notes
    owned_components: Notes
    excluded_manufacturers: Notes
    preferred_manufacturers: Notes
    aesthetic_preferences: Notes
    clarifications: Notes
    unsupported: Notes


class Usage(Record):
    input_tokens: int = Field(ge=0)
    output_tokens: int = Field(ge=0)
    estimated_usd_micros: int | None = Field(ge=0)


class Interpretation(Record):
    source: Literal["parser", "openai", "mock"]
    needs_review: Literal[True] = True
    draft: Draft
    provider_issue: (
        Literal["timeout", "rate_limited", "unavailable", "invalid_output", "refusal"] | None
    ) = None
    usage: Usage | None = None


class Extractor(Protocol):
    def extract(self, prompt: Prompt) -> Interpretation: ...
