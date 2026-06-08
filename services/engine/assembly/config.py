import os
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Settings:
    database_url: str | None = field(repr=False)

    gateway_token: str | None = field(default=None, repr=False)

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            os.environ.get("DATABASE_URL") or None, os.environ.get("ASSEMBLY_GATEWAY_TOKEN") or None
        )
