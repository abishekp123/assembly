import json
import os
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


def batch(ticket: str) -> dict:
    actual = json.loads((FIXTURES / "manufacturer-platform.json").read_bytes())["parts"][0]
    mapping = {k: actual[k] for k in ("manufacturer", "model", "spec", "evidence")}
    mapping["schema_version"] = "1"
    variant = dict(
        variant_gid="gid://shopify/ProductVariant/1",
        product_gid="gid://shopify/Product/1",
        price="199.99",
        available=True,
        mapping_json=json.dumps(mapping),
    )
    return {
        "ticket": ticket,
        "currency": "CAD",
        "observed_at": "2026-11-24T12:00:00Z",
        "variants": [
            variant,
            variant | {"variant_gid": "gid://shopify/ProductVariant/2", "mapping_json": None},
            variant | {"variant_gid": "gid://shopify/ProductVariant/3", "mapping_json": "{}"},
        ],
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
    assert result.parts[0].offer.price_minor == 19999
    assert result.parts[0].offer.shop == SHOP
    assert result.parts[0].completeness == "partial"
    data["variants"].append(data["variants"][0])
    with pytest.raises(ValidationError):
        Import.model_validate_json(json.dumps(data))


def test_catalog_routes_require_gateway_identity() -> None:
    with TestClient(create_app(Settings(None, "secret"))) as client:
        assert client.get(f"/internal/shops/{SHOP}/catalog").status_code == 401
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
            next_ticket = client.post(a + "/begin").json()["ticket"]
            assert client.post(a + "/publish", json=batch(next_ticket)).status_code == 200
            assert client.post(a + "/invalidate", headers=event).status_code == 200
            assert client.get(a).json()["state"] == "published"
            assert client.get(b).json()["state"] == "empty"
        finally:
            assert client.delete(a).status_code == 200
            assert client.get(a).json()["state"] == "empty"
