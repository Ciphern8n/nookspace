from __future__ import annotations

from datetime import timedelta
from urllib.parse import parse_qs, urlparse

import pytest
from sqlalchemy import select

from app.core.dates import now_utc
from app.db.session import SessionLocal
from app.models.email_token import UniversityEmailToken
from app.models.user import User
from app.services import email_service
from app.services.verification_service import hash_verification_token
from tests.helpers import (
    booking_payload,
    create_manager_headers,
    create_room,
    next_open_date,
    register_customer,
)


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
                "url": email_service.build_university_verification_url(raw_token),
            }
        )

    monkeypatch.setattr(email_service, "send_university_verification_email", fake_send)
    return messages


def _save_university_email(client, headers: dict[str, str], email: str) -> dict:
    response = client.patch("/api/users/me", json={"university_email": email}, headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def _request_verification(client, headers: dict[str, str]):
    return client.post("/api/auth/request-university-verification", headers=headers)


def _confirm(client, headers: dict[str, str], token: str):
    return client.post("/api/auth/verify-university-email", json={"token": token}, headers=headers)


def _token_from(message: dict) -> str:
    parsed = urlparse(message["url"])
    assert parsed.path == "/profile"
    return parse_qs(parsed.query)["university_token"][0]


def test_valid_verification_unlocks_backend_discount_and_is_single_use(client, outbox) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(client, email="student@test.dz")
    other = register_customer(client, email="other@test.dz")
    room = create_room(client, manager_headers, name="Verification Room", base_hourly_price=1000)
    date = next_open_date()
    payload = booking_payload(room["id"], date, "13:00", "15:00")

    saved = _save_university_email(client, customer["headers"], "Student@UNIV.dz")
    assert saved["university_email"] == "student@univ.dz"
    assert saved["university_email_verified"] is False

    before = client.post("/api/reservations/quote", json=payload, headers=customer["headers"])
    assert before.status_code == 200
    assert before.json()["university_eligible"] is False
    assert before.json()["discount_amount"] == 0.0
    assert before.json()["final_price"] == 2000.0
    assert before.json()["discount_reasons"] == []

    requested = _request_verification(client, customer["headers"])
    assert requested.status_code == 202, requested.text
    body = requested.json()
    assert body["message"] == "Verification email sent. Check your university inbox."
    assert body["resend_after_seconds"] == 60
    assert body["expires_in_minutes"] == 30
    assert "token" not in body
    assert len(outbox) == 1
    message = outbox[0]
    assert message["to_email"] == "student@univ.dz"
    assert message["expires_minutes"] == 30
    raw_token = _token_from(message)
    assert len(raw_token) >= 40
    assert raw_token not in requested.text

    with SessionLocal() as db:
        rows = list(db.scalars(select(UniversityEmailToken)).all())
        assert len(rows) == 1
        stored = rows[0]
        assert stored.user_id == customer["user"]["id"]
        assert stored.email == "student@univ.dz"
        assert stored.token_hash == hash_verification_token(raw_token)
        assert stored.token_hash != raw_token
        assert raw_token not in stored.token_hash
        assert stored.expires_at > now_utc()
        assert stored.used_at is None

    unauthenticated = _confirm(client, {}, raw_token)
    assert unauthenticated.status_code == 401

    wrong_account = _confirm(client, other["headers"], raw_token)
    assert wrong_account.status_code == 400
    assert wrong_account.json()["error"]["code"] == "INVALID_VERIFICATION_TOKEN"

    still_unverified = client.get("/api/auth/me", headers=customer["headers"])
    assert still_unverified.json()["university_email_verified"] is False

    confirmed = _confirm(client, customer["headers"], raw_token)
    assert confirmed.status_code == 200, confirmed.text
    verified_user = confirmed.json()
    assert verified_user["university_email"] == "student@univ.dz"
    assert verified_user["university_email_verified"] is True
    assert "token_hash" not in verified_user

    with SessionLocal() as db:
        user = db.get(User, customer["user"]["id"])
        assert user is not None
        assert user.university_email_verified is True
        token = db.scalar(select(UniversityEmailToken))
        assert token is not None
        assert token.used_at is not None

    after = client.post("/api/reservations/quote", json=payload, headers=customer["headers"])
    assert after.status_code == 200
    assert after.json()["university_eligible"] is True
    assert after.json()["discount_percentage"] == 30.0
    assert after.json()["discount_amount"] == 600.0
    assert after.json()["final_price"] == 1400.0
    assert after.json()["discount_reasons"] == ["UNIVERSITY_EMAIL"]

    booked = client.post("/api/reservations", json=payload, headers=customer["headers"])
    assert booked.status_code == 201, booked.text
    assert booked.json()["discount_percentage"] == 30.0
    assert booked.json()["discount_amount"] == 600.0
    assert booked.json()["final_price"] == 1400.0

    reused = _confirm(client, customer["headers"], raw_token)
    assert reused.status_code == 409
    assert reused.json()["error"]["code"] == "VERIFICATION_TOKEN_USED"

    already_verified = _request_verification(client, customer["headers"])
    assert already_verified.status_code == 409
    assert already_verified.json()["error"]["code"] == "UNIVERSITY_EMAIL_ALREADY_VERIFIED"
    assert len(outbox) == 1


def test_invalid_and_missing_email_tokens_are_rejected(client, outbox) -> None:
    customer = register_customer(client, email="invalid@test.dz")

    missing_email = _request_verification(client, customer["headers"])
    assert missing_email.status_code == 409
    assert missing_email.json()["error"]["code"] == "UNIVERSITY_EMAIL_REQUIRED"
    assert outbox == []

    _save_university_email(client, customer["headers"], "student@univ.dz")
    invalid = _confirm(client, customer["headers"], "not-a-real-verification-token")
    assert invalid.status_code == 400
    assert invalid.json()["error"]["code"] == "INVALID_VERIFICATION_TOKEN"

    blank = _confirm(client, customer["headers"], "   ")
    assert blank.status_code == 422
    assert blank.json()["error"]["code"] == "VALIDATION_ERROR"

    me = client.get("/api/auth/me", headers=customer["headers"])
    assert me.json()["university_email_verified"] is False


def test_expired_verification_token_does_not_verify(client, outbox) -> None:
    customer = register_customer(client, email="expired@test.dz")
    _save_university_email(client, customer["headers"], "student@univ.dz")
    requested = _request_verification(client, customer["headers"])
    assert requested.status_code == 202, requested.text
    raw_token = _token_from(outbox[0])

    with SessionLocal() as db:
        token = db.scalar(select(UniversityEmailToken))
        assert token is not None
        token.expires_at = now_utc() - timedelta(seconds=1)
        db.commit()

    expired = _confirm(client, customer["headers"], raw_token)
    assert expired.status_code == 400
    assert expired.json()["error"]["code"] == "VERIFICATION_TOKEN_EXPIRED"

    me = client.get("/api/auth/me", headers=customer["headers"])
    assert me.json()["university_email_verified"] is False


def test_changing_university_email_invalidates_old_tokens_and_verification(client, outbox) -> None:
    customer = register_customer(client, email="change@test.dz")
    _save_university_email(client, customer["headers"], "old@univ.dz")
    assert _request_verification(client, customer["headers"]).status_code == 202
    old_token = _token_from(outbox[0])

    changed = _save_university_email(client, customer["headers"], "new@univ.dz")
    assert changed["university_email"] == "new@univ.dz"
    assert changed["university_email_verified"] is False

    with SessionLocal() as db:
        user = db.get(User, customer["user"]["id"])
        assert user is not None
        assert list(db.scalars(select(UniversityEmailToken)).all()) == []

    stale = _confirm(client, customer["headers"], old_token)
    assert stale.status_code == 400
    assert stale.json()["error"]["code"] == "INVALID_VERIFICATION_TOKEN"

    resent = _request_verification(client, customer["headers"])
    assert resent.status_code == 202, resent.text
    assert len(outbox) == 2
    assert outbox[1]["to_email"] == "new@univ.dz"
    new_token = _token_from(outbox[1])
    assert new_token != old_token

    confirmed = _confirm(client, customer["headers"], new_token)
    assert confirmed.status_code == 200
    assert confirmed.json()["university_email_verified"] is True

    changed_again = _save_university_email(client, customer["headers"], "third@univ.dz")
    assert changed_again["university_email_verified"] is False

    replayed_after_change = _confirm(client, customer["headers"], new_token)
    assert replayed_after_change.status_code == 400
    assert replayed_after_change.json()["error"]["code"] == "INVALID_VERIFICATION_TOKEN"


def test_duplicate_university_email_cannot_be_saved_requested_or_verified(client, outbox) -> None:
    owner = register_customer(client, email="owner@test.dz")
    duplicate = register_customer(client, email="duplicate@test.dz")
    shared_email = "shared@univ.dz"

    _save_university_email(client, owner["headers"], shared_email)
    assert _request_verification(client, owner["headers"]).status_code == 202
    owner_token = _token_from(outbox[0])
    assert _confirm(client, owner["headers"], owner_token).status_code == 200

    conflict = client.patch(
        "/api/users/me",
        json={"university_email": shared_email},
        headers=duplicate["headers"],
    )
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "UNIVERSITY_EMAIL_IN_USE"
    assert conflict.json()["error"]["fields"][0]["field"] == "university_email"

    raw_token = "legacy-duplicate-verification-token-that-is-long-enough"
    with SessionLocal() as db:
        user = db.get(User, duplicate["user"]["id"])
        assert user is not None
        user.university_email = shared_email
        db.add(
            UniversityEmailToken(
                user_id=user.id,
                email=shared_email,
                token_hash=hash_verification_token(raw_token),
                expires_at=now_utc() + timedelta(minutes=30),
                created_at=now_utc(),
            )
        )
        db.commit()

    blocked_request = _request_verification(client, duplicate["headers"])
    assert blocked_request.status_code == 409
    assert blocked_request.json()["error"]["code"] == "UNIVERSITY_EMAIL_IN_USE"
    assert len(outbox) == 1

    blocked_confirm = _confirm(client, duplicate["headers"], raw_token)
    assert blocked_confirm.status_code == 409
    assert blocked_confirm.json()["error"]["code"] == "UNIVERSITY_EMAIL_IN_USE"

    with SessionLocal() as db:
        user = db.get(User, duplicate["user"]["id"])
        assert user is not None
        assert user.university_email_verified is False
        owner_user = db.get(User, owner["user"]["id"])
        assert owner_user is not None
        assert owner_user.university_email_verified is True


def test_verification_requests_are_rate_limited_and_resend_invalidates_old_token(
    client, outbox
) -> None:
    customer = register_customer(client, email="rate@test.dz")
    _save_university_email(client, customer["headers"], "student@univ.dz")

    first = _request_verification(client, customer["headers"])
    assert first.status_code == 202, first.text
    first_token = _token_from(outbox[0])

    limited = _request_verification(client, customer["headers"])
    assert limited.status_code == 429
    assert limited.json()["error"]["code"] == "VERIFICATION_RATE_LIMITED"
    retry_after = int(limited.headers["retry-after"])
    assert 1 <= retry_after <= 60
    assert str(retry_after) in limited.json()["error"]["message"]
    assert len(outbox) == 1

    with SessionLocal() as db:
        token = db.scalar(select(UniversityEmailToken))
        assert token is not None
        token.created_at = now_utc() - timedelta(minutes=2)
        db.commit()

    resent = _request_verification(client, customer["headers"])
    assert resent.status_code == 202, resent.text
    assert len(outbox) == 2
    second_token = _token_from(outbox[1])
    assert second_token != first_token

    old = _confirm(client, customer["headers"], first_token)
    assert old.status_code == 409
    assert old.json()["error"]["code"] == "VERIFICATION_TOKEN_USED"

    with SessionLocal() as db:
        tokens = list(db.scalars(select(UniversityEmailToken)).all())
        assert len(tokens) == 2
        assert all(
            token.used_at is not None
            for token in tokens
            if token.token_hash != hash_verification_token(second_token)
        )

    confirmed = _confirm(client, customer["headers"], second_token)
    assert confirmed.status_code == 200
    assert confirmed.json()["university_email_verified"] is True


def test_missing_resend_configuration_never_fakes_success(client) -> None:
    customer = register_customer(client, email="delivery@test.dz")
    _save_university_email(client, customer["headers"], "student@univ.dz")

    response = _request_verification(client, customer["headers"])
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "EMAIL_DELIVERY_UNAVAILABLE"

    with SessionLocal() as db:
        assert list(db.scalars(select(UniversityEmailToken)).all()) == []
        user = db.get(User, customer["user"]["id"])
        assert user is not None
        assert user.university_email_verified is False

    me = client.get("/api/auth/me", headers=customer["headers"])
    assert me.json()["university_email_verified"] is False
