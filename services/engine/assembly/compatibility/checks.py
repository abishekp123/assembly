from collections.abc import Collection

from assembly.compatibility.models import Check


def decide(code: str, passes: bool | None, detail: str) -> Check:
    if passes is None:
        return Check(
            code=code, outcome="unknown", reason=f"Missing or unresolved evidence. {detail}"
        )
    return Check(code=code, outcome="compatible" if passes else "incompatible", reason=detail)


def skip(code: str, detail: str) -> Check:
    return Check(code=code, outcome="not_applicable", reason=detail)


def equal(code: str, left: str | None, right: str | None) -> Check:
    return decide(
        code,
        None if left is None or right is None else left == right,
        f"Required {left!r}, offered {right!r}.",
    )


def fits(code: str, need: int | None, limit: int | None) -> Check:
    return decide(
        code,
        None if need is None or limit is None else need <= limit,
        f"Required {need}, available {limit}.",
    )


def member(code: str, value: str | None, supported: Collection[str] | None) -> Check:
    return decide(
        code,
        None if value is None or supported is None else value in supported,
        f"Selected {value!r}, documented support {supported!r}.",
    )
