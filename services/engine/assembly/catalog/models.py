from typing import Annotated, Literal, Self

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    StringConstraints,
    model_validator,
)

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=140)]
TitleText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)]
Positive = Annotated[int, Field(gt=0, le=1_000_000)]
Quantity = Annotated[int, Field(ge=0, le=1_000_000)]
Money = Annotated[int, Field(ge=0, le=10**12)]
Currency = Annotated[str, Field(pattern=r"^[A-Z]{3}$")]
MemoryType = Literal["DDR3", "DDR4", "DDR5"]
Category = Literal["cpu", "motherboard", "memory", "gpu", "storage", "psu", "case", "cooler"]


class Record(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)


class Source(Record):
    kind: Literal["manufacturer", "merchant", "test_fixture"]
    reference: Name
    url: HttpUrl | None = None
    checked_at: AwareDatetime

    @model_validator(mode="after")
    def manufacturer_url_required(self) -> Self:
        if self.kind == "manufacturer" and self.url is None:
            raise ValueError("Manufacturer evidence requires a source URL")
        return self


class Cpu(Record):
    kind: Literal["cpu"] = "cpu"
    socket: Name | None = None
    family: Name | None = None
    chipsets: tuple[Name, ...] | None = None
    memory_type: MemoryType | None = None
    max_memory_gb: Positive | None = None
    design_load_w: Positive | None = None


class FirmwareQualification(Record):
    cpu_manufacturer: Name
    cpu_model: Name
    bios: Name
    supported: bool
    evidence: Source


class StoragePort(Record):
    interface: Name
    form_factor: Name
    usable_with_primary_gpu: bool | None = None


class Board(Record):
    kind: Literal["motherboard"] = "motherboard"
    socket: Name | None = None
    chipset: Name | None = None
    cpu_families: tuple[Name, ...] | None = None
    installed_bios: Name | None = None
    firmware: tuple[FirmwareQualification, ...] | None = None
    memory_type: MemoryType | None = None
    memory_module_type: Name | None = None
    max_memory_gb: Positive | None = None
    memory_slots: Positive | None = None
    wifi: bool | None = None
    form_factor: Name | None = None
    storage_ports: tuple[StoragePort, ...] | None = None
    power_connectors: dict[Name, Positive] | None = None

    @model_validator(mode="after")
    def unique_firmware_evidence(self) -> Self:
        entries = self.firmware or ()
        if len({(entry.cpu_manufacturer, entry.cpu_model, entry.bios) for entry in entries}) != len(
            entries
        ):
            raise ValueError("Provide one determination per CPU and BIOS version")
        return self


class Memory(Record):
    kind: Literal["memory"] = "memory"
    memory_type: MemoryType | None = None
    module_type: Name | None = None
    modules: Positive | None = None
    gb_per_module: Positive | None = None
    height_mm: Positive | None = None

    @property
    def capacity_gb(self) -> int | None:
        if self.modules is None or self.gb_per_module is None:
            return None
        return self.modules * self.gb_per_module


class Gpu(Record):
    kind: Literal["gpu"] = "gpu"
    length_mm: Positive | None = None
    # Round the occupied slot count upward during evidence normalization.
    occupied_slots: Positive | None = None
    design_load_w: Positive | None = None
    power_connectors: dict[Name, Positive] | None = None


class Storage(Record):
    power_source: Literal["board", "external"] | None = None
    kind: Literal["storage"] = "storage"
    interface: Name | None = None
    form_factor: Name | None = None
    capacity_gb: Positive | None = None


class Psu(Record):
    kind: Literal["psu"] = "psu"
    form_factor: Name | None = None
    continuous_w: Positive | None = None
    connectors: dict[Name, Positive] | None = None


class Case(Record):
    kind: Literal["case"] = "case"
    board_form_factors: tuple[Name, ...] | None = None
    psu_form_factors: tuple[Name, ...] | None = None
    gpu_length_mm: Positive | None = None
    gpu_slots: Positive | None = None
    cooler_height_mm: Positive | None = None


class Cooler(Record):
    kind: Literal["cooler"] = "cooler"
    cooling: Literal["air", "liquid"] | None = None
    sockets: tuple[Name, ...] | None = None
    height_mm: Positive | None = None
    ram_clearance_mm: Positive | None = None


Spec = Annotated[
    Cpu | Board | Memory | Gpu | Storage | Psu | Case | Cooler, Field(discriminator="kind")
]


class Offer(Record):
    shop: Name
    product_gid: Annotated[str, Field(pattern=r"^gid://shopify/Product/[1-9][0-9]*$")]
    variant_gid: Annotated[str, Field(pattern=r"^gid://shopify/ProductVariant/[1-9][0-9]*$")]
    price_minor: Money | None
    currency: Currency
    available: bool | None
    synced_at: AwareDatetime
    title: TitleText | None = None
    variant_title: TitleText | None = None
    handle: Name | None = None
    online_store_url: HttpUrl | None = None
    image_url: HttpUrl | None = None
    image_alt: Annotated[str, StringConstraints(strip_whitespace=True, max_length=240)] | None = (
        None
    )
    inventory_quantity: int | None = Field(default=None, ge=-1_000_000, le=1_000_000)


class Part(Record):
    schema_version: Literal["1"] = "1"
    id: Name
    manufacturer: Name
    model: Name
    spec: Spec
    evidence: Annotated[tuple[Source, ...], Field(min_length=1)]
    offer: Offer | None = None
    color: Name | None = None

    @property
    def completeness(self) -> str:
        facts = self.spec.model_dump(exclude={"kind"})
        if all(value is None for value in facts.values()):
            return "missing"
        return "partial" if any(value is None for value in facts.values()) else "present"

    @property
    def evidence_classification(self) -> Literal["synthetic", "merchant", "manufacturer"]:
        sources = list(self.evidence)
        if isinstance(self.spec, Board) and self.spec.firmware:
            sources.extend(row.evidence for row in self.spec.firmware)
        if any(source.kind == "test_fixture" for source in sources):
            return "synthetic"
        if any(source.kind == "merchant" for source in sources):
            return "merchant"
        return "manufacturer"
