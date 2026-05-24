"""Read one bounded build from stdin and write its scoped report as JSON."""

import json
import sys

from pydantic import ValidationError

from assembly.compatibility.engine import evaluate
from assembly.compatibility.models import Build


def main() -> int:
    raw = sys.stdin.buffer.read(1_048_577)
    if len(raw) > 1_048_576:
        print("Input exceeds 1 MiB", file=sys.stderr)
        return 2
    try:
        build = Build.model_validate_json(raw)
    except ValidationError as exc:
        print(
            json.dumps([{"path": e["loc"], "error": e["type"]} for e in exc.errors()]),
            file=sys.stderr,
        )
        return 2
    report = evaluate(build)
    print(report.model_dump_json(indent=2))
    return 0 if report.status == "compatible" else 1


if __name__ == "__main__":
    raise SystemExit(main())
