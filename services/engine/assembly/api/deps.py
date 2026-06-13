import hmac
from typing import Annotated, cast

from fastapi import Depends, Header, HTTPException, Request
from sqlalchemy import Engine


def authorize(request: Request, authorization: Annotated[str | None, Header()] = None) -> None:
    token: str | None = request.app.state.gateway_token
    if not token:
        raise HTTPException(503, "Merchant gateway is not configured")
    if not hmac.compare_digest((authorization or "").encode(), f"Bearer {token}".encode()):
        raise HTTPException(401, "Unauthorized")


def database(request: Request) -> Engine:
    engine = cast(Engine | None, request.app.state.database)
    if engine is None:
        raise HTTPException(503, "Catalog unavailable")
    return engine


Database = Annotated[Engine, Depends(database)]
