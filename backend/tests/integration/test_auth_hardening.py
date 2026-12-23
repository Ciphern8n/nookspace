from __future__ import annotations

from app.core.config import settings
from app.core.rate_limit import auth_rate_limiter
from tests.helpers import DEFAULT_PASSWORD, auth_headers, register_customer


def _login(client, email: str, password: str = DEFAULT_PASSWORD):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def test_failed_logins_are_rate_limited_per_email_and_address(client, monkeypatch) -> None:
    monkeypatch.setattr(settings, "auth_login_max_failures", 2)
    monkeypatch.setattr(settings, "auth_login_window_seconds", 60)
    register_customer(client, email="throttle@test.dz")

    first = _login(client, "throttle@test.dz", "WrongPassword1!")
    second = _login(client, "throttle@test.dz", "WrongPassword2!")
    assert first.status_code == 401
    assert second.status_code == 401

    blocked = _login(client, "throttle@test.dz")
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "LOGIN_RATE_LIMITED"
    assert int(blocked.headers["Retry-After"]) >= 1
    assert blocked.json()["error"]["fields"][0]["field"] == "password"

    # Other accounts are not affected by this email's throttle.
    register_customer(client, email="other-throttle@test.dz")
    assert _login(client, "other-throttle@test.dz").status_code == 200

    auth_rate_limiter.reset_all()
    allowed = _login(client, "throttle@test.dz")
    assert allowed.status_code == 200, allowed.text


def test_successful_login_clears_failed_attempt_counter(client, monkeypatch) -> None:
    monkeypatch.setattr(settings, "auth_login_max_failures", 2)
    monkeypatch.setattr(settings, "auth_login_window_seconds", 60)
    register_customer(client, email="reset-counter@test.dz")

    assert _login(client, "reset-counter@test.dz", "WrongPassword1!").status_code == 401
    assert _login(client, "reset-counter@test.dz").status_code == 200
    assert _login(client, "reset-counter@test.dz", "WrongPassword1!").status_code == 401
    assert _login(client, "reset-counter@test.dz").status_code == 200


def test_registration_attempts_are_rate_limited_per_address(client, monkeypatch) -> None:
    monkeypatch.setattr(settings, "auth_register_max_attempts", 1)
    monkeypatch.setattr(settings, "auth_register_window_seconds", 3600)
    register_customer(client, email="register-once@test.dz")

    blocked = client.post(
        "/api/auth/register",
        json={
            "full_name": "Second Customer",
            "email": "register-twice@test.dz",
            "password": DEFAULT_PASSWORD,
        },
    )
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "REGISTER_RATE_LIMITED"
    assert int(blocked.headers["Retry-After"]) >= 1


def test_cookie_session_is_optional_and_authenticates_without_bearer(client, monkeypatch) -> None:
    email = "cookie-mode@test.dz"
    register_customer(client, email=email)
    client.cookies.clear()

    default_login = _login(client, email)
    assert default_login.status_code == 200
    assert settings.auth_cookie_name not in default_login.cookies

    client.cookies.clear()
    monkeypatch.setattr(settings, "auth_cookie_enabled", True)

    login = _login(client, email)
    assert login.status_code == 200
    set_cookie = login.headers.get("set-cookie", "")
    assert f"{settings.auth_cookie_name}=" in set_cookie
    assert "httponly" in set_cookie.lower()
    assert "path=/" in set_cookie.lower()
    assert "samesite=lax" in set_cookie.lower()
    assert "secure" not in set_cookie.lower()

    # No Authorization header: the HttpOnly cookie alone authenticates the request.
    me = client.get("/api/auth/me")
    assert me.status_code == 200, me.text
    assert me.json()["email"] == email

    # Bearer tokens keep working while cookie mode is enabled.
    bearer = client.get("/api/auth/me", headers=auth_headers(login.json()["access_token"]))
    assert bearer.status_code == 200

    logout = client.post("/api/auth/logout")
    assert logout.status_code == 200
    logout_cookie = logout.headers.get("set-cookie", "").lower()
    assert settings.auth_cookie_name in logout_cookie
    assert "max-age=0" in logout_cookie
    assert client.get("/api/auth/me").status_code == 401


def test_cookie_secure_is_forced_for_samesite_none(client, monkeypatch) -> None:
    monkeypatch.setattr(settings, "auth_cookie_samesite", "none")
    monkeypatch.setattr(settings, "auth_cookie_secure", False)
    assert settings.cookie_secure_effective is True

    monkeypatch.setattr(settings, "auth_cookie_samesite", "lax")
    assert settings.cookie_secure_effective is False
