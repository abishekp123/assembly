from typing import Literal, cast

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel
from sqlalchemy import Engine

from assembly.persistence.database import schema_ready

router = APIRouter()


class Health(BaseModel):
    status: Literal["ok", "ready", "unavailable"]


@router.get("/health/live")
def live() -> Health:
    return Health(status="ok")


@router.get("/health/ready", responses={503: {"model": Health}})
def ready(request: Request, response: Response) -> Health:
    if schema_ready(cast(Engine | None, request.app.state.database)):
        return Health(status="ready")
    response.status_code = 503
    return Health(status="unavailable")
