import os

import pytest
from fastapi.testclient import TestClient

from assembly.config import Settings
from assembly.main import create_app


def test_liveness_independent_of_database() -> None:
    with TestClient(create_app(Settings(None))) as client:
        assert client.get("/health/live").json() == {"status": "ok"}
        response = client.get("/health/ready")
        assert response.status_code == 503
        assert response.json() == {"status": "unavailable"}


def test_database_outage_does_not_disclose_connection_details() -> None:
    with TestClient(create_app(Settings("postgresql+psycopg://test@127.0.0.1:1/test"))) as client:
        response = client.get("/health/ready")
        assert response.status_code == 503
        assert response.json() == {"status": "unavailable"}


@pytest.mark.postgres
def test_migrated_database_is_ready() -> None:
    if not os.environ.get("ASSEMBLY_TEST_DATABASE_URL"):
        pytest.skip("Set ASSEMBLY_TEST_DATABASE_URL to a migrated PostgreSQL database")
    with TestClient(create_app(Settings(os.environ["ASSEMBLY_TEST_DATABASE_URL"]))) as client:
        response = client.get("/health/ready")
        assert response.status_code == 200
        assert response.json() == {"status": "ready"}
