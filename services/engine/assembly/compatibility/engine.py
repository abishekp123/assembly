from assembly.catalog.models import Category, Part
from assembly.compatibility.checks import decide, fits, skip
from assembly.compatibility.desktop import desktop_checks
from assembly.compatibility.models import Build, Check, Report, Requirements
from assembly.compatibility.platform import platform_checks


def commerce(part: Part, category: Category, req: Requirements) -> tuple[list[Check], int | None]:
    prefix = f"offer.{category}"
    if req.owned.get(category) == part.id:
        return [skip(prefix, "Customer-owned component; omitted from the purchase total.")], 0
    offer = part.offer
    if offer is None:
        return [decide(prefix, None, "A merchant variant offer is required.")], None
    checks = [
        decide(
            f"{prefix}.shop", offer.shop == req.shop, "Offer must belong to the requested shop."
        ),
        decide(
            f"{prefix}.currency",
            offer.currency == req.currency,
            f"Offer currency {offer.currency}.",
        ),
        decide(f"{prefix}.stock", offer.available, "Availability at the catalog snapshot."),
        decide(
            f"{prefix}.price",
            True if offer.price_minor is not None else None,
            f"Price in minor units: {offer.price_minor}.",
        ),
    ]
    price = offer.price_minor if (offer.shop, offer.currency) == (req.shop, req.currency) else None
    return checks, price


def evaluate(build: Build) -> Report:
    parts = {part.spec.kind: part for part in build.parts}
    req = build.requirements
    checks = []
    prices: list[int | None] = []
    for category in build.categories:
        part = parts.get(category)
        if part is None:
            checks.append(decide(f"slot.{category}", False, "Required component missing."))
            prices.append(None)
            continue
        for label, selections in (("locked", req.locked), ("owned", req.owned)):
            if category in selections:
                checks.append(
                    decide(
                        f"{label}.{category}",
                        selections[category] == part.id,
                        f"Required {selections[category]!r}, selected {part.id!r}.",
                    )
                )
        if req.excluded_ids:
            checks.append(
                decide(
                    f"allowed.{category}",
                    part.id not in req.excluded_ids,
                    f"Checked {part.id!r} against exclusions.",
                )
            )
        commercial, price = commerce(part, category, req)
        checks.extend(commercial)
        prices.append(price)

    total = None if None in prices else sum(p for p in prices if p is not None)
    if req.budget_minor is not None:
        checks.append(fits("requirement.budget_minor", total, req.budget_minor))
    checks.extend(platform_checks(parts, req))
    if build.profile == "desktop-air-v1":
        checks.extend(desktop_checks(parts, req))
    outcomes = {c.outcome for c in checks}
    return Report(
        profile=build.profile,
        checks=tuple(checks),
        total_minor=total,
        currency=req.currency,
        status="incompatible"
        if "incompatible" in outcomes
        else "unknown"
        if "unknown" in outcomes
        else "compatible",
    )
