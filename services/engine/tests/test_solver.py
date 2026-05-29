import json
from pathlib import Path

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from assembly.optimization.models import Search
from assembly.optimization.reference import enumerate_ranked
from assembly.optimization.solver import optimize

FIXTURE = (Path(__file__).parent / "fixtures/desktop-synthetic.json").read_text()


def search(**changes: object) -> Search:
    data = json.loads(FIXTURE)
    data["catalog"] = data.pop("parts")
    data.update(changes)
    return Search.model_validate_json(json.dumps(data))


def alternate(kind: str, price: int, index: int, **facts: object) -> dict[str, object]:
    data = json.loads(FIXTURE)
    part = next(p for p in data["parts"] if p["spec"]["kind"] == kind)
    part["id"] = f"{kind}-alt-{index}"
    part["offer"].update(price_minor=price, variant_gid=f"gid://shopify/ProductVariant/{index}")
    part["spec"].update(facts)
    return part


def test_distinct_ranked_builds_match_oracle() -> None:
    data = json.loads(FIXTURE)
    data["parts"].extend([alternate("gpu", 8000, 50), alternate("gpu", 7000, 51)])
    request = search(
        catalog=data["parts"],
        preferred_ids=["gpu-alt-50"],
        strategy="preferences_then_price",
        limit=3,
    )
    result = optimize(request)
    expected = enumerate_ranked(request)
    assert result.search_status == "optimal"
    assert result.termination == "limit_reached"
    assert [s.part_ids for s in result.solutions] == [row[2] for row in expected]
    assert result.solutions[0].verification.total_minor == 78000
    assert all(s.verification.status == "compatible" for s in result.solutions)


def test_timeout_is_not_infeasibility() -> None:
    result = optimize(search(time_limit_s=0))
    assert (result.search_status, result.termination, result.solutions) == (
        "unknown",
        "time_limit",
        (),
    )


def test_exhaustion_retains_previous_solution() -> None:
    result = optimize(search(limit=3))
    assert result.search_status == "infeasible"
    assert result.termination == "exhausted"
    assert len(result.solutions) == 1
    assert result.solutions[0].status == "optimal"


@pytest.mark.parametrize(
    ("kind", "change"),
    [
        ("gpu", {"design_load_w": 201}),
        ("cpu", {"design_load_w": None}),
        ("gpu", {"power_connectors": {"EPS8": 1}}),
        ("psu", {"connectors": None}),
        ("memory", {"modules": 5}),
        ("motherboard", {"installed_bios": None}),
        ("storage", {"power_source": "external"}),
    ],
)
def test_impossible_or_unverified_catalog_is_exhausted(
    kind: str, change: dict[str, object]
) -> None:
    data = json.loads(FIXTURE)
    next(p for p in data["parts"] if p["spec"]["kind"] == kind)["spec"].update(change)
    request = search(catalog=data["parts"])
    assert enumerate_ranked(request) == []
    result = optimize(request)
    assert result.search_status == "infeasible"
    assert not result.solutions


def test_foreign_unavailable_owned_locked_and_excluded_parts() -> None:
    data = json.loads(FIXTURE)
    foreign = alternate("gpu", 1, 70)
    unavailable = alternate("gpu", 1, 71)
    excluded = alternate("gpu", 1, 72)
    foreign["offer"]["shop"] = "another-shop"
    unavailable["offer"]["available"] = False
    data["parts"].extend([foreign, unavailable, excluded])
    data["parts"][0]["offer"] = None
    data["requirements"].update(
        owned={"cpu": "cpu-1"}, locked={"psu": "psu-1"}, excluded_ids=["gpu-alt-72"]
    )
    request = search(catalog=data["parts"], requirements=data["requirements"])
    result = optimize(request)
    assert result.solutions[0].part_ids == enumerate_ranked(request)[0][2]
    assert result.solutions[0].verification.total_minor == 70000


@given(
    st.lists(
        st.tuples(st.integers(0, 30000), st.integers(295, 305), st.integers(190, 210)),
        min_size=1,
        max_size=4,
    ),
    st.integers(65000, 105000),
)
@settings(max_examples=45, deadline=None)
def test_cp_sat_agrees_with_exhaustive_search(
    options: list[tuple[int, int, int]], budget: int
) -> None:
    data = json.loads(FIXTURE)
    data["requirements"]["budget_minor"] = budget
    for i, (price, length, load) in enumerate(options, 100):
        data["parts"].append(alternate("gpu", price, i, length_mm=length, design_load_w=load))
    data["parts"].append(alternate("psu", 12000, 90, continuous_w=600))
    request = search(catalog=data["parts"], requirements=data["requirements"])
    result = optimize(request)
    expected = enumerate_ranked(request)
    assert bool(result.solutions) == bool(expected)
    if expected:
        assert result.search_status == "optimal"
        assert result.solutions[0].verification.total_minor == expected[0][1]
    else:
        assert result.search_status == "infeasible"


def test_reference_bound_precedes_enumeration() -> None:
    with pytest.raises(ValueError, match="bound"):
        enumerate_ranked(search(), max_combinations=0)
