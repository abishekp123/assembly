"""Run from the engine root with python -m benchmarks.solver."""

import argparse
import json
import platform
import random
import statistics
import sys
from collections import Counter
from math import ceil
from pathlib import Path
from time import perf_counter

import ortools

from assembly.compatibility.engine import evaluate
from assembly.compatibility.models import DESKTOP, Build
from assembly.optimization.models import Search
from assembly.optimization.reference import enumerate_ranked
from assembly.optimization.solver import optimize

FIXTURE = Path(__file__).resolve().parents[1] / "tests/fixtures/desktop-synthetic.json"


def catalog(size: int, seed: int) -> Search:
    rng = random.Random(seed)
    original = json.loads(FIXTURE.read_bytes())
    candidates = []
    for i in range(size):
        # Decode independent records so mutations cannot affect the template or earlier variants.
        part = json.loads(json.dumps(original["parts"][i % 8]))
        part["id"] = f"bench-{i}"
        part["offer"].update(
            variant_gid=f"gid://shopify/ProductVariant/{i + 1}",
            price_minor=rng.randrange(6000, 14001),
        )
        if i >= 8 and part["spec"]["kind"] == "gpu":
            part["spec"]["length_mm"] = rng.choice((295, 300, 305))
            part["spec"]["design_load_w"] = rng.choice((180, 200, 220))
        candidates.append(part)
    return Search.model_validate_json(
        json.dumps(
            dict(
                profile=original["profile"],
                requirements=original["requirements"] | {"budget_minor": 110000},
                catalog=candidates,
                time_limit_s=10,
            )
        )
    )


def baselines(request: Search, seed: int) -> dict[str, int | None]:
    pools = [[p for p in request.catalog if p.spec.kind == kind] for kind in DESKTOP]
    greedy = tuple(min(pool, key=lambda p: p.offer.price_minor) for pool in pools)

    def price(parts):
        report = evaluate(
            Build(profile=request.profile, requirements=request.requirements, parts=parts)
        )
        return report.total_minor if report.status == "compatible" else None

    rng = random.Random(seed)
    random_price = None
    for _ in range(100):
        random_price = price(tuple(rng.choice(pool) for pool in pools))
        if random_price is not None:
            break
    return {"cheapest_individual": price(greedy), "random_first_compatible": random_price}


def run(sizes: list[int], repeats: int, seed: int) -> dict[str, object]:
    result = []
    for size in sizes:
        rows = []
        for i in range(repeats):
            request = catalog(size, seed + i)
            start = perf_counter()
            solved = optimize(request)
            elapsed = perf_counter() - start
            price = solved.solutions[0].verification.total_minor if solved.solutions else None
            row = {
                "seed": seed + i,
                "ms": round(elapsed * 1000, 3),
                "status": solved.search_status,
                "cost_minor": price,
                **baselines(request, seed + i),
            }
            if size <= 16:
                oracle = enumerate_ranked(request)
                row["oracle_cost_minor"] = oracle[0][1] if oracle else None
                if price != row["oracle_cost_minor"]:
                    raise RuntimeError("CP-SAT disagreed with exhaustive search")
            rows.append(row)
        samples = sorted(r["ms"] for r in rows)
        result.append(
            {
                "variants": size,
                "runs": rows,
                "p50_ms": statistics.median(samples),
                "p95_ms": samples[ceil(0.95 * len(samples)) - 1],
                "p99_ms": samples[ceil(0.99 * len(samples)) - 1],
                "statuses": dict(Counter(r["status"] for r in rows)),
            }
        )
    return {
        "fixture": "desktop-synthetic-v1",
        "python": sys.version.split()[0],
        "ortools": ortools.__version__,
        "platform": platform.platform(),
        "seed": seed,
        "repeats": repeats,
        "results": result,
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sizes", nargs="+", type=int, default=[16, 100, 500])
    parser.add_argument("--repeats", type=int, default=7)
    parser.add_argument("--seed", type=int, default=731)
    args = parser.parse_args()
    if not args.repeats > 0 or not all(8 <= n <= 512 for n in args.sizes):
        parser.error("positive repeats and catalog sizes between 8 and 512 required")
    print(json.dumps(run(args.sizes, args.repeats, args.seed), indent=2))
