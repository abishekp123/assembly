from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BeforeValidator, Field

from assembly.api.configuration import wire_model
from assembly.api.deps import Database, authorize
from assembly.catalog.models import Board, Name, Record
from assembly.catalog.sync import Import, Shop, VariantGid, normalize
from assembly.persistence import catalog

router = APIRouter(prefix="/internal/shops/{shop}/catalog", dependencies=[Depends(authorize)])


class OverrideRequest(Record):
    variant_gid: VariantGid
    excluded: bool = False
    installed_bios: Name | None = None
    attestation_note: Annotated[str, Field(max_length=140)] | None = None


@router.get("")
def summary(shop: Shop, db: Database) -> dict[str, object]:
    return catalog.status(db, shop)


@router.get("/items")
def items(shop: Shop, db: Database) -> dict[str, object]:
    try:
        loaded = catalog.load_catalog(db, shop)
    except catalog.CatalogUnavailable:
        return {
            "state": "empty",
            "parts": [],
            "unmapped_variants": [],
            "rejected": [],
        }

    serialized_parts = []
    for raw_part in loaded.catalog.parts:
        override = loaded.overrides.get(raw_part.id)
        effective = catalog.apply_override(raw_part, override)
        board = effective.spec if isinstance(effective.spec, Board) else None
        serialized_parts.append(
            {
                "id": effective.id,
                "category": effective.spec.kind,
                "manufacturer": effective.manufacturer,
                "model": effective.model,
                "color": effective.color,
                "price_minor": effective.offer.price_minor if effective.offer else None,
                "currency": (
                    effective.offer.currency if effective.offer else loaded.catalog.currency
                ),
                "available": effective.offer.available if effective.offer else False,
                "title": effective.offer.title if effective.offer else None,
                "variant_title": effective.offer.variant_title if effective.offer else None,
                "handle": effective.offer.handle if effective.offer else None,
                "online_store_url": (
                    str(effective.offer.online_store_url)
                    if effective.offer and effective.offer.online_store_url
                    else None
                ),
                "image_url": (
                    str(effective.offer.image_url)
                    if effective.offer and effective.offer.image_url
                    else None
                ),
                "inventory_quantity": (
                    effective.offer.inventory_quantity if effective.offer else None
                ),
                "completeness": effective.completeness,
                "evidence_classification": effective.evidence_classification,
                "installed_bios": board.installed_bios if board else None,
                "documented_firmware_count": len(board.firmware or ()) if board else 0,
                "excluded": override.excluded if override else False,
                "attested_bios": override.installed_bios if override else None,
                "attestation_note": override.attestation_note if override else None,
            }
        )

    return {
        "state": "stale" if loaded.dirty else "published",
        "updated_at": loaded.updated_at,
        "observed_at": loaded.observed_at,
        "currency": loaded.catalog.currency,
        "scanned": loaded.catalog.scanned,
        "mapped": len(loaded.catalog.parts),
        "unmapped": loaded.catalog.unmapped,
        "synthetic": loaded.catalog.synthetic,
        "parts": serialized_parts,
        "unmapped_variants": [v.model_dump(mode="json") for v in loaded.catalog.unmapped_variants],
        "rejected": list(loaded.catalog.rejected),
    }


@router.post("/overrides")
def set_override(
    shop: Shop,
    body: Annotated[OverrideRequest, BeforeValidator(wire_model(OverrideRequest))],
    db: Database,
) -> dict[str, object]:
    saved = catalog.upsert_override(
        db,
        shop,
        variant_gid=body.variant_gid,
        excluded=body.excluded,
        installed_bios=body.installed_bios,
        attestation_note=body.attestation_note,
    )
    return {
        "variant_gid": saved.variant_gid,
        "excluded": saved.excluded,
        "installed_bios": saved.installed_bios,
        "attestation_note": saved.attestation_note,
        "attested_at": saved.attested_at,
        "status": catalog.status(db, shop),
    }


@router.post("/begin")
def begin(shop: Shop, db: Database) -> dict[str, str]:
    return {"ticket": catalog.begin(db, shop)}


@router.post("/publish")
def publish(
    request: Request,
    shop: Shop,
    batch: Annotated[Import, BeforeValidator(wire_model(Import))],
    db: Database,
) -> dict[str, object]:
    try:
        allow_synthetic = bool(getattr(request.app.state, "allow_synthetic", False))
        snapshot = normalize(shop, batch, allow_synthetic=allow_synthetic)
        catalog.publish(db, shop, batch.ticket, snapshot)
    except catalog.Superseded as exc:
        raise HTTPException(
            409, "Catalog changed during reconciliation. Retry the full import."
        ) from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return catalog.status(db, shop)


@router.post("/invalidate")
def invalidate(
    shop: Shop,
    db: Database,
    event_id: Annotated[str, Header(min_length=1, max_length=180)],
    x_shopify_topic: Annotated[str | None, Header(max_length=120)] = None,
    x_shopify_triggered_at: Annotated[str | None, Header(max_length=64)] = None,
) -> dict[str, bool]:
    parsed_triggered: datetime | None = None
    if x_shopify_triggered_at:
        try:
            parsed = datetime.fromisoformat(x_shopify_triggered_at)
            if parsed.tzinfo is not None:
                parsed_triggered = parsed
        except ValueError:
            parsed_triggered = None
    catalog.invalidate(
        db,
        shop,
        event_id,
        topic=x_shopify_topic,
        triggered_at=parsed_triggered,
    )
    return {"acknowledged": True}


@router.delete("")
def remove(shop: Shop, db: Database) -> dict[str, bool]:
    catalog.remove(db, shop)
    return {"removed": True}
