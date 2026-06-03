import json
from pathlib import Path

from fastapi.testclient import TestClient

from assembly.config import Settings
from assembly.main import create_app

DATA = (Path(__file__).parent / "fixtures/desktop-synthetic.json").read_text()


def test_http_entry_points_accept_normal_json() -> None:
    with TestClient(create_app(Settings(None))) as client:
        draft = client.post("/v1/intent", json={"text": "Gaming under CAD 900"})
        assert draft.status_code == 200 and draft.json()["needs_review"] is True
        build = json.loads(DATA)
        verify = client.post("/v1/verify", json=build)
        assert verify.status_code == 200, verify.text
        assert verify.json()["status"] == "compatible"
        build["catalog"] = build.pop("parts")
        solve = client.post("/v1/optimize", json=build)
        assert solve.status_code == 200, solve.text
        assert solve.json()["solutions"][0]["verification"]["total_minor"] == 80000


def test_size_and_schema_failures() -> None:
    with TestClient(create_app(Settings(None))) as client:
        assert client.post("/v1/intent", content=b"x" * (4 * 1024 * 1024 + 1)).status_code == 413
        invalid = client.post("/v1/intent", json={"text": "", "secret": "PRIVATE"})
        assert invalid.status_code == 422 and "PRIVATE" not in invalid.text
