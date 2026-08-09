import json
import os
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from assembly.catalog.sync import Import, normalize
from assembly.config import Settings
from assembly.main import create_app

SHOP = "assembly-fixture.myshopify.com"
FIXTURES = Path(__file__).parent / "fixtures"


def batch(ticket: str, *, observed_at: str = "2026-11-24T12:00:00Z") -> dict:
    actual = json.loads((FIXTURES / "manufacturer-platform.json").read_bytes())["parts"][0]
    mapping = {k: actual[k] for k in ("manufacturer", "model", "spec", "evidence")}
    mapping["schema_version"] = "1"
    variant = dict(
        variant_gid="gid://shopify/ProductVariant/1",
        product_gid="gid://shopify/Product/1",
        price="199.99",
        available=True,
        title="AMD Ryzen 5 7600",
        variant_title="Default Title",
        handle="amd-ryzen-5-7600",
        online_store_url="https://assembly-fixture.myshopify.com/products/amd-ryzen-5-7600",
        inventory_quantity=4,
        mapping_json=json.dumps(mapping),
    )
    return {
        "ticket": ticket,
        "currency": "CAD",
        "observed_at": observed_at,
        "variants": [
            variant,
            variant | {"variant_gid": "gid://shopify/ProductVariant/2", "mapping_json": None},
            variant | {"variant_gid": "gid://shopify/ProductVariant/3", "mapping_json": "{}"},
        ],
    }


def synthetic_desktop_batch(ticket: str, *, observed_at: str = "2026-11-24T12:00:00Z") -> dict:
    fixture = json.loads((FIXTURES / "desktop-synthetic.json").read_bytes())
    variants = []
    for idx, part in enumerate(fixture["parts"], start=1):
        mapping = {
            "schema_version": "1",
            "manufacturer": part["manufacturer"],
            "model": part["model"],
            "spec": part["spec"],
            "evidence": part["evidence"],
            "color": "white" if idx % 2 == 0 else "black",
        }
        variants.append(
            {
                "variant_gid": part["offer"]["variant_gid"],
                "product_gid": part["offer"]["product_gid"],
                "price": f"{part['offer']['price_minor'] / 100:.2f}",
                "available": part["offer"]["available"],
                "title": f"{part['manufacturer']} {part['model']}",
                "handle": part["id"],
                "online_store_url": f"https://assembly-fixture.myshopify.com/products/{part['id']}",
                "inventory_quantity": 5,
                "mapping_json": json.dumps(mapping),
            }
        )
    return {
        "ticket": ticket,
        "currency": "CAD",
        "observed_at": observed_at,
        "variants": variants,
    }


def test_mapping_separates_shopify_offer_from_technical_evidence() -> None:
    data = batch(str(uuid4()))
    result = normalize(SHOP, Import.model_validate_json(json.dumps(data)))
    assert (result.scanned, result.unmapped, len(result.rejected), len(result.parts)) == (
        3,
        1,
        1,
        1,
    )
    assert result.parts[0].offer is not None
    assert result.parts[0].offer.price_minor == 19999
    assert result.parts[0].offer.shop == SHOP
    assert result.parts[0].offer.title == "AMD Ryzen 5 7600"
    assert result.parts[0].completeness == "partial"
    data["variants"].append(data["variants"][0])
    with pytest.raises(ValidationError):
        Import.model_validate_json(json.dumps(data))


def test_synthetic_evidence_policy_is_explicit() -> None:
    data = synthetic_desktop_batch(str(uuid4()))
    parsed = Import.model_validate_json(json.dumps(data))
    strict = normalize(SHOP, parsed, allow_synthetic=False)
    assert len(strict.parts) == 0
    assert len(strict.rejected) == 8

    allowed = normalize(SHOP, parsed, allow_synthetic=True)
    assert len(allowed.parts) == 8
    assert allowed.synthetic == 8
    assert all(part.evidence_classification == "synthetic" for part in allowed.parts)


def test_catalog_routes_require_gateway_identity() -> None:
    with TestClient(create_app(Settings(None, "secret"))) as client:
        assert client.get(f"/internal/shops/{SHOP}/catalog").status_code == 401
        assert client.post(f"/internal/shops/{SHOP}/configure", json={}).status_code == 401
    with TestClient(create_app(Settings(None))) as client:
        assert client.get(f"/internal/shops/{SHOP}/catalog").status_code == 503


@pytest.mark.postgres
def test_transactional_publication_invalidation_retries_and_tenant_isolation() -> None:
    url = os.environ.get("ASSEMBLY_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Requires integration database")
    shops = [f"test-{uuid4().hex}.myshopify.com" for _ in range(2)]
    a, b = [f"/internal/shops/{s}/catalog" for s in shops]
    with TestClient(
        create_app(Settings(url, "test-gateway")), headers={"Authorization": "Bearer test-gateway"}
    ) as client:
        try:
            assert client.get(a).json()["state"] == "empty"
            old = client.post(a + "/begin").json()["ticket"]
            current = client.post(a + "/begin").json()["ticket"]
            assert client.post(a + "/publish", json=batch(old)).status_code == 409
            assert client.post(b + "/publish", json=batch(current)).status_code == 409
            for _ in range(2):
                res = client.post(a + "/publish", json=batch(current))
                assert res.status_code == 200 and res.json()["mapped"] == 1
            pending = client.post(a + "/begin").json()["ticket"]
            event = {"event-id": "inventory-update-1"}
            assert client.post(a + "/invalidate", headers=event).status_code == 200
            assert client.post(a + "/publish", json=batch(pending)).status_code == 409
            assert client.get(a).json()["state"] == "stale"

            now = datetime(2026, 11, 24, 12, 0, 0, tzinfo=UTC)
            next_ticket = client.post(a + "/begin").json()["ticket"]
            assert (
                client.post(
                    a + "/publish", json=batch(next_ticket, observed_at=now.isoformat())
                ).status_code
                == 200
            )
            # Duplicate event does not re-stale a newer snapshot.
            assert client.post(a + "/invalidate", headers=event).status_code == 200
            assert client.get(a).json()["state"] == "published"

            # Out-of-order event strictly older than snapshot observation does not stale it.
            older = (now - timedelta(seconds=30)).isoformat()
            assert (
                client.post(
                    a + "/invalidate",
                    headers={
                        "event-id": "older-event-1",
                        "x-shopify-topic": "products/update",
                        "x-shopify-triggered-at": older,
                    },
                ).status_code
                == 200
            )
            assert client.get(a).json()["state"] == "published"

            # Newer event stales the published snapshot.
            newer = (now + timedelta(seconds=10)).isoformat()
            assert (
                client.post(
                    a + "/invalidate",
                    headers={
                        "event-id": "newer-event-1",
                        "x-shopify-topic": "inventory_levels/update",
                        "x-shopify-triggered-at": newer,
                    },
                ).status_code
                == 200
            )
            assert client.get(a).json()["state"] == "stale"
            assert client.get(b).json()["state"] == "empty"
        finally:
            assert client.delete(a).status_code == 200
            assert client.get(a).json()["state"] == "empty"


@pytest.mark.postgres
def test_shop_configure_overrides_and_cart_revalidation() -> None:
    url = os.environ.get("ASSEMBLY_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Requires integration database")
    shop_a = f"test-{uuid4().hex}.myshopify.com"
    shop_b = f"test-{uuid4().hex}.myshopify.com"
    with TestClient(
        create_app(
            Settings(url, "test-gateway", allow_synthetic_catalog=True, synthetic_shop=shop_a)
        ),
        headers={"Authorization": "Bearer test-gateway"},
    ) as client:
        try:
            ticket = client.post(f"/internal/shops/{shop_a}/catalog/begin").json()["ticket"]
            pub = client.post(
                f"/internal/shops/{shop_a}/catalog/publish",
                json=synthetic_desktop_batch(ticket, observed_at=datetime.now(UTC).isoformat()),
            )
            assert pub.status_code == 200
            assert pub.json()["synthetic"] == 8

            # Shop B cannot access Shop A's catalog.
            assert (
                client.post(
                    f"/internal/shops/{shop_b}/configure", json={"budget_minor": 90000}
                ).status_code
                == 409
            )

            # Saving unrelated exclusion changes must preserve the evidence time.
            board = next(
                v["variant_gid"]
                for v in synthetic_desktop_batch(ticket)["variants"]
                if json.loads(v["mapping_json"])["spec"]["kind"] == "motherboard"
            )
            route = f"/internal/shops/{shop_a}/catalog/overrides"
            fields = {
                "variant_gid": board,
                "excluded": False,
                "installed_bios": "test-bios",
                "attestation_note": "Physical inspection test fixture",
            }
            first = client.post(route, json=fields)
            assert first.status_code == 200
            stamped = first.json()["attested_at"]
            assert stamped is not None
            saved = client.post(route, json=fields | {"excluded": True})
            assert saved.status_code == 200 and saved.json()["attested_at"] == stamped
            cleared = client.post(route, json={"variant_gid": board, "excluded": False})
            assert cleared.status_code == 200
            assert cleared.json()["attested_at"] is None
            assert cleared.json()["installed_bios"] is None

            # A different tenant cannot opt into the fixture policy via its input.
            other_ticket = client.post(f"/internal/shops/{shop_b}/catalog/begin").json()["ticket"]
            other = client.post(
                f"/internal/shops/{shop_b}/catalog/publish",
                json=synthetic_desktop_batch(other_ticket),
            )
            assert other.status_code == 200 and other.json()["mapped"] == 0

            # Configure Shop A.
            cfg = client.post(
                f"/internal/shops/{shop_a}/configure",
                json={"budget_minor": 90000, "min_memory_gb": 32, "require_wifi": True},
            )
            assert cfg.status_code == 200, cfg.text
            body = cfg.json()
            assert body["status"] == "optimal"
            assert body["termination"] == "exhausted"
            assert len(body["solutions"]) == 1
            sol = body["solutions"][0]
            assert sol["verification"]["total_minor"] == 80000
            disclosures = sol["explanation"]["evidence_disclosures"]
            assert "synthetic test inventory" in disclosures[0].lower()

            # Valid cart revalidation with live Shopify observations.
            selected = sol["part_ids"]
            live_offers = [
                {
                    "variant_gid": gid,
                    "price": "100.00",
                    "available": True,
                    "title": f"Part {idx}",
                    "inventory_quantity": 5,
                }
                for idx, gid in enumerate(selected, start=1)
            ]
            cart_ok = client.post(
                f"/internal/shops/{shop_a}/cart/validate",
                json={
                    "variant_gids": selected,
                    "budget_minor": 90000,
                    "min_memory_gb": 32,
                    "require_wifi": True,
                    "live_currency": "CAD",
                    "live_offers": live_offers,
                },
            )
            assert cart_ok.status_code == 200, cart_ok.text
            assert cart_ok.json()["valid"] is True
            assert len(cart_ok.json()["lines"]) == 8

            cart_route = f"/internal/shops/{shop_a}/cart/validate"
            cart_body = {
                "variant_gids": selected,
                "budget_minor": 90000,
                "live_currency": "CAD",
                "live_offers": live_offers,
                "expected_catalog_updated_at": body["updated_at"],
            }
            republished = client.post(
                cart_route,
                json=cart_body | {"expected_catalog_updated_at": "2020-01-01T00:00:00Z"},
            )
            assert republished.status_code == 200
            assert republished.json()["valid"] is False
            assert republished.json()["lines"] == []
            assert "catalog changed" in republished.json()["changes"][0].lower()

            for observations in (
                [],
                [live_offers[0] | {"inventory_quantity": 0}, *live_offers[1:]],
                [live_offers[0] | {"inventory_quantity": None}, *live_offers[1:]],
            ):
                unavailable = client.post(
                    cart_route, json=cart_body | {"live_offers": observations}
                )
                assert unavailable.status_code == 200
                assert unavailable.json()["valid"] is False
                assert unavailable.json()["availability_changed"] is True
                assert unavailable.json()["lines"] == []

            excluded_brand = sol["parts"][0]["manufacturer"]
            cart_excluded = client.post(
                cart_route, json=cart_body | {"excluded_manufacturers": [excluded_brand.lower()]}
            )
            assert cart_excluded.status_code == 200
            assert cart_excluded.json()["valid"] is False

            # Price spike over budget blocks cart validation.
            spiked_offers = list(live_offers)
            spiked_offers[0] = spiked_offers[0] | {"price": "250.00"}
            cart_over = client.post(
                f"/internal/shops/{shop_a}/cart/validate",
                json={
                    "variant_gids": selected,
                    "budget_minor": 90000,
                    "min_memory_gb": 32,
                    "require_wifi": True,
                    "expected_prices": {selected[0]: 10000},
                    "live_currency": "CAD",
                    "live_offers": spiked_offers,
                },
            )
            assert cart_over.status_code == 200
            assert cart_over.json()["valid"] is False
            assert cart_over.json()["price_changed"] is True

            # Merchant excludes one variant -> configure becomes infeasible.
            ov = client.post(
                f"/internal/shops/{shop_a}/catalog/overrides",
                json={
                    "variant_gid": selected[0],
                    "excluded": True,
                },
            )
            assert ov.status_code == 200
            assert ov.json()["status"]["excluded_count"] == 1
            cfg_excluded = client.post(
                f"/internal/shops/{shop_a}/configure",
                json={"budget_minor": 90000},
            )
            assert cfg_excluded.status_code == 200
            assert cfg_excluded.json()["status"] == "infeasible"
            assert cfg_excluded.json()["solutions"] == []
            stale = client.post(
                f"/internal/shops/{shop_a}/catalog/invalidate", headers={"event-id": "stale"}
            )
            assert stale.status_code == 200
            assert client.post(f"/internal/shops/{shop_a}/configure", json={}).status_code == 409
        finally:
            client.delete(f"/internal/shops/{shop_a}/catalog")
            client.delete(f"/internal/shops/{shop_b}/catalog")
