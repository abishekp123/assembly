"""Solve one strict JSON catalog request from stdin."""

import sys

from pydantic import ValidationError

from assembly.optimization.models import Search
from assembly.optimization.solver import optimize


def main() -> int:
    raw = sys.stdin.buffer.read(4_194_305)
    if len(raw) > 4_194_304:
        print("Catalog request exceeds 4 MiB", file=sys.stderr)
        return 2
    try:
        request = Search.model_validate_json(raw)
    except ValidationError as exc:
        print(exc.json(include_input=False, include_context=False), file=sys.stderr)
        return 2
    result = optimize(request)
    print(result.model_dump_json(indent=2))
    return 0 if result.solutions else 1


if __name__ == "__main__":
    raise SystemExit(main())
