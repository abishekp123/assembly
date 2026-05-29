"""Exhaustive oracle for small fixture catalogs, independent of CP-SAT encoding."""

from itertools import product
from math import prod

from assembly.compatibility.engine import evaluate
from assembly.compatibility.models import DESKTOP, PLATFORM, Build
from assembly.optimization.models import Search


def enumerate_ranked(
    request: Search, max_combinations: int = 50000
) -> list[tuple[int, int, tuple[str, ...]]]:
    categories = PLATFORM if request.profile == "platform-v1" else DESKTOP
    pools = [[p for p in request.catalog if p.spec.kind == kind] for kind in categories]
    if prod(map(len, pools)) > max_combinations:
        raise ValueError("Exhaustive search exceeds the combination bound")
    rows = []
    for parts in product(*pools):
        report = evaluate(
            Build(profile=request.profile, requirements=request.requirements, parts=parts)
        )
        if report.status == "compatible":
            assert report.total_minor is not None
            ids = tuple(sorted(p.id for p in parts))
            score = (
                -len(request.preferred_ids.intersection(ids))
                if request.strategy == "preferences_then_price"
                else 0
            )
            rows.append((score, report.total_minor, ids))
    return sorted(rows)
