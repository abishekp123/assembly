import os
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Settings:
    database_url: str | None = field(repr=False)

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(os.environ.get("DATABASE_URL") or None)
