import json
from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Body
from pydantic import BaseModel, BeforeValidator

from assembly.compatibility.engine import evaluate
from assembly.compatibility.models import Build, Report
from assembly.intent.models import Interpretation, Prompt
from assembly.intent.parser import parse
from assembly.optimization.models import Result, Search
from assembly.optimization.solver import optimize


def wire_model[T: BaseModel](model: type[T]) -> Callable[[object], T]:
    # FastAPI decodes JSON to Python first. Strict Pydantic JSON semantics accept
    # arrays as tuples and ISO strings as datetimes while rejecting numeric coercion.
    def validate(payload: object) -> T:
        return model.model_validate_json(json.dumps(payload, allow_nan=False))

    return validate


BuildBody = Annotated[Build, BeforeValidator(wire_model(Build)), Body()]
SearchBody = Annotated[Search, BeforeValidator(wire_model(Search)), Body()]

router = APIRouter(prefix="/v1", tags=["Local configuration"])


@router.post("/intent")
def draft_intent(prompt: Prompt) -> Interpretation:
    return parse(prompt)


@router.post("/verify")
def verify(build: BuildBody) -> Report:
    return evaluate(build)


@router.post("/optimize")
def solve(request: SearchBody) -> Result:
    return optimize(request)
