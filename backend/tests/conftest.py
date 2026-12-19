import os
from datetime import datetime, timezone

import pytest

# Por defecto SQLite en memoria. Para probar contra PostgreSQL:
#   $env:TEST_DATABASE_URL = "postgresql://postgres@127.0.0.1:55432/danna_test"
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL") or "sqlite://"
os.environ["JWT_SECRET"] = "test-secret-key-only-for-pytest-0123456789abcdef"
os.environ["AUTO_CREATE_TABLES"] = "true"

from fastapi.testclient import TestClient  # noqa: E402

from app import clock  # noqa: E402
from app.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import Role, User  # noqa: E402
from app.rate_limit import login_limiter  # noqa: E402
from app.security import hash_password  # noqa: E402

PASSWORD = "ClaveSegura1"


@pytest.fixture(autouse=True)
def clean_database():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    login_limiter.clear_all()

    db = SessionLocal()
    db.add(
        User(
            username="dueno",
            full_name="Dueña Danna",
            role=Role.OWNER.value,
            password_hash=hash_password(PASSWORD),
            active=True,
        )
    )
    db.add(
        User(
            username="cajero",
            full_name="Carlos Cajero",
            role=Role.CASHIER.value,
            password_hash=hash_password(PASSWORD),
            active=True,
        )
    )
    db.commit()
    db.close()
    yield


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


def login_staff(client: TestClient, username: str) -> dict[str, str]:
    response = client.post(
        "/api/auth/staff/login", json={"username": username, "password": PASSWORD}
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


@pytest.fixture
def owner_headers(client):
    return login_staff(client, "dueno")


@pytest.fixture
def cashier_headers(client):
    return login_staff(client, "cajero")


@pytest.fixture
def business_clock(monkeypatch):
    state = {"now": datetime(2026, 1, 15, 15, 0, tzinfo=timezone.utc)}
    monkeypatch.setattr(clock, "now_utc", lambda: state["now"])
    return state
