from typing import Literal, Self

from pydantic import Field, model_validator

from assembly.catalog.models import Name, Part, Record
from assembly.compatibility.models import Build, Profile, Report, Requirements

Strategy = Literal["lowest_price", "preferences_then_price"]
Status = Literal["optimal", "feasible", "infeasible", "unknown"]


class Search(Record):
    profile: Profile
    requirements: Requirements
    catalog: tuple[Part, ...] = Field(max_length=512)
    strategy: Strategy = "lowest_price"
    preferred_ids: frozenset[Name] = frozenset()
    limit: int = Field(default=1, ge=1, le=3)
    time_limit_s: float = Field(default=5, ge=0, le=30, allow_inf_nan=False)

    @model_validator(mode="after")
    def validate_catalog(self) -> Self:
        Build(profile=self.profile, requirements=self.requirements, parts=())
        ids = {p.id for p in self.catalog}
        variants = [(p.offer.shop, p.offer.variant_gid) for p in self.catalog if p.offer]
        if len(ids) != len(self.catalog) or len(set(variants)) != len(variants):
            raise ValueError("Catalog IDs and shop variant keys must be unique")
        return self


class Solution(Record):
    part_ids: tuple[str, ...]
    status: Literal["optimal", "feasible"]
    preference_matches: int
    verification: Report


class Result(Record):
    # Status of the last search, including any no-good cuts for earlier results.
    search_status: Status
    termination: Literal["limit_reached", "exhausted", "time_limit"]
    solutions: tuple[Solution, ...]
