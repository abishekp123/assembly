import os
from dataclasses import dataclass, field


def _truthy(value: str | None) -> bool:
    return (value or "").strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    database_url: str | None = field(repr=False)

    gateway_token: str | None = field(default=None, repr=False)
    allow_synthetic_catalog: bool = False
    openai_api_key: str | None = field(default=None, repr=False)
    openai_model: str | None = None

    synthetic_shop: str | None = None

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            os.environ.get("DATABASE_URL") or None,
            os.environ.get("ASSEMBLY_GATEWAY_TOKEN") or None,
            _truthy(os.environ.get("ASSEMBLY_ALLOW_SYNTHETIC_CATALOG")),
            os.environ.get("OPENAI_API_KEY") or None,
            os.environ.get("ASSEMBLY_OPENAI_MODEL") or None,
            os.environ.get("ASSEMBLY_SYNTHETIC_SHOP") or None,
        )
