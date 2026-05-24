import json
from pathlib import Path

import pytest
from hypothesis import given
from hypothesis import strategies as st
from pydantic import ValidationError

from assembly.compatibility.engine import evaluate
from assembly.compatibility.models import Build

FIXTURES = Path(__file__).parent / "fixtures"
DESKTOP = (FIXTURES / "desktop-synthetic.json").read_text()


def changed(kind: str, **fields: object) -> Build:
    data = json.loads(DESKTOP)
    spec = next(p["spec"] for p in data["parts"] if p["spec"]["kind"] == kind)
    spec.update(fields)
    return Build.model_validate_json(json.dumps(data))


def test_boundary_build_matches_all_mandatory_rules() -> None:
    report = evaluate(Build.model_validate_json(DESKTOP))
    assert report.status == "compatible"
    assert report.total_minor == 80000
    assert all(c.outcome == "compatible" for c in report.checks)
    assert len({c.code for c in report.checks}) == len(report.checks)


@pytest.mark.parametrize(
    ("kind", "field", "bad", "code"),
    [
        ("cpu", "socket", "S2", "cpu.socket"),
        ("cpu", "chipsets", [], "cpu.chipset"),
        ("motherboard", "cpu_families", [], "cpu.family"),
        ("motherboard", "memory_slots", 1, "memory.slots"),
        ("motherboard", "memory_type", "DDR4", "memory.board_generation"),
        ("motherboard", "memory_module_type", "SO-DIMM", "memory.module_type"),
        ("motherboard", "max_memory_gb", 31, "memory.board_capacity_gb"),
        ("cpu", "max_memory_gb", 31, "memory.cpu_capacity_gb"),
        ("cpu", "memory_type", "DDR4", "memory.cpu_generation"),
        ("memory", "gb_per_module", 8, "requirement.memory_gb"),
        ("motherboard", "wifi", False, "requirement.wifi"),
        ("case", "board_form_factors", [], "case.board_mount"),
        ("case", "psu_form_factors", [], "case.psu_mount"),
        ("case", "gpu_length_mm", 299, "case.gpu_length_mm"),
        ("case", "gpu_slots", 2, "case.gpu_slots"),
        ("case", "cooler_height_mm", 159, "cooler.height_mm"),
        ("cooler", "sockets", [], "cooler.socket"),
        ("memory", "height_mm", 39, "cooler.ram_clearance_mm"),
        ("psu", "continuous_w", 531, "psu.modeled_watts"),
        ("psu", "connectors", {"PCIe8": 1}, "psu.connectors"),
        ("motherboard", "storage_ports", [], "storage.usable_port"),
        ("storage", "capacity_gb", 999, "requirement.storage_gb"),
    ],
)
def test_each_rule_blocks_a_mismatch_and_missing_evidence(
    kind: str, field: str, bad: object, code: str
) -> None:
    for value, expected in ((bad, "incompatible"), (None, "unknown")):
        report = evaluate(changed(kind, **{field: value}))
        assert report.status == expected
        assert next(c.outcome for c in report.checks if c.code == code) == expected


def test_ports_must_meet_all_requirements_on_same_connector() -> None:
    report = evaluate(
        changed(
            "motherboard",
            storage_ports=[
                {
                    "interface": "PCIe-NVMe",
                    "form_factor": "M.2-2242",
                    "usable_with_primary_gpu": True,
                },
                {"interface": "SATA", "form_factor": "M.2-2280", "usable_with_primary_gpu": True},
            ],
        )
    )
    assert report.status == "incompatible"


@pytest.mark.parametrize(("usable", "expected"), [(None, "unknown"), (False, "incompatible")])
def test_lane_sharing_is_mandatory(usable: bool | None, expected: str) -> None:
    spec = {"interface": "PCIe-NVMe", "form_factor": "M.2-2280", "usable_with_primary_gpu": usable}
    assert evaluate(changed("motherboard", storage_ports=[spec])).status == expected


def test_external_drive_requires_another_profile() -> None:
    assert evaluate(changed("storage", power_source="external")).status == "unknown"


def test_radiator_requires_another_profile() -> None:
    assert evaluate(changed("cooler", cooling="liquid")).status == "unknown"


def test_exact_bios_evidence_and_real_fixture() -> None:
    assert evaluate(changed("motherboard", installed_bios="build-B")).status == "unknown"
    assert evaluate(changed("motherboard", firmware=[])).status == "unknown"
    data = json.loads(DESKTOP)
    entry = data["parts"][1]["spec"]["firmware"][0]
    entry["supported"] = False
    assert evaluate(Build.model_validate_json(json.dumps(data))).status == "incompatible"
    report = evaluate(
        Build.model_validate_json((FIXTURES / "manufacturer-platform.json").read_bytes())
    )
    outcomes = {c.code: c.outcome for c in report.checks}
    assert (
        outcomes["cpu.socket"] == outcomes["cpu.chipset"] == outcomes["cpu.family"] == "compatible"
    )
    assert outcomes["cpu.firmware"] == "unknown"
    assert outcomes["slot.memory"] == "incompatible"
    assert report.status == "incompatible"


@pytest.mark.parametrize(
    ("field", "value", "expected"),
    [
        ("shop", "another-shop", "incompatible"),
        ("currency", "USD", "incompatible"),
        ("available", False, "incompatible"),
        ("available", None, "unknown"),
        ("price_minor", None, "unknown"),
    ],
)
def test_offer_policy(field: str, value: object, expected: str) -> None:
    data = json.loads(DESKTOP)
    data["parts"][0]["offer"][field] = value
    report = evaluate(Build.model_validate_json(json.dumps(data)))
    assert report.status == expected
    if field in {"shop", "currency", "price_minor"}:
        assert report.total_minor is None


def test_owned_locks_and_exclusions() -> None:
    data = json.loads(DESKTOP)
    data["parts"][0]["offer"] = None
    req = data["requirements"]
    req["owned"] = {"cpu": "cpu-1"}
    req["locked"] = {"gpu": "gpu-1"}
    report = evaluate(Build.model_validate_json(json.dumps(data)))
    assert (report.status, report.total_minor) == ("compatible", 70000)
    req["locked"]["gpu"] = "different"
    req["excluded_ids"] = ["psu-1"]
    outcomes = {
        c.code: c.outcome for c in evaluate(Build.model_validate_json(json.dumps(data))).checks
    }
    assert outcomes["locked.gpu"] == outcomes["allowed.psu"] == "incompatible"


@pytest.mark.parametrize(
    "mutation",
    [
        "negative",
        "boolean_price",
        "extra",
        "duplicate",
        "duplicate_variant",
        "naive_timestamp",
        "empty_source",
    ],
)
def test_reject_invalid_record(mutation: str) -> None:
    data = json.loads(DESKTOP)
    part = data["parts"][0]
    match mutation:
        case "negative":
            part["offer"]["price_minor"] = -1
        case "boolean_price":
            part["offer"]["price_minor"] = True
        case "extra":
            part["spec"]["verified"] = True
        case "duplicate":
            data["parts"][-1] = part
        case "duplicate_variant":
            data["parts"][1]["offer"]["variant_gid"] = part["offer"]["variant_gid"]
        case "naive_timestamp":
            part["offer"]["synced_at"] = "2026-11-24T00:00:00"
        case "empty_source":
            part["evidence"] = []
    with pytest.raises(ValidationError):
        Build.model_validate_json(json.dumps(data))


@given(st.integers(1, 2000), st.integers(1, 2000))
def test_gpu_fits_iff_dimension_within_documented_clearance(length: int, clearance: int) -> None:
    data = json.loads(DESKTOP)
    for part in data["parts"]:
        if part["spec"]["kind"] == "gpu":
            part["spec"]["length_mm"] = length
        if part["spec"]["kind"] == "case":
            part["spec"]["gpu_length_mm"] = clearance
    report = evaluate(Build.model_validate_json(json.dumps(data)))
    assert (report.status == "compatible") == (length <= clearance)


@given(st.integers(0, 160000))
def test_budget_uses_exact_minor_units(budget: int) -> None:
    data = json.loads(DESKTOP)
    data["requirements"]["budget_minor"] = budget
    report = evaluate(Build.model_validate_json(json.dumps(data)))
    assert (report.status == "compatible") == (budget >= 80000)
