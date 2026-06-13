from decimal import Decimal
from typing import Annotated, Literal, Self

from pydantic import AwareDatetime, Field, HttpUrl, ValidationError, model_validator

from assembly.catalog.models import Board, Name, Offer, Part, Record, Source, Spec, TitleText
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
    color: Name | None = None


class Variant(Record):
    variant_gid: VariantGid
    product_gid: ProductGid
    price: Annotated[str, Field(pattern=r"^(0|[1-9][0-9]{0,9})(\.[0-9]{1,2})?$")]
    available: bool
    # Keep untrusted merchant mappings as raw JSON until each record is validated.
    mapping_json: Annotated[str, Field(max_length=32000)] | None
    title: TitleText | None = None
    variant_title: TitleText | None = None
    handle: Name | None = None
    online_store_url: HttpUrl | None = None
    image_url: HttpUrl | None = None
    image_alt: Annotated[str, Field(max_length=240)] | None = None
    inventory_quantity: int | None = Field(default=None, ge=-1_000_000, le=1_000_000)


class UnmappedVariant(Record):
    variant_gid: VariantGid
    product_gid: ProductGid
    title: TitleText | None = None
    variant_title: TitleText | None = None
    price_minor: int = Field(ge=0, le=10**12)
    available: bool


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
    observed_at: AwareDatetime | None = None
    synthetic: int = 0
    unmapped_variants: tuple[UnmappedVariant, ...] = ()


def normalize(shop: str, batch: Import, *, allow_synthetic: bool = False) -> Catalog:
    parts: list[Part] = []
    unmapped_variants: list[UnmappedVariant] = []
    rejected: list[str] = []
    unmapped = 0
    synthetic = 0
    for variant in batch.variants:
        price_minor = int(Decimal(variant.price) * 100)
        if variant.mapping_json is None:
            unmapped += 1
            unmapped_variants.append(
                UnmappedVariant(
                    variant_gid=variant.variant_gid,
                    product_gid=variant.product_gid,
                    title=variant.title,
                    variant_title=variant.variant_title,
                    price_minor=price_minor,
                    available=variant.available,
                )
            )
            continue
        try:
            mapping = Mapping.model_validate_json(variant.mapping_json)
            has_synthetic = any(e.kind == "test_fixture" for e in mapping.evidence) or (
                isinstance(mapping.spec, Board)
                and any(row.evidence.kind == "test_fixture" for row in mapping.spec.firmware or ())
            )
            if has_synthetic and not allow_synthetic:
                raise ValueError("Synthetic evidence is restricted unless explicitly enabled")
            if has_synthetic:
                synthetic += 1
            offer = Offer(
                shop=shop,
                product_gid=variant.product_gid,
                variant_gid=variant.variant_gid,
                price_minor=price_minor,
                currency=batch.currency,
                available=variant.available,
                synced_at=batch.observed_at,
                title=variant.title,
                variant_title=variant.variant_title,
                handle=variant.handle,
                online_store_url=variant.online_store_url,
                image_url=variant.image_url,
                image_alt=variant.image_alt,
                inventory_quantity=variant.inventory_quantity,
            )
            parts.append(
                Part(
                    id=variant.variant_gid,
                    manufacturer=mapping.manufacturer,
                    model=mapping.model,
                    spec=mapping.spec,
                    evidence=mapping.evidence,
                    offer=offer,
                    color=mapping.color,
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
        observed_at=batch.observed_at,
        synthetic=synthetic,
        unmapped_variants=tuple(unmapped_variants),
    )
