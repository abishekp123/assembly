from collections import defaultdict
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Annotated

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BeforeValidator, Field, ValidationError

from assembly.api.configuration import wire_model
from assembly.api.deps import Database, authorize
from assembly.catalog.models import Category, Money, Name, Part, Positive, Record, TitleText
from assembly.catalog.sync import Shop, VariantGid
from assembly.compatibility.engine import evaluate
from assembly.compatibility.explain import BuildExplanation, explain_report
from assembly.compatibility.models import DESKTOP, PLATFORM, Build, Profile, Requirements
from assembly.intent.models import Interpretation, Prompt, SupportedCurrency
from assembly.intent.provider import OpenAIExtractor, ProviderSettings, interpret
from assembly.optimization.models import Search, Solution, Strategy
from assembly.optimization.solver import optimize
from assembly.persistence import catalog

router = APIRouter(prefix="/internal/shops/{shop}", dependencies=[Depends(authorize)])


class ConfigureRequest(Record):
    profile: Profile = "desktop-air-v1"
    budget_minor: Money | None = None
    min_memory_gb: Positive | None = None
    min_storage_gb: Positive | None = None
    require_wifi: bool = False
    locked: dict[Category, Name] = Field(default_factory=dict)
    owned: dict[Category, Name] = Field(default_factory=dict)
    preferred_ids: tuple[Name, ...] = ()
    excluded_ids: tuple[Name, ...] = ()
    excluded_manufacturers: tuple[Name, ...] = ()
    preferred_manufacturers: tuple[Name, ...] = ()
    prefer_color: Name | None = None
    strategy: Strategy = "lowest_price"
    limit: int = Field(default=3, ge=1, le=3)
    time_limit_s: float = Field(default=5.0, ge=0, le=30, allow_inf_nan=False)


class LiveOfferObservation(Record):
    variant_gid: VariantGid
    price: Annotated[str, Field(pattern=r"^(0|[1-9][0-9]{0,9})(\.[0-9]{1,2})?$")]
    available: bool
    title: TitleText | None = None
    variant_title: TitleText | None = None
    inventory_quantity: int | None = Field(default=None, ge=-1_000_000, le=1_000_000)


class CartValidateRequest(Record):
    profile: Profile = "desktop-air-v1"
    variant_gids: tuple[VariantGid, ...] = Field(min_length=1, max_length=8)
    budget_minor: Money | None = None
    min_memory_gb: Positive | None = None
    min_storage_gb: Positive | None = None
    require_wifi: bool = False
    locked: dict[Category, Name] = Field(default_factory=dict)
    owned: dict[Category, Name] = Field(default_factory=dict)
    excluded_ids: tuple[Name, ...] = ()
    excluded_manufacturers: tuple[Name, ...] = ()
    expected_catalog_updated_at: datetime | None = None
    expected_prices: dict[VariantGid, Money] = Field(default_factory=dict)
    live_currency: SupportedCurrency
    live_offers: tuple[LiveOfferObservation, ...] = Field(max_length=16)


def _serialize_part(part: Part) -> dict[str, object]:
    offer = part.offer
    return {
        "id": part.id,
        "category": part.spec.kind,
        "manufacturer": part.manufacturer,
        "model": part.model,
        "color": part.color,
        "completeness": part.completeness,
        "evidence_classification": part.evidence_classification,
        "spec": part.spec.model_dump(mode="json"),
        "evidence": [e.model_dump(mode="json") for e in part.evidence],
        "offer": (
            {
                "variant_gid": offer.variant_gid,
                "product_gid": offer.product_gid,
                "price_minor": offer.price_minor,
                "currency": offer.currency,
                "available": offer.available,
                "title": offer.title,
                "variant_title": offer.variant_title,
                "handle": offer.handle,
                "online_store_url": str(offer.online_store_url) if offer.online_store_url else None,
                "image_url": str(offer.image_url) if offer.image_url else None,
                "image_alt": offer.image_alt,
                "inventory_quantity": offer.inventory_quantity,
            }
            if offer
            else None
        ),
    }


def _serialize_explanation(exp: BuildExplanation) -> dict[str, object]:
    return {
        "summary": exp.summary,
        "bios_status": exp.bios_status,
        "bios_detail": exp.bios_detail,
        "passed_checks": list(exp.passed_checks),
        "attention_checks": list(exp.attention_checks),
        "evidence_disclosures": list(exp.evidence_disclosures),
        "scope_disclosures": list(exp.scope_disclosures),
    }


def _serialize_solution(
    sol: Solution, by_id: dict[str, Part], req: Requirements
) -> dict[str, object]:
    selected_parts = tuple(by_id[pid] for pid in sol.part_ids)
    exp = explain_report(selected_parts, req, sol.verification)
    return {
        "status": sol.status,
        "preference_matches": sol.preference_matches,
        "part_ids": list(sol.part_ids),
        "parts": [_serialize_part(p) for p in selected_parts],
        "verification": sol.verification.model_dump(mode="json"),
        "explanation": _serialize_explanation(exp),
    }


@router.post("/intent")
def shop_intent(request: Request, shop: Shop, prompt: Prompt) -> Interpretation:
    api_key: str | None = getattr(request.app.state, "openai_api_key", None)
    model: str | None = getattr(request.app.state, "openai_model", None)
    if api_key and model:
        with httpx.Client(trust_env=False) as client:
            extractor = OpenAIExtractor(ProviderSettings(api_key=api_key, model=model), client)
            return interpret(prompt, extractor)
    return interpret(prompt, None)


def current_catalog(request: Request, shop: Shop, db: Database) -> catalog.LoadedCatalog:
    try:
        loaded = catalog.load_catalog(db, shop)
    except catalog.CatalogUnavailable as exc:
        raise HTTPException(409, "No catalog snapshot published for this shop") from exc
    if (
        loaded.dirty
        or loaded.observed_at is None
        or (datetime.now(UTC) - loaded.observed_at > timedelta(minutes=30))
    ):
        raise HTTPException(409, "Catalog is stale. Reconcile the shop before configuring a build.")
    if loaded.catalog.synthetic and request.app.state.synthetic_shop != shop:
        raise HTTPException(409, "Reconcile under the current synthetic inventory policy.")
    return loaded


@router.post("/configure")
def shop_configure(
    request: Request,
    shop: Shop,
    body: Annotated[ConfigureRequest, BeforeValidator(wire_model(ConfigureRequest))],
    db: Database,
) -> dict[str, object]:
    loaded = current_catalog(request, shop, db)

    effective_parts = tuple(
        catalog.apply_override(part, loaded.overrides.get(part.id)) for part in loaded.catalog.parts
    )
    by_id = {part.id: part for part in effective_parts}

    excluded_brands = {m.lower() for m in body.excluded_manufacturers}
    preferred_brands = {m.lower() for m in body.preferred_manufacturers}
    preferred_color = body.prefer_color.lower() if body.prefer_color else None

    excluded_ids: set[str] = set(body.excluded_ids)
    preferred_ids: set[str] = set(body.preferred_ids)
    for part in effective_parts:
        override = loaded.overrides.get(part.id)
        if override and override.excluded:
            excluded_ids.add(part.id)
        if part.manufacturer.lower() in excluded_brands:
            excluded_ids.add(part.id)
        if part.manufacturer.lower() in preferred_brands:
            preferred_ids.add(part.id)
        if preferred_color and part.color and part.color.lower() == preferred_color:
            preferred_ids.add(part.id)

    requirements = Requirements(
        shop=shop,
        currency=loaded.catalog.currency,
        budget_minor=body.budget_minor,
        min_memory_gb=body.min_memory_gb,
        min_storage_gb=body.min_storage_gb,
        require_wifi=body.require_wifi,
        locked=body.locked,
        owned=body.owned,
        excluded_ids=tuple(sorted(excluded_ids)),
    )
    strategy = (
        "preferences_then_price"
        if (
            preferred_ids
            and body.strategy == "lowest_price"
            and (preferred_brands or preferred_color)
        )
        else body.strategy
    )

    try:
        search = Search(
            profile=body.profile,
            requirements=requirements,
            catalog=effective_parts,
            strategy=strategy,
            preferred_ids=frozenset(preferred_ids),
            limit=body.limit,
            time_limit_s=body.time_limit_s,
        )
    except ValidationError as exc:
        raise HTTPException(422, "Requirements do not match the selected profile") from exc
    result = optimize(search)

    categories = PLATFORM if body.profile == "platform-v1" else DESKTOP
    options_by_category: dict[str, list[dict[str, object]]] = defaultdict(list)
    for part in effective_parts:
        if part.spec.kind in categories and part.id not in excluded_ids:
            options_by_category[part.spec.kind].append(_serialize_part(part))

    overall_status = (
        result.solutions[0].status
        if result.solutions
        else ("infeasible" if result.search_status == "infeasible" else result.search_status)
    )

    gaps = []
    if not result.solutions and result.search_status == "infeasible":
        pinned = tuple(
            part for part in effective_parts if body.locked.get(part.spec.kind) == part.id
        )
        partial = evaluate(Build(profile=body.profile, requirements=requirements, parts=pinned))
        gaps = [
            check
            for check in partial.checks
            if check.outcome == "unknown" and not check.code.startswith("requirement.budget")
        ]
        if gaps and all(
            c.outcome != "incompatible" or c.code.startswith("slot.") for c in partial.checks
        ):
            # Infeasibility of the verified model does not settle physical compatibility.
            overall_status = "unknown"

    return {
        "shop": shop,
        "verification_gaps": [c.model_dump(mode="json") for c in gaps],
        "catalog_state": "stale" if loaded.dirty else "published",
        "currency": loaded.catalog.currency,
        "updated_at": loaded.updated_at,
        "observed_at": loaded.observed_at,
        "status": overall_status,
        "search_status": result.search_status,
        "termination": result.termination,
        "solutions": [_serialize_solution(sol, by_id, requirements) for sol in result.solutions],
        "catalog_options": {cat: options_by_category.get(cat, []) for cat in categories},
    }


@router.post("/cart/validate")
def shop_cart_validate(
    request: Request,
    shop: Shop,
    body: Annotated[CartValidateRequest, BeforeValidator(wire_model(CartValidateRequest))],
    db: Database,
) -> dict[str, object]:
    loaded = current_catalog(request, shop, db)

    invalidation = None
    if (
        body.expected_catalog_updated_at is not None
        and body.expected_catalog_updated_at != loaded.updated_at
    ):
        invalidation = "The catalog changed since this build was generated. Generate a new build."
    elif body.live_currency != loaded.catalog.currency:
        invalidation = (
            f"Currency mismatch: catalog uses {loaded.catalog.currency}, "
            f"storefront reported {body.live_currency}."
        )
    if invalidation:
        return {
            "valid": False,
            "catalog_stale": loaded.dirty,
            "price_changed": False,
            "availability_changed": False,
            "changes": [invalidation],
            "total_minor": None,
            "currency": loaded.catalog.currency,
            "lines": [],
            "report": None,
            "explanation": None,
        }

    effective_parts = {
        part.id: catalog.apply_override(part, loaded.overrides.get(part.id))
        for part in loaded.catalog.parts
    }
    live_by_gid = {obs.variant_gid: obs for obs in body.live_offers}

    excluded_ids: set[str] = set(body.excluded_ids)
    for gid, ov in loaded.overrides.items():
        if ov.excluded:
            excluded_ids.add(gid)

    excluded_brands = {m.lower() for m in body.excluded_manufacturers}
    excluded_ids.update(
        part.id for part in effective_parts.values() if part.manufacturer.lower() in excluded_brands
    )

    requirements = Requirements(
        shop=shop,
        currency=loaded.catalog.currency,
        budget_minor=body.budget_minor,
        min_memory_gb=body.min_memory_gb,
        min_storage_gb=body.min_storage_gb,
        require_wifi=body.require_wifi,
        locked=body.locked,
        owned=body.owned,
        excluded_ids=tuple(sorted(excluded_ids)),
    )

    changes: list[str] = []
    price_changed = False
    availability_changed = False
    updated_parts: list[Part] = []
    lines: list[dict[str, object]] = []
    owned_gids = set(body.owned.values())

    for gid in body.variant_gids:
        part = effective_parts.get(gid)
        if part is None or part.offer is None:
            changes.append(f"Variant {gid} is not in the shop's synchronized catalog.")
            continue
        if gid in owned_gids:
            updated_parts.append(part)
            continue
        live = live_by_gid.get(gid)
        if live is None:
            availability_changed = True
            changes.append(f"{part.model} ({gid}) is no longer present in Shopify.")
            updated_part = part.model_copy(
                update={"offer": part.offer.model_copy(update={"available": False})}
            )
            updated_parts.append(updated_part)
            continue
        live_price_minor = int(Decimal(live.price) * 100)
        expected_price = body.expected_prices.get(gid, part.offer.price_minor)
        if expected_price is not None and live_price_minor != expected_price:
            price_changed = True
            changes.append(
                f"{part.model} price changed from {expected_price} to "
                f"{live_price_minor} {loaded.catalog.currency} minor units."
            )
        available = live.available
        if part.evidence_classification == "synthetic":
            available = (
                available and live.inventory_quantity is not None and live.inventory_quantity > 0
            )
        if not available:
            availability_changed = True
            changes.append(f"{part.model} is currently unavailable for purchase.")
        updated_offer = part.offer.model_copy(
            update={
                "price_minor": live_price_minor,
                "available": available,
                "title": live.title or part.offer.title,
                "variant_title": live.variant_title or part.offer.variant_title,
                "inventory_quantity": live.inventory_quantity,
            }
        )
        updated_part = part.model_copy(update={"offer": updated_offer})
        updated_parts.append(updated_part)
        numeric_id = gid.rsplit("/", 1)[-1]
        lines.append(
            {
                "variant_gid": gid,
                "variant_id": int(numeric_id),
                "quantity": 1,
                "category": part.spec.kind,
                "title": updated_offer.title or f"{part.manufacturer} {part.model}",
                "price_minor": live_price_minor,
                "available": available,
            }
        )

    if len(updated_parts) != len(body.variant_gids):
        return {
            "valid": False,
            "catalog_stale": loaded.dirty,
            "price_changed": price_changed,
            "availability_changed": availability_changed,
            "changes": changes,
            "total_minor": None,
            "currency": loaded.catalog.currency,
            "lines": [],
            "report": None,
            "explanation": None,
        }

    try:
        build = Build(
            profile=body.profile,
            requirements=requirements,
            parts=tuple(updated_parts),
        )
    except ValueError as exc:
        return {
            "valid": False,
            "catalog_stale": loaded.dirty,
            "price_changed": price_changed,
            "availability_changed": availability_changed,
            "changes": [*changes, str(exc)],
            "total_minor": None,
            "currency": loaded.catalog.currency,
            "lines": [],
            "report": None,
            "explanation": None,
        }

    report = evaluate(build)
    exp = explain_report(tuple(updated_parts), requirements, report)
    valid = report.status == "compatible"
    return {
        "valid": valid,
        "catalog_stale": loaded.dirty,
        "price_changed": price_changed,
        "availability_changed": availability_changed,
        "changes": changes,
        "total_minor": report.total_minor,
        "currency": report.currency,
        "lines": lines if valid else [],
        "report": report.model_dump(mode="json"),
        "explanation": _serialize_explanation(exp),
    }
