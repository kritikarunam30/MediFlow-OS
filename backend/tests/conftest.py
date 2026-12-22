"""Tests run against a throwaway database built by the real migrations.

SQLite by default; set TEST_DATABASE_URL to run the same tests on Postgres.
Provider keys are blanked first, so no test can reach a paid or external service.
"""

import os
import sys
import tempfile
from pathlib import Path

BACKEND = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND))

for name in (
    "GEMINI_API_KEY", "GEMINI_API_KEYS", "GROQ_API_KEY", "GROK_API_KEY", "XAI_API_KEY",
    "IBM_SPEECH_TO_TEXT_API_KEY", "IBM_SPEECH_TO_TEXT_URL",
    "TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_WHATSAPP_NUMBER", "WHATSAPP_ENABLED",
    "DEMO_MODE", "SEED_PASSWORD",
):
    os.environ[name] = ""
os.environ["ENVIRONMENT"] = "test"
os.environ["SECRET_KEY"] = "test-only-key-that-is-long-enough-to-sign"
_dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
os.environ["DATABASE_URL"] = os.environ.get("TEST_DATABASE_URL") or f"sqlite:///{_dir.name}/test.db"

import pytest  # noqa: E402
from alembic import command  # noqa: E402
from alembic.config import Config  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import rate_limit  # noqa: E402
from database.connection import Base, SessionLocal, engine  # noqa: E402
from main import app  # noqa: E402
from scripts.seed import seed  # noqa: E402

PASSWORD = "fictional-pass-1"


@pytest.fixture(scope="session", autouse=True)
def schema():
    command.upgrade(Config(str(BACKEND / "alembic.ini")), "head")
    yield
    engine.dispose()


@pytest.fixture(autouse=True)
def fresh_data(schema):
    for limiter in rate_limit.ALL_LIMITERS:
        limiter.reset()
    with SessionLocal() as db:
        for table in reversed(Base.metadata.sorted_tables):
            db.execute(table.delete())
        db.commit()
        seed(db, PASSWORD)


@pytest.fixture
def db():
    with SessionLocal() as session:
        yield session


@pytest.fixture
def anonymous():
    return TestClient(app)


@pytest.fixture
def sign_in():
    """sign_in("lakshmi") returns a client that is logged in as that user."""

    def _sign_in(username: str) -> TestClient:
        client = TestClient(app)
        response = client.post("/api/auth/login", json={"username": username, "password": PASSWORD})
        assert response.status_code == 200, response.text
        client.headers["Authorization"] = f"Bearer {response.json()['token']}"
        client.user = response.json()["user"]
        return client

    return _sign_in
