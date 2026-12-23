from __future__ import annotations

import os
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text

BACKEND_DIR = Path(__file__).resolve().parents[1]
TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL", "postgresql+psycopg://postgres@127.0.0.1:5432/nookspace_test"
)
if "neon.tech" in TEST_DATABASE_URL or "render.com" in TEST_DATABASE_URL:
    raise RuntimeError("Refusing to run destructive tests against a hosted database")

# Settings are imported by the application after conftest loads, so these values
# take precedence over any local dotenv file.
os.environ["DATABASE_URL"] = TEST_DATABASE_URL
os.environ["ENVIRONMENT"] = "test"
os.environ["JWT_SECRET"] = "test-secret-key-that-is-longer-than-32-characters"
os.environ["CORS_ORIGINS"] = "http://localhost:5173,http://testserver"
os.environ["FRONTEND_BASE_URL"] = "http://localhost:5173"
# Tests never contact Resend. Flows that need delivery inject a fake sender.
os.environ["RESEND_API_KEY"] = ""
os.environ["EMAIL_FROM"] = ""

TRUNCATE_TABLES = (
    "room_equipment, reservations, room_closures, holidays, equipment, "
    "rooms, university_email_tokens, password_reset_tokens, users"
)


@pytest.fixture(scope="session")
def migrated_database():
    admin_engine = create_engine(TEST_DATABASE_URL, isolation_level="AUTOCOMMIT")
    with admin_engine.connect() as connection:
        connection.execute(text("DROP SCHEMA IF EXISTS public CASCADE"))
        connection.execute(text("CREATE SCHEMA public"))
    admin_engine.dispose()

    from alembic import command
    from alembic.config import Config

    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND_DIR / "migrations"))
    config.set_main_option("sqlalchemy.url", TEST_DATABASE_URL.replace("%", "%%"))
    command.upgrade(config, "head")
    yield


@pytest.fixture(autouse=True)
def clean_database(request):
    if "integration" not in Path(str(request.fspath)).parts:
        yield
        return
    request.getfixturevalue("migrated_database")
    from app.db.session import engine

    with engine.begin() as connection:
        connection.execute(text(f"TRUNCATE TABLE {TRUNCATE_TABLES} RESTART IDENTITY CASCADE"))
    yield


@pytest.fixture
def client():
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


@pytest.fixture(autouse=True)
def reset_auth_rate_limiter():
    from app.core.rate_limit import auth_rate_limiter

    auth_rate_limiter.reset_all()
    yield
    auth_rate_limiter.reset_all()
