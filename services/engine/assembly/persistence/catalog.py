import hashlib
from uuid import uuid4

from sqlalchemy import Engine, text

from assembly.catalog.sync import Catalog


class Superseded(Exception):
    """The reconciliation ticket has been invalidated or already consumed."""


def begin(engine: Engine, shop: str) -> str:
    ticket = str(uuid4())
    with engine.begin() as tx:
        tx.execute(
            text("INSERT INTO merchants(shop_domain) VALUES (:s) ON CONFLICT DO NOTHING"),
            {"s": shop},
        )
        tx.execute(
            text("""INSERT INTO catalogs(shop_domain,ticket) VALUES (:s,:t)
                   ON CONFLICT (shop_domain) DO UPDATE SET ticket=excluded.ticket"""),
            {"s": shop, "t": ticket},
        )
    return ticket


def publish(engine: Engine, shop: str, ticket: str, catalog: Catalog) -> None:
    body = catalog.model_dump_json()
    params = {
        "s": shop,
        "t": ticket,
        "body": body,
        "digest": hashlib.sha256(body.encode()).hexdigest(),
    }
    with engine.begin() as tx:
        success = tx.scalar(
            text("""UPDATE catalogs SET snapshot=CAST(:body AS jsonb),ticket=NULL,
                        published=:t,digest=:digest,updated_at=now(),dirty=false
                        WHERE shop_domain=:s AND ticket=:t RETURNING true"""),
            params,
        )
        if not success:
            same = tx.scalar(
                text("""SELECT true FROM catalogs WHERE shop_domain=:s AND published=:t
                                AND digest=:digest AND NOT dirty"""),
                params,
            )
            if not same:
                raise Superseded()


def status(engine: Engine, shop: str) -> dict[str, object]:
    with engine.connect() as tx:
        row = (
            tx.execute(
                text("""SELECT dirty, updated_at, snapshot->>'currency' AS currency,
            (snapshot->>'scanned')::int AS scanned, (snapshot->>'unmapped')::int AS unmapped,
            jsonb_array_length(snapshot->'parts') AS mapped,
            snapshot->'rejected' AS rejected FROM catalogs WHERE shop_domain=:s"""),
                {"s": shop},
            )
            .mappings()
            .one_or_none()
        )
    if row is None or row["updated_at"] is None:
        return {"state": "empty"}
    return {
        "state": "stale" if row["dirty"] else "published",
        **{
            key: row[key]
            for key in ("updated_at", "currency", "scanned", "mapped", "unmapped", "rejected")
        },
    }


def invalidate(engine: Engine, shop: str, event_id: str) -> None:
    with engine.begin() as tx:
        # Lock in the same order as reconcile. An event received before the first
        # import is harmless because the next fetch starts after this notification.
        if not tx.scalar(
            text("SELECT true FROM catalogs WHERE shop_domain=:s FOR UPDATE"), {"s": shop}
        ):
            return
        added = tx.scalar(
            text("""INSERT INTO catalog_events(shop_domain,event_id) VALUES (:s,:e)
                ON CONFLICT DO NOTHING RETURNING true"""),
            {"s": shop, "e": event_id},
        )
        if added:
            tx.execute(
                text("UPDATE catalogs SET ticket=NULL,dirty=true WHERE shop_domain=:s"), {"s": shop}
            )


def remove(engine: Engine, shop: str) -> None:
    with engine.begin() as tx:
        tx.execute(text("DELETE FROM merchants WHERE shop_domain=:s"), {"s": shop})
