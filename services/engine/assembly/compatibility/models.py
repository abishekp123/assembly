from typing import Literal, Self

from pydantic import Field, model_validator

from assembly.catalog.models import Category, Currency, Money, Name, Part, Positive, Record

PLATFORM: tuple[Category, ...] = ("cpu", "motherboard", "memory")
DESKTOP: tuple[Category, ...] = (*PLATFORM, "gpu", "storage", "psu", "case", "cooler")
Profile = Literal["platform-v1", "desktop-air-v1"]
Outcome = Literal["compatible", "incompatible", "unknown", "not_applicable"]


class Requirements(Record):
    shop: Name
    currency: Currency
    budget_minor: Money | None = None
    min_memory_gb: Positive | None = None
    min_storage_gb: Positive | None = None
    platform_allowance_w: Positive = 100
    headroom_percent: int = Field(default=25, ge=0, le=200)
    require_wifi: bool = False
    locked: dict[Category, Name] = Field(default_factory=dict)
    owned: dict[Category, Name] = Field(default_factory=dict)
    excluded_ids: tuple[Name, ...] = ()


class Build(Record):
    profile: Profile
    requirements: Requirements
    parts: tuple[Part, ...] = Field(max_length=8)

    @property
    def categories(self) -> tuple[Category, ...]:
        return PLATFORM if self.profile == "platform-v1" else DESKTOP

    @model_validator(mode="after")
    def unique_slots(self) -> Self:
        categories = [part.spec.kind for part in self.parts]
        if len(set(categories)) != len(categories):
            raise ValueError("Supply at most one selection per category")
        if len({p.id for p in self.parts}) != len(self.parts):
            raise ValueError("Part IDs must be unique")
        offers = [(p.offer.shop, p.offer.variant_gid) for p in self.parts if p.offer]
        if len(set(offers)) != len(offers):
            raise ValueError("A shop variant may only fill one category")
        allowed = set(self.categories)
        if (
            set(categories) - allowed
            or (self.requirements.owned.keys() | self.requirements.locked.keys()) - allowed
        ):
            raise ValueError("Unsupported category for this profile")
        if self.profile == "platform-v1" and self.requirements.min_storage_gb is not None:
            raise ValueError("Storage requires a desktop profile")
        return self


class Check(Record):
    code: str
    outcome: Outcome
    reason: str


class Report(Record):
    ruleset: Literal["pc-1"] = "pc-1"
    profile: Profile
    status: Literal["compatible", "incompatible", "unknown"]
    checks: tuple[Check, ...]
    total_minor: int | None
    currency: Currency
