from dataclasses import dataclass

from assembly.catalog.models import Board, Category, Part
from assembly.compatibility.models import DESKTOP, PLATFORM, Report, Requirements


@dataclass(frozen=True)
class BuildExplanation:
    summary: str
    bios_status: str
    bios_detail: str
    passed_checks: tuple[str, ...]
    attention_checks: tuple[str, ...]
    evidence_disclosures: tuple[str, ...]
    scope_disclosures: tuple[str, ...]


def _bios_summary(parts: dict[Category, Part], report: Report) -> tuple[str, str]:
    cpu_part = parts.get("cpu")
    board_part = parts.get("motherboard")
    fw_check = next((c for c in report.checks if c.code == "cpu.firmware"), None)
    if fw_check is None or cpu_part is None or board_part is None:
        return "not_evaluated", "CPU and motherboard BIOS qualification was not evaluated."
    board = board_part.spec
    if not isinstance(board, Board):
        return "not_evaluated", "Motherboard specification missing."
    supported_versions = [
        row.bios
        for row in board.firmware or ()
        if row.cpu_manufacturer == cpu_part.manufacturer
        and row.cpu_model == cpu_part.model
        and row.supported
    ]
    is_merchant_attested = any(
        "Merchant BIOS attestation" in src.reference for src in board_part.evidence
    )
    if fw_check.outcome == "compatible":
        if is_merchant_attested:
            return (
                "merchant_attested",
                f"Installed BIOS {board.installed_bios!r} matches documented support for "
                f"{cpu_part.model} via merchant attestation (not independently inspected).",
            )
        return (
            "verified",
            f"Installed BIOS {board.installed_bios!r} is qualified for {cpu_part.model}.",
        )
    if supported_versions:
        versions = ", ".join(supported_versions)
        if board.installed_bios is None:
            return (
                "conditional_unknown",
                f"Conditional compatibility: {cpu_part.model} is qualified on BIOS {versions}, "
                "but this unit's installed BIOS version is unknown.",
            )
        return (
            "conditional_update_required",
            f"Conditional compatibility: installed BIOS {board.installed_bios!r} is not "
            f"verified compatible with {cpu_part.model}; documented support exists on {versions}.",
        )
    if fw_check.outcome == "incompatible":
        return (
            "incompatible",
            f"Installed BIOS {board.installed_bios!r} is documented as incompatible with "
            f"{cpu_part.model}.",
        )
    return (
        "unknown",
        f"No manufacturer or fixture firmware qualification found for {cpu_part.model} "
        f"on {board_part.model}.",
    )


def explain_report(
    parts_list: tuple[Part, ...], req: Requirements, report: Report
) -> BuildExplanation:
    parts = {part.spec.kind: part for part in parts_list}
    passed = tuple(f"{c.code}: {c.reason}" for c in report.checks if c.outcome == "compatible")
    attention = tuple(
        f"{c.code} [{c.outcome}]: {c.reason}"
        for c in report.checks
        if c.outcome in {"incompatible", "unknown"}
    )
    bios_status, bios_detail = _bios_summary(parts, report)

    synthetic_parts = [p.model for p in parts_list if p.evidence_classification == "synthetic"]
    merchant_parts = [p.model for p in parts_list if p.evidence_classification == "merchant"]
    manufacturer_parts = [
        p.model for p in parts_list if p.evidence_classification == "manufacturer"
    ]

    disclosures: list[str] = []
    if synthetic_parts:
        disclosures.append(
            "Contains clearly labelled synthetic test inventory ("
            + ", ".join(synthetic_parts)
            + "); not physically inspected hardware."
        )
    if merchant_parts:
        disclosures.append(
            "Contains merchant-attested or merchant-entered specifications ("
            + ", ".join(merchant_parts)
            + "); provenance recorded as merchant attestation, not independent lab testing."
        )
    if manufacturer_parts:
        disclosures.append(
            "Manufacturer-sourced technical specifications used for: "
            + ", ".join(manufacturer_parts)
            + "."
        )

    categories = PLATFORM if report.profile == "platform-v1" else DESKTOP
    scope = [
        f"Evaluated under bounded ruleset {report.ruleset} ({report.profile}) covering "
        f"{len(categories)} categories.",
        "Acoustics, overclocking, liquid-cooling radiators, multi-drive lane sharing, and "
        "physical unit inspection are outside this model.",
    ]

    if report.status == "compatible":
        budget_note = ""
        if req.budget_minor is not None and report.total_minor is not None:
            remaining = req.budget_minor - report.total_minor
            budget_note = (
                f" Total {report.total_minor} {report.currency} minor units "
                f"({remaining} minor units under budget)."
            )
        summary = (
            f"Verified compatible across {len(passed)} deterministic checks in {report.profile}."
            f"{budget_note}"
        )
    elif report.status == "unknown":
        summary = (
            f"Unresolved compatibility: {len(attention)} check(s) lack mandatory evidence "
            f"and cannot pass silently."
        )
    else:
        summary = f"Incompatible configuration: {len(attention)} mandatory rule(s) failed."

    return BuildExplanation(
        summary=summary,
        bios_status=bios_status,
        bios_detail=bios_detail,
        passed_checks=passed,
        attention_checks=attention,
        evidence_disclosures=tuple(disclosures),
        scope_disclosures=tuple(scope),
    )
