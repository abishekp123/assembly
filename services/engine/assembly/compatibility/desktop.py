from collections import Counter
from collections.abc import Iterator

from assembly.catalog.models import (
    Board,
    Case,
    Category,
    Cooler,
    Cpu,
    Gpu,
    Memory,
    Part,
    Psu,
    Storage,
)
from assembly.compatibility.checks import decide, fits, member
from assembly.compatibility.models import Check, Requirements


def desktop_checks(parts: dict[Category, Part], req: Requirements) -> Iterator[Check]:
    specs = {kind: part.spec for kind, part in parts.items()}
    cpu, board, ram = specs.get("cpu"), specs.get("motherboard"), specs.get("memory")
    case, gpu, cooler = specs.get("case"), specs.get("gpu"), specs.get("cooler")
    psu, drive = specs.get("psu"), specs.get("storage")

    if isinstance(case, Case):
        if isinstance(board, Board):
            yield member("case.board_mount", board.form_factor, case.board_form_factors)
        if isinstance(psu, Psu):
            yield member("case.psu_mount", psu.form_factor, case.psu_form_factors)
        if isinstance(gpu, Gpu):
            yield fits("case.gpu_length_mm", gpu.length_mm, case.gpu_length_mm)
            yield fits("case.gpu_slots", gpu.occupied_slots, case.gpu_slots)
    if isinstance(cooler, Cooler):
        yield decide(
            "cooler.air_profile",
            True if cooler.cooling == "air" else None,
            "This profile models tower air coolers only.",
        )
        if isinstance(cpu, Cpu):
            yield member("cooler.socket", cpu.socket, cooler.sockets)
        if isinstance(case, Case):
            yield fits("cooler.height_mm", cooler.height_mm, case.cooler_height_mm)
        if isinstance(ram, Memory):
            yield fits("cooler.ram_clearance_mm", ram.height_mm, cooler.ram_clearance_mm)
    if isinstance(drive, Storage):
        yield decide(
            "storage.board_power",
            True if drive.power_source == "board" else None,
            "This profile models board-powered drives only.",
        )
        if req.min_storage_gb is not None:
            yield fits("requirement.storage_gb", req.min_storage_gb, drive.capacity_gb)
        if isinstance(board, Board):
            yield storage_check(board, drive)
    if isinstance(psu, Psu) and isinstance(cpu, Cpu) and isinstance(gpu, Gpu):
        modeled_w = None
        if cpu.design_load_w is not None and gpu.design_load_w is not None:
            load = cpu.design_load_w + gpu.design_load_w + req.platform_allowance_w
            modeled_w = (load * (100 + req.headroom_percent) + 99) // 100
        yield fits("psu.modeled_watts", modeled_w, psu.continuous_w)
        if isinstance(board, Board):
            yield connector_check(board, gpu, psu)


def storage_check(board: Board, drive: Storage) -> Check:
    supported = None
    if (
        board.storage_ports is not None
        and drive.interface is not None
        and drive.form_factor is not None
    ):
        matches = [
            port.usable_with_primary_gpu
            for port in board.storage_ports
            if (port.interface, port.form_factor) == (drive.interface, drive.form_factor)
        ]
        if True in matches:
            supported = True
        elif None not in matches:
            supported = False
    return decide(
        "storage.usable_port",
        supported,
        f"Requires one {drive.interface!r} / {drive.form_factor!r} port usable with the GPU.",
    )


def connector_check(board: Board, gpu: Gpu, psu: Psu) -> Check:
    code = "psu.connectors"
    if board.power_connectors is None or gpu.power_connectors is None or psu.connectors is None:
        return decide(code, None, "Board, GPU and PSU connector inventories are required.")
    demand = Counter(board.power_connectors) + Counter(gpu.power_connectors)
    missing = demand - Counter(psu.connectors)
    return decide(code, not missing, f"Required {dict(demand)}, missing {dict(missing)}.")
