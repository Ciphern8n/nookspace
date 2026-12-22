from __future__ import annotations

import pytest

from app.core.config import Settings
from app.models import User, UserRole
from scripts.seed import (
    _demo_seed_allowed,
    _validated_manager_bootstrap,
    seed_demo_data,
    seed_production_manager,
)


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


@pytest.mark.parametrize("environment", ["production", "PROD", " production ", "prod\n"])
def test_production_detection_normalizes_environment(environment: str) -> None:
    assert _settings(environment=environment).is_production is True


@pytest.mark.parametrize("environment", ["development", "DEV", " local ", "test"])
def test_demo_seed_is_allowed_in_demo_environments(environment: str) -> None:
    assert _demo_seed_allowed(_settings(environment=environment)) is True


@pytest.mark.parametrize("environment", ["staging", "prodution", "", "production-ish"])
def test_demo_seed_rejects_unrecognized_environments(environment: str) -> None:
    assert _demo_seed_allowed(_settings(environment=environment)) is False
    with pytest.raises(RuntimeError, match="only allowed for development"):
        seed_demo_data(None, settings=_settings(environment=environment))  # type: ignore[arg-type]


@pytest.mark.parametrize("password", ["Manager123!", "manager123!", "STUDENT123!"])
def test_production_bootstrap_rejects_demo_passwords_case_insensitively(password: str) -> None:
    with pytest.raises(SystemExit, match="must not reuse a demo password"):
        _validated_manager_bootstrap(
            _settings(manager_email="ops@example.com", manager_password=password)
        )


def test_production_bootstrap_rejects_demo_email() -> None:
    with pytest.raises(SystemExit, match="demo email address"):
        _validated_manager_bootstrap(
            _settings(
                manager_email="  Manager@NookSpace.dz ",
                manager_password="long-enough-secret",
            )
        )


def test_production_bootstrap_rejects_whitespace_only_password() -> None:
    with pytest.raises(SystemExit, match="blank or whitespace"):
        _validated_manager_bootstrap(
            _settings(manager_email="ops@example.com", manager_password="        ")
        )


def test_production_bootstrap_rejects_overlong_full_name() -> None:
    with pytest.raises(SystemExit, match="at most 120 characters"):
        _validated_manager_bootstrap(
            _settings(
                manager_email="ops@example.com",
                manager_password="long-enough-secret",
                manager_full_name="x" * 121,
            )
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


class _FakeScalars:
    def __init__(self, values: list[str]) -> None:
        self.values = values

    def all(self) -> list[str]:
        return self.values


class _FakeSession:
    def __init__(
        self, existing: User | None = None, active_demo_emails: list[str] | None = None
    ) -> None:
        self.existing = existing
        self.active_demo_emails = active_demo_emails or []

    def scalars(self, *args: object, **kwargs: object) -> _FakeScalars:
        return _FakeScalars(self.active_demo_emails)

    def scalar(self, *args: object, **kwargs: object) -> User | None:
        return self.existing


def _existing_manager(*, is_active: bool = True) -> User:
    return User(
        full_name="Existing Manager",
        email="ops@example.com",
        password_hash="hash",
        role=UserRole.MANAGER.value,
        is_active=is_active,
    )


def test_production_bootstrap_leaves_active_manager_unchanged() -> None:
    existing = _existing_manager()
    returned = seed_production_manager(
        _FakeSession(existing=existing),  # type: ignore[arg-type]
        _settings(manager_email="ops@example.com", manager_password="long-enough-secret"),
    )
    assert returned is existing


def test_production_bootstrap_refuses_inactive_manager() -> None:
    with pytest.raises(SystemExit, match="inactive"):
        seed_production_manager(
            _FakeSession(existing=_existing_manager(is_active=False)),  # type: ignore[arg-type]
            _settings(manager_email="ops@example.com", manager_password="long-enough-secret"),
        )


def test_production_bootstrap_refuses_existing_customer() -> None:
    customer = User(
        full_name="Existing Customer",
        email="ops@example.com",
        password_hash="hash",
        role=UserRole.CUSTOMER.value,
        is_active=True,
    )
    with pytest.raises(SystemExit, match="already exists with role CUSTOMER"):
        seed_production_manager(
            _FakeSession(existing=customer),  # type: ignore[arg-type]
            _settings(manager_email="ops@example.com", manager_password="long-enough-secret"),
        )


def test_production_bootstrap_warns_about_active_demo_accounts(
    capsys: pytest.CaptureFixture[str],
) -> None:
    existing = _existing_manager()
    seed_production_manager(
        _FakeSession(existing=existing, active_demo_emails=["manager@nookspace.dz"]),  # type: ignore[arg-type]
        _settings(manager_email="ops@example.com", manager_password="long-enough-secret"),
    )
    captured = capsys.readouterr()
    assert "active demo accounts" in captured.err
    assert "manager@nookspace.dz" in captured.err
