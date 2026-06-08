from decimal import Decimal
from typing import Annotated, Literal, Self

from pydantic import AwareDatetime, Field, ValidationError, model_validator

from assembly.catalog.models import Board, Name, Offer, Part, Record, Source, Spec
from assembly.intent.models import SupportedCurrency

Shop = Annotated[
    str,
    Field(pattern=r"^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.myshopify\.com$|^[a-z0-9]\.myshopify\.com$"),
]
VariantGid = Annotated[str, Field(pattern=r"^gid://shopify/ProductVariant/[1-9][0-9]*$")]
ProductGid = Annotated[str, Field(pattern=r"^gid://shopify/Product/[1-9][0-9]*$")]


class Mapping(Record):
    schema_version: Literal["1"]
    manufacturer: Name
    model: Name
    spec: Spec
    evidence: tuple[Source, ...] = Field(min_length=1)


class Variant(Record):
    variant_gid: VariantGid
    product_gid: ProductGid
    price: Annotated[str, Field(pattern=r"^(0|[1-9][0-9]{0,9})(\.[0-9]{1,2})?$")]
    available: bool
    # Keep untrusted merchant mappings as raw JSON until each record is validated.
    mapping_json: Annotated[str, Field(max_length=32000)] | None


class Import(Record):
    ticket: Annotated[str, Field(pattern=r"^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$")]
    currency: SupportedCurrency
    observed_at: AwareDatetime
    variants: tuple[Variant, ...] = Field(max_length=5000)

    @model_validator(mode="after")
    def unique_variants(self) -> Self:
        if len({v.variant_gid for v in self.variants}) != len(self.variants):
            raise ValueError("Duplicate variant across catalog pages")
        return self


class Catalog(Record):
    parts: tuple[Part, ...]
    scanned: int
    unmapped: int
    rejected: tuple[str, ...]
    currency: SupportedCurrency


def normalize(shop: str, batch: Import) -> Catalog:
    parts: list[Part] = []
    rejected: list[str] = []
    unmapped = 0
    for variant in batch.variants:
        if variant.mapping_json is None:
            unmapped += 1
            continue
        try:
            mapping = Mapping.model_validate_json(variant.mapping_json)
            if any(e.kind == "test_fixture" for e in mapping.evidence):
                raise ValueError("Synthetic evidence is restricted to offline evaluation")
            if isinstance(mapping.spec, Board) and any(
                row.evidence.kind == "test_fixture" for row in mapping.spec.firmware or ()
            ):
                raise ValueError("Synthetic firmware evidence")
            offer = Offer(
                shop=shop,
                product_gid=variant.product_gid,
                variant_gid=variant.variant_gid,
                price_minor=int(Decimal(variant.price) * 100),
                currency=batch.currency,
                available=variant.available,
                synced_at=batch.observed_at,
            )
            parts.append(
                Part(
                    id=variant.variant_gid,
                    manufacturer=mapping.manufacturer,
                    model=mapping.model,
                    spec=mapping.spec,
                    evidence=mapping.evidence,
                    offer=offer,
                )
            )
        except (ValidationError, ValueError):
            rejected.append(variant.variant_gid)
    if len(parts) > 512:
        raise ValueError("More than 512 mapped variants exceed the solver catalog limit")
    return Catalog(
        parts=tuple(parts),
        scanned=len(batch.variants),
        unmapped=unmapped,
        rejected=tuple(rejected),
        currency=batch.currency,
    )
