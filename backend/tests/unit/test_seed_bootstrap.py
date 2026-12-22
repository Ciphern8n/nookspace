from __future__ import annotations

import pytest

from app.core.config import Settings
from scripts.seed import _validated_manager_bootstrap, seed_demo_data


def _settings(**overrides: str) -> Settings:
    values = {
        "database_url": "postgresql://user:pass@localhost:5432/nookspace",
        "jwt_secret": "x" * 32,
        "environment": "production",
    }
    values.update(overrides)
    return Settings(**values)


def test_demo_seed_is_rejected_in_production() -> None:
    with pytest.raises(RuntimeError, match="disabled when ENVIRONMENT=production"):
        seed_demo_data(None, settings=_settings())  # type: ignore[arg-type]


def test_production_bootstrap_requires_manager_credentials() -> None:
    with pytest.raises(SystemExit, match="MANAGER_EMAIL and MANAGER_PASSWORD"):
        _validated_manager_bootstrap(_settings())


def test_production_bootstrap_rejects_demo_passwords() -> None:
    with pytest.raises(SystemExit, match="must not reuse a demo password"):
        _validated_manager_bootstrap(
            _settings(manager_email="ops@example.com", manager_password="Manager123!")
        )


def test_production_bootstrap_validates_email_and_password_length() -> None:
    with pytest.raises(SystemExit, match="valid email address"):
        _validated_manager_bootstrap(
            _settings(manager_email="not-an-email", manager_password="long-enough-secret")
        )
    with pytest.raises(SystemExit, match="between 8 and 128 characters"):
        _validated_manager_bootstrap(
            _settings(manager_email="ops@example.com", manager_password="short")
        )


def test_production_bootstrap_normalizes_manager_identity() -> None:
    email, password, full_name = _validated_manager_bootstrap(
        _settings(
            manager_email="  Ops@Example.com ",
            manager_password="long-enough-secret",
            manager_full_name="",
        )
    )
    assert email == "ops@example.com"
    assert password == "long-enough-secret"
    assert full_name == "NookSpace Manager"
