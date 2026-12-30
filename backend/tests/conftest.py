import os
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Tests need a throwaway PostgreSQL/PostGIS database already migrated with Alembic.
os.environ.setdefault("SECRET_KEY", "test-only-secret-key-not-for-production")
os.environ.setdefault("ADMIN_PASSWORD", "TestAdminPassword123")
os.environ.setdefault("INSTANCE_CONFIG_PATH", str(Path(__file__).parents[2] / "config" / "instance.yaml"))
os.environ.setdefault("FILE_STORAGE_PATH", tempfile.mkdtemp())


@pytest.fixture(scope="session")
def client():
    from app.main import app

    with TestClient(app, client=("10.0.0.1", 5000)) as c:
        yield c


@pytest.fixture(scope="session")
def auth(client):
    r = client.post("/api/core/auth/login", json={"username": "admin", "password": os.environ["ADMIN_PASSWORD"]})
    return {"Authorization": f"Bearer {r.json()['token']}"}
