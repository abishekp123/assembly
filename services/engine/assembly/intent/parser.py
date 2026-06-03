import re
from decimal import Decimal

from assembly.intent.models import Draft, Interpretation, Prompt, SupportedCurrency

AMOUNT = r"(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?"
BUDGET = re.compile(
    rf"\b(under|less than|up to|at most|budget(?: of)?)\s+"
    rf"(?:(CAD|USD|GBP|EUR)\s*)?[$£€]?\s*({AMOUNT})(?![\d.,]\d)\s*(CAD|USD|GBP|EUR)?\b",
    re.I,
)
RAM = re.compile(r"\b(\d{1,5})\s*GB\s+(?:of\s+)?(?:RAM|memory)\b", re.I)
DRIVE = re.compile(r"\b(\d{1,5})\s*(GB|TB)\s+(?:of\s+)?(?:storage|SSD)\b", re.I)


def parse(prompt: Prompt) -> Interpretation:
    text = prompt.text
    questions: list[str] = []
    unsupported: list[str] = []
    budget = None
    currency: SupportedCurrency | None = None
    budgets = list(BUDGET.finditer(text))
    currencies = set(re.findall(r"\b(?:CAD|USD|GBP|EUR)\b", text.upper()))
    for unit in ("CAD", "USD", "GBP", "EUR"):
        if currencies == {unit}:
            currency = unit
    if len(budgets) == 1:
        match = budgets[0]
        amount = int(Decimal(match[3].replace(",", "")) * 100)
        if match[1].lower() in {"under", "less than"}:
            amount -= 1
        if 0 <= amount <= 10**12:
            budget = amount
    if len(budgets) != 1 or budget is None:
        questions.append("What maximum purchase price should the build use?")
    if currency is None:
        questions.append("Which currency applies to the budget?")
    memories = {int(m[1]) for m in RAM.finditer(text)}
    drives = {int(m[1]) * (1000 if m[2].lower() == "tb" else 1) for m in DRIVE.finditer(text)}

    def capacity(values: set[int], label: str) -> int | None:
        if len(values) == 1 and 0 < min(values) <= 1_000_000:
            return min(values)
        if values:
            questions.append(f"What minimum {label} capacity should the build use?")
        return None

    memory, storage = capacity(memories, "memory"), capacity(drives, "storage")
    wifi = None
    if re.search(r"\bwi[ -]?fi\b", text, re.I):
        if re.search(
            r"\b(no|without|optional|unnecessary|don't|do not|prefer|ideally)\b", text, re.I
        ):
            questions.append("Is onboard Wi-Fi mandatory?")
        else:
            wifi = True
    uses = tuple(
        word
        for word in ("gaming", "rendering", "editing", "office")
        if re.search(rf"\b{word}\b", text, re.I)
    )
    aesthetics = tuple(word for word in ("white", "black") if re.search(rf"\b{word}\b", text, re.I))
    targets = tuple(
        dict.fromkeys(re.findall(r"\b(?:1080p|1440p|2160p|4K|\d{1,3}\s*fps)\b", text, re.I))
    )
    preferences = tuple(word for word in ("quiet", "upgrades") if word in text.lower())
    if targets or preferences:
        unsupported.append(
            "Performance, acoustics and future upgrade targets need evidence outside pc-1."
        )
    if aesthetics:
        unsupported.append("Color needs catalog metadata outside pc-1.")
    if re.search(r"\b(?:own|owned|reuse|already have)\b", text, re.I):
        questions.append("Which existing components and exact models should be reused?")
    brands = r"(AMD|Intel|NVIDIA|MSI|ASUS|Gigabyte|Corsair|Kingston|Crucial)"

    def phrases(pattern: str) -> tuple[str, ...]:
        return tuple(
            dict.fromkeys(m.group(1).strip()[:240] for m in re.finditer(pattern, text, re.I))
        )[:16]

    owned = phrases(r"\b(?:own|reuse|already have)\s+([^.!?;\n,]+)")
    return Interpretation(
        source="parser",
        draft=Draft(
            budget_minor=budget,
            currency=currency,
            min_memory_gb=memory,
            min_storage_gb=storage,
            wifi=wifi,
            intended_use=uses,
            performance_targets=targets,
            mandatory_phrases=phrases(r"\b((?:must have|I need|I require)\s+[^.!?;\n]+)"),
            preferences=preferences,
            owned_components=owned,
            excluded_manufacturers=phrases(r"\b(?:avoid|exclude|no)\s+" + brands + r"\b"),
            preferred_manufacturers=phrases(r"\b(?:prefer|favor)\s+" + brands + r"\b"),
            aesthetic_preferences=aesthetics,
            clarifications=tuple(questions),
            unsupported=tuple(unsupported),
        ),
    )
