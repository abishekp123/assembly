from collections import defaultdict
from itertools import combinations, product
from time import monotonic

from ortools.sat.python import cp_model

from assembly.catalog.models import Board, Category, Cpu, Gpu, Part, Psu
from assembly.compatibility.desktop import desktop_checks
from assembly.compatibility.engine import commerce, evaluate
from assembly.compatibility.models import DESKTOP, PLATFORM, Build, Requirements
from assembly.compatibility.platform import platform_checks
from assembly.optimization.models import Result, Search, Solution

Variables = dict[str, cp_model.IntVar]
# At most eight offers, each priced at most 10^12 minor units.
PREFERENCE_UNIT = 8 * 10**12 + 1


def passes_local_rules(parts: tuple[Part, ...], request: Search) -> bool:
    selected = {p.spec.kind: p for p in parts}
    checks = list(platform_checks(selected, request.requirements))
    if request.profile == "desktop-air-v1":
        checks.extend(desktop_checks(selected, request.requirements))
    return all(c.outcome in {"compatible", "not_applicable"} for c in checks)


def eligible_price(part: Part, request: Search) -> int | None:
    req = request.requirements
    kind = part.spec.kind
    if part.id in req.excluded_ids or any(
        mapping.get(kind, part.id) != part.id for mapping in (req.locked, req.owned)
    ):
        return None
    checks, price = commerce(part, kind, req)
    if any(c.outcome in {"unknown", "incompatible"} for c in checks):
        return None
    return price if passes_local_rules((part,), request) else None


def constrain_power(
    model: cp_model.CpModel, variables: Variables, candidates: list[Part], req: Requirements
) -> None:
    watts: list[cp_model.LinearExpr] = []
    connectors: dict[str, list[cp_model.LinearExpr]] = defaultdict(list)
    for part in candidates:
        spec, x = part.spec, variables[part.id]
        if isinstance(spec, (Cpu, Gpu, Psu)):
            capacity = spec.continuous_w if isinstance(spec, Psu) else spec.design_load_w
            if capacity is None:
                model.add(x == 0)
            else:
                factor = 100 if isinstance(spec, Psu) else -(100 + req.headroom_percent)
                watts.append(x * (capacity * factor))
        if isinstance(spec, (Board, Gpu, Psu)):
            inventory = spec.connectors if isinstance(spec, Psu) else spec.power_connectors
            if inventory is None:
                model.add(x == 0)
            else:
                sign = 1 if isinstance(spec, Psu) else -1
                for connector, count in inventory.items():
                    connectors[connector].append(x * (count * sign))
    model.add(sum(watts) >= req.platform_allowance_w * (100 + req.headroom_percent))
    for terms in connectors.values():
        model.add(sum(terms) >= 0)


def optimize(request: Search) -> Result:
    deadline = monotonic() + request.time_limit_s
    model = cp_model.CpModel()
    variables: Variables = {}
    prices: dict[str, int] = {}
    by_category: dict[Category, list[Part]] = defaultdict(list)
    categories = PLATFORM if request.profile == "platform-v1" else DESKTOP
    candidates = []
    for part in sorted(request.catalog, key=lambda p: p.id):
        if part.spec.kind not in categories:
            continue
        price = eligible_price(part, request)
        if price is not None:
            variables[part.id] = model.new_bool_var(part.id)
            prices[part.id] = price
            candidates.append(part)
            by_category[part.spec.kind].append(part)

    for category in categories:
        model.add_exactly_one(variables[p.id] for p in by_category[category])
    for left, right in combinations(categories, 2):
        for a, b in product(by_category[left], by_category[right]):
            if monotonic() >= deadline:
                return Result(search_status="unknown", termination="time_limit", solutions=())
            if not passes_local_rules((a, b), request):
                model.add_at_most_one(variables[a.id], variables[b.id])
    if request.profile == "desktop-air-v1":
        constrain_power(model, variables, candidates, request.requirements)

    cost = sum(variables[key] * price for key, price in prices.items())
    if request.requirements.budget_minor is not None:
        model.add(cost <= request.requirements.budget_minor)
    preferred = sum(x for key, x in variables.items() if key in request.preferred_ids)
    model.minimize(
        cost - PREFERENCE_UNIT * preferred if request.strategy == "preferences_then_price" else cost
    )
    solver = cp_model.CpSolver()
    solver.parameters.num_search_workers = 1
    solver.parameters.random_seed = 0
    answers: list[Solution] = []
    while len(answers) < request.limit:
        remaining = deadline - monotonic()
        if remaining <= 0:
            return Result(
                search_status="unknown", termination="time_limit", solutions=tuple(answers)
            )
        solver.parameters.max_time_in_seconds = remaining
        status = solver.solve(model)
        if status == cp_model.INFEASIBLE:
            return Result(
                search_status="infeasible", termination="exhausted", solutions=tuple(answers)
            )
        if status == cp_model.UNKNOWN:
            return Result(
                search_status="unknown", termination="time_limit", solutions=tuple(answers)
            )
        if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            raise RuntimeError(f"Invalid optimization model: {solver.status_name(status)}")
        parts = tuple(p for p in candidates if solver.value(variables[p.id]))
        report = evaluate(
            Build(profile=request.profile, requirements=request.requirements, parts=parts)
        )
        if report.status != "compatible":
            raise RuntimeError("Independent validation rejected the solver assignment")
        ids = tuple(p.id for p in parts)
        answers.append(
            Solution(
                part_ids=ids,
                verification=report,
                preference_matches=len(request.preferred_ids.intersection(ids)),
                status="optimal" if status == cp_model.OPTIMAL else "feasible",
            )
        )
        if status == cp_model.FEASIBLE:
            return Result(
                search_status="feasible", termination="time_limit", solutions=tuple(answers)
            )
        model.add(sum(variables[key] for key in ids) <= len(ids) - 1)
    return Result(search_status="optimal", termination="limit_reached", solutions=tuple(answers))
