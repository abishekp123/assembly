import hashlib
from dataclasses import dataclass
from datetime import datetime, timedelta
from uuid import uuid4

from sqlalchemy import Engine, text

from assembly.catalog.models import Board, Part, Source
from assembly.catalog.sync import Catalog


class Superseded(Exception):
    """The reconciliation ticket has been invalidated or already consumed."""


class CatalogUnavailable(Exception):
    """No published catalog snapshot is available for the requested shop."""


@dataclass(frozen=True)
class MerchantOverride:
    variant_gid: str
    excluded: bool
    installed_bios: str | None
    attestation_note: str | None
    attested_at: datetime | None


@dataclass(frozen=True)
class LoadedCatalog:
    catalog: Catalog
    dirty: bool
    updated_at: datetime | None
    observed_at: datetime | None
    overrides: dict[str, MerchantOverride]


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
        "observed_at": catalog.observed_at,
    }
    with engine.begin() as tx:
        success = tx.scalar(
            text("""UPDATE catalogs SET snapshot=CAST(:body AS jsonb),ticket=NULL,
                        published=:t,digest=:digest,updated_at=now(),
                        observed_at=CAST(:observed_at AS timestamptz),dirty=false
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
                text("""SELECT dirty, updated_at, observed_at,
            snapshot->>'currency' AS currency,
            (snapshot->>'scanned')::int AS scanned, (snapshot->>'unmapped')::int AS unmapped,
            COALESCE((snapshot->>'synthetic')::int, 0) AS synthetic,
            jsonb_array_length(snapshot->'parts') AS mapped,
            snapshot->'rejected' AS rejected FROM catalogs WHERE shop_domain=:s"""),
                {"s": shop},
            )
            .mappings()
            .one_or_none()
        )
        override_counts = (
            tx.execute(
                text("""SELECT
            COUNT(*) FILTER (WHERE excluded) AS excluded_count,
            COUNT(*) FILTER (WHERE installed_bios IS NOT NULL) AS attested_count
            FROM merchant_overrides WHERE shop_domain=:s"""),
                {"s": shop},
            )
            .mappings()
            .one()
        )
    if row is None or row["updated_at"] is None:
        return {"state": "empty"}
    return {
        "state": "stale" if row["dirty"] else "published",
        **{
            key: row[key]
            for key in (
                "updated_at",
                "observed_at",
                "currency",
                "scanned",
                "mapped",
                "unmapped",
                "synthetic",
                "rejected",
            )
        },
        "excluded_count": int(override_counts["excluded_count"] or 0),
        "attested_count": int(override_counts["attested_count"] or 0),
    }


def invalidate(
    engine: Engine,
    shop: str,
    event_id: str,
    *,
    topic: str | None = None,
    triggered_at: datetime | None = None,
) -> bool:
    with engine.begin() as tx:
        # Lock in the same order as reconcile. An event received before the first
        # import is harmless because the next fetch starts after this notification.
        row = (
            tx.execute(
                text("SELECT observed_at, ticket FROM catalogs WHERE shop_domain=:s FOR UPDATE"),
                {"s": shop},
            )
            .mappings()
            .one_or_none()
        )
        if row is None:
            return False
        added = tx.scalar(
            text("""INSERT INTO catalog_events(shop_domain,event_id,topic,triggered_at)
                VALUES (:s,:e,:topic,CAST(:triggered_at AS timestamptz))
                ON CONFLICT DO NOTHING RETURNING true"""),
            {"s": shop, "e": event_id, "topic": topic, "triggered_at": triggered_at},
        )
        if not added:
            return False
        observed_at = row["observed_at"]
        if (
            triggered_at is not None
            and observed_at is not None
            and triggered_at < observed_at - timedelta(seconds=5)
        ):
            # Event strictly predates the published snapshot fetch; record for idempotency only.
            return True
        tx.execute(
            text("UPDATE catalogs SET ticket=NULL,dirty=true WHERE shop_domain=:s"), {"s": shop}
        )
        return True


def upsert_override(
    engine: Engine,
    shop: str,
    *,
    variant_gid: str,
    excluded: bool,
    installed_bios: str | None,
    attestation_note: str | None,
) -> MerchantOverride:
    from datetime import UTC

    attested_now = datetime.now(UTC) if installed_bios is not None else None
    with engine.begin() as tx:
        tx.execute(
            text("INSERT INTO merchants(shop_domain) VALUES (:s) ON CONFLICT DO NOTHING"),
            {"s": shop},
        )
        row = (
            tx.execute(
                text("""INSERT INTO merchant_overrides(
                        shop_domain, variant_gid, excluded, installed_bios,
                        attestation_note, attested_at, updated_at
                    ) VALUES (
                        :s, :v, :excluded, :bios, :note, CAST(:attested_now AS timestamptz), now()
                    )
                    ON CONFLICT (shop_domain, variant_gid) DO UPDATE SET
                        excluded=excluded.excluded,
                        installed_bios=excluded.installed_bios,
                        attestation_note=excluded.attestation_note,
                        attested_at=CASE
                            WHEN excluded.installed_bios IS NOT NULL THEN COALESCE(
                                CASE
                                    WHEN merchant_overrides.installed_bios IS NOT DISTINCT FROM
                                            excluded.installed_bios
                                        AND merchant_overrides.attestation_note
                                            IS NOT DISTINCT FROM excluded.attestation_note
                                    THEN merchant_overrides.attested_at
                                    ELSE excluded.attested_at
                                END,
                                excluded.attested_at
                            )
                            ELSE NULL
                        END,
                        updated_at=now()
                    RETURNING variant_gid, excluded, installed_bios,
                              attestation_note, attested_at"""),
                {
                    "s": shop,
                    "v": variant_gid,
                    "excluded": excluded,
                    "bios": installed_bios,
                    "note": attestation_note,
                    "attested_now": attested_now,
                },
            )
            .mappings()
            .one()
        )
    return MerchantOverride(
        variant_gid=row["variant_gid"],
        excluded=bool(row["excluded"]),
        installed_bios=row["installed_bios"],
        attestation_note=row["attestation_note"],
        attested_at=row["attested_at"],
    )


def apply_override(part: Part, override: MerchantOverride | None) -> Part:
    if override is None or override.installed_bios is None:
        return part
    if not isinstance(part.spec, Board):
        return part
    note = override.attestation_note or "Merchant-entered installed BIOS version"
    fallback_at = part.offer.synced_at if part.offer else part.evidence[0].checked_at
    checked_at = override.attested_at or fallback_at
    attestation_source = Source(
        kind="merchant",
        reference=f"Merchant BIOS attestation: {note}"[:140],
        checked_at=checked_at,
    )
    updated_spec = part.spec.model_copy(update={"installed_bios": override.installed_bios})
    return part.model_copy(
        update={
            "spec": updated_spec,
            "evidence": (*part.evidence, attestation_source),
        }
    )


def load_catalog(engine: Engine, shop: str) -> LoadedCatalog:
    with engine.connect() as tx:
        row = (
            tx.execute(
                text("""SELECT snapshot::text AS snapshot_text, dirty, updated_at, observed_at
                        FROM catalogs WHERE shop_domain=:s"""),
                {"s": shop},
            )
            .mappings()
            .one_or_none()
        )
        if row is None or row["snapshot_text"] is None:
            raise CatalogUnavailable("No catalog snapshot published for this shop")
        override_rows = (
            tx.execute(
                text("""SELECT variant_gid, excluded, installed_bios, attestation_note, attested_at
                        FROM merchant_overrides WHERE shop_domain=:s"""),
                {"s": shop},
            )
            .mappings()
            .all()
        )
    snapshot = Catalog.model_validate_json(row["snapshot_text"])
    overrides = {
        r["variant_gid"]: MerchantOverride(
            variant_gid=r["variant_gid"],
            excluded=bool(r["excluded"]),
            installed_bios=r["installed_bios"],
            attestation_note=r["attestation_note"],
            attested_at=r["attested_at"],
        )
        for r in override_rows
    }
    return LoadedCatalog(
        catalog=snapshot,
        dirty=bool(row["dirty"]),
        updated_at=row["updated_at"],
        observed_at=row["observed_at"],
        overrides=overrides,
    )


def remove(engine: Engine, shop: str) -> None:
    with engine.begin() as tx:
        tx.execute(text("DELETE FROM merchants WHERE shop_domain=:s"), {"s": shop})
