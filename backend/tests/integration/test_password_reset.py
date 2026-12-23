from __future__ import annotations

from datetime import timedelta
from urllib.parse import parse_qs, urlparse

import pytest
from sqlalchemy import func, select

from app.core.dates import now_utc
from app.db.session import SessionLocal
from app.integrations.resend_client import EmailDeliveryError
from app.models.password_reset_token import PasswordResetToken
from app.services import email_service
from app.services.password_reset_service import hash_reset_token
from tests.helpers import DEFAULT_PASSWORD, create_manager_headers, register_customer

NEW_PASSWORD = "BrandNewPass1!"


@pytest.fixture
def outbox(monkeypatch) -> list[dict]:
    messages: list[dict] = []

    def fake_send(*, to_email: str, full_name: str, raw_token: str, expires_minutes: int) -> None:
        messages.append(
            {
                "to_email": to_email,
                "full_name": full_name,
                "raw_token": raw_token,
                "expires_minutes": expires_minutes,
                "url": email_service.build_password_reset_url(raw_token),
            }
        )

    monkeypatch.setattr(email_service, "send_password_reset_email", fake_send)
    return messages


def _trigger(client, manager_headers: dict[str, str], user_id: int):
    return client.post(f"/api/admin/users/{user_id}/password-reset", headers=manager_headers)


def _confirm(client, token: str, new_password: str = NEW_PASSWORD):
    return client.post(
        "/api/auth/reset-password", json={"token": token, "new_password": new_password}
    )


def _token_from(message: dict) -> str:
    parsed = urlparse(message["url"])
    assert parsed.path == "/reset-password"
    return parse_qs(parsed.query)["reset_token"][0]


def _login(client, email: str, password: str = DEFAULT_PASSWORD):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def _reset_token_count() -> int:
    with SessionLocal() as db:
        return int(db.scalar(select(func.count(PasswordResetToken.id))) or 0)


def test_manager_triggered_reset_changes_password_and_revokes_sessions(client, outbox) -> None:
    manager_headers = create_manager_headers(client)
    email = "reset-flow@test.dz"
    customer = register_customer(client, email=email)
    target_id = customer["user"]["id"]

    anonymous = client.post(f"/api/admin/users/{target_id}/password-reset")
    assert anonymous.status_code == 401

    forbidden = _trigger(client, customer["headers"], target_id)
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "FORBIDDEN"

    missing = _trigger(client, manager_headers, 999_999)
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "USER_NOT_FOUND"

    requested = _trigger(client, manager_headers, target_id)
    assert requested.status_code == 202, requested.text
    body = requested.json()
    assert body == {"message": "Password reset email sent.", "expires_in_minutes": 30}
    assert len(outbox) == 1
    message = outbox[0]
    assert message["to_email"] == email
    assert message["expires_minutes"] == 30
    raw_token = _token_from(message)
    assert len(raw_token) >= 40
    assert raw_token not in requested.text

    with SessionLocal() as db:
        rows = list(db.scalars(select(PasswordResetToken)).all())
        assert len(rows) == 1
        stored = rows[0]
        assert stored.user_id == target_id
        assert stored.token_hash == hash_reset_token(raw_token)
        assert stored.token_hash != raw_token
        assert stored.expires_at > now_utc()
        assert stored.used_at is None

    invalid = _confirm(client, "not-a-real-token")
    assert invalid.status_code == 400
    assert invalid.json()["error"]["code"] == "INVALID_RESET_TOKEN"

    confirm = _confirm(client, raw_token)
    assert confirm.status_code == 200, confirm.text
    assert confirm.json()["message"] == "Password updated. Sign in with your new password."

    reused = _confirm(client, raw_token)
    assert reused.status_code == 409
    assert reused.json()["error"]["code"] == "RESET_TOKEN_USED"

    old_credentials = _login(client, email)
    assert old_credentials.status_code == 401
    new_credentials = _login(client, email, NEW_PASSWORD)
    assert new_credentials.status_code == 200, new_credentials.text

    revoked = client.get("/api/auth/me", headers=customer["headers"])
    assert revoked.status_code == 401
    assert revoked.json()["error"]["code"] == "TOKEN_REVOKED"

    refreshed = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {new_credentials.json()['access_token']}"},
    )
    assert refreshed.status_code == 200


def test_reset_tokens_are_superseded_expire_and_require_active_account(client, outbox) -> None:
    manager_headers = create_manager_headers(client)
    email = "reset-edge@test.dz"
    customer = register_customer(client, email=email)
    target_id = customer["user"]["id"]

    first = _trigger(client, manager_headers, target_id)
    assert first.status_code == 202
    second = _trigger(client, manager_headers, target_id)
    assert second.status_code == 202
    assert len(outbox) == 2
    first_token = _token_from(outbox[0])
    second_token = _token_from(outbox[1])

    superseded = _confirm(client, first_token)
    assert superseded.status_code == 409
    assert superseded.json()["error"]["code"] == "RESET_TOKEN_USED"

    with SessionLocal() as db:
        token = db.scalar(
            select(PasswordResetToken).where(
                PasswordResetToken.token_hash == hash_reset_token(second_token)
            )
        )
        assert token is not None
        token.expires_at = now_utc() - timedelta(minutes=1)
        db.commit()

    expired = _confirm(client, second_token)
    assert expired.status_code == 400
    assert expired.json()["error"]["code"] == "RESET_TOKEN_EXPIRED"

    third = _trigger(client, manager_headers, target_id)
    assert third.status_code == 202
    third_token = _token_from(outbox[2])

    disabled = client.patch(
        f"/api/admin/users/{target_id}", json={"is_active": False}, headers=manager_headers
    )
    assert disabled.status_code == 200

    blocked_trigger = _trigger(client, manager_headers, target_id)
    assert blocked_trigger.status_code == 409
    assert blocked_trigger.json()["error"]["code"] == "ACCOUNT_DISABLED"

    blocked_confirm = _confirm(client, third_token)
    assert blocked_confirm.status_code == 403
    assert blocked_confirm.json()["error"]["code"] == "ACCOUNT_DISABLED"

    weak = _confirm(client, third_token, "short")
    assert weak.status_code == 422


def test_password_reset_fails_closed_when_email_delivery_is_unavailable(
    client, monkeypatch
) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(client, email="reset-delivery@test.dz")
    target_id = customer["user"]["id"]
    before = _reset_token_count()

    def failing_send(**_kwargs) -> None:
        raise EmailDeliveryError("Resend is not configured.")

    monkeypatch.setattr(email_service, "send_password_reset_email", failing_send)
    response = _trigger(client, manager_headers, target_id)
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "EMAIL_DELIVERY_UNAVAILABLE"
    assert _reset_token_count() == before
