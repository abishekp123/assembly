from collections.abc import Iterator

from assembly.catalog.models import Board, Category, Cpu, Memory, Part
from assembly.compatibility.checks import decide, equal, fits, member, skip
from assembly.compatibility.models import Check, Requirements


def platform_checks(parts: dict[Category, Part], requirements: Requirements) -> Iterator[Check]:
    cpu_part = parts.get("cpu")
    cpu = cpu_part.spec if cpu_part else None
    board = parts["motherboard"].spec if "motherboard" in parts else None
    memory = parts["memory"].spec if "memory" in parts else None
    if isinstance(cpu, Cpu) and isinstance(board, Board) and cpu_part:
        yield equal("cpu.socket", cpu.socket, board.socket)
        yield member("cpu.chipset", board.chipset, cpu.chipsets)
        yield member("cpu.family", cpu.family, board.cpu_families)
        proof = next(
            (
                row
                for row in board.firmware or ()
                if row.cpu_manufacturer == cpu_part.manufacturer
                and row.cpu_model == cpu_part.model
                and row.bios == board.installed_bios
            ),
            None,
        )
        yield decide(
            "cpu.firmware",
            proof.supported if proof else None,
            f"{cpu_part.model}, installed BIOS {board.installed_bios!r}. "
            + (proof.evidence.reference if proof else "An exact qualification is required."),
        )
    if isinstance(board, Board):
        if requirements.require_wifi:
            yield decide("requirement.wifi", board.wifi, "The shopper requires onboard Wi-Fi.")
        else:
            yield skip("requirement.wifi", "Onboard Wi-Fi is optional.")
    if isinstance(memory, Memory):
        if requirements.min_memory_gb is not None:
            yield fits("requirement.memory_gb", requirements.min_memory_gb, memory.capacity_gb)
        if isinstance(board, Board):
            yield equal("memory.board_generation", memory.memory_type, board.memory_type)
            yield equal("memory.module_type", memory.module_type, board.memory_module_type)
            yield fits("memory.slots", memory.modules, board.memory_slots)
            yield fits("memory.board_capacity_gb", memory.capacity_gb, board.max_memory_gb)
        if isinstance(cpu, Cpu):
            yield equal("memory.cpu_generation", memory.memory_type, cpu.memory_type)
            yield fits("memory.cpu_capacity_gb", memory.capacity_gb, cpu.max_memory_gb)
