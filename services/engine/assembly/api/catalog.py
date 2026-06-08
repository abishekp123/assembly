import hmac
from typing import Annotated, cast

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BeforeValidator
from sqlalchemy import Engine

from assembly.api.configuration import wire_model
from assembly.catalog.sync import Import, Shop, normalize
from assembly.persistence import catalog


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
router = APIRouter(prefix="/internal/shops/{shop}/catalog", dependencies=[Depends(authorize)])


@router.get("")
def summary(shop: Shop, db: Database) -> dict[str, object]:
    return catalog.status(db, shop)


@router.post("/begin")
def begin(shop: Shop, db: Database) -> dict[str, str]:
    return {"ticket": catalog.begin(db, shop)}


@router.post("/publish")
def publish(
    shop: Shop, batch: Annotated[Import, BeforeValidator(wire_model(Import))], db: Database
) -> dict[str, object]:
    try:
        snapshot = normalize(shop, batch)
        catalog.publish(db, shop, batch.ticket, snapshot)
    except catalog.Superseded as exc:
        raise HTTPException(
            409, "Catalog changed during reconciliation. Retry the full import."
        ) from exc
    except ValueError as exc:
        raise HTTPException(422, "Catalog exceeds the supported size") from exc
    return catalog.status(db, shop)


@router.post("/invalidate")
def invalidate(
    shop: Shop, db: Database, event_id: Annotated[str, Header(min_length=1, max_length=180)]
) -> dict[str, bool]:
    catalog.invalidate(db, shop, event_id)
    return {"acknowledged": True}


@router.delete("")
def remove(shop: Shop, db: Database) -> dict[str, bool]:
    catalog.remove(db, shop)
    return {"removed": True}
