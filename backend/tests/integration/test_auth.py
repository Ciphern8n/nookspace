from __future__ import annotations

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.user import User
from tests.helpers import auth_headers, register_customer


def test_register_login_me_logout_flow(client) -> None:
    register = client.post(
        "/api/auth/register",
        json={
            "full_name": "  Lina   Bouzid ",
            "email": "Lina@Example.com",
            "password": "StrongPass123!",
        },
    )
    assert register.status_code == 201, register.text
    body = register.json()
    assert body["token_type"] == "bearer"
    assert body["expires_in"] > 0
    assert body["access_token"]
    assert body["user"]["email"] == "lina@example.com"
    assert body["user"]["full_name"] == "Lina Bouzid"
    assert body["user"]["role"] == "CUSTOMER"
    assert "password_hash" not in body["user"]

    headers = auth_headers(body["access_token"])
    me = client.get("/api/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["email"] == "lina@example.com"

    logout = client.post("/api/auth/logout", headers=headers)
    assert logout.status_code == 200
    assert logout.json()["message"]

    revoked = client.get("/api/auth/me", headers=headers)
    assert revoked.status_code == 401
    assert revoked.json()["error"]["code"] == "TOKEN_REVOKED"

    login = client.post(
        "/api/auth/login",
        json={"email": "lina@example.com", "password": "StrongPass123!"},
    )
    assert login.status_code == 200
    assert login.json()["user"]["id"] == body["user"]["id"]
    assert (
        client.get("/api/auth/me", headers=auth_headers(login.json()["access_token"])).status_code
        == 200
    )


def test_duplicate_registration_and_password_storage(client) -> None:
    first = register_customer(client, email="alice@test.dz", password="CorrectHorse1!")
    assert first["user"]["email"] == "alice@test.dz"

    duplicate = client.post(
        "/api/auth/register",
        json={
            "full_name": "Another Alice",
            "email": "ALICE@test.dz",
            "password": "CorrectHorse2!",
        },
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "EMAIL_ALREADY_REGISTERED"
    assert duplicate.json()["error"]["fields"][0]["field"] == "email"

    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == "alice@test.dz"))
        assert user is not None
        assert user.password_hash != "CorrectHorse1!"
        assert user.password_hash.startswith("$argon2id$")

    wrong_password = client.post(
        "/api/auth/login", json={"email": "alice@test.dz", "password": "WrongPassword1!"}
    )
    unknown_email = client.post(
        "/api/auth/login", json={"email": "nobody@test.dz", "password": "WrongPassword1!"}
    )
    assert wrong_password.status_code == 401
    assert unknown_email.status_code == 401
    assert wrong_password.json()["error"]["code"] == "INVALID_CREDENTIALS"
    assert wrong_password.json()["error"]["message"] == unknown_email.json()["error"]["message"]

    weak = client.post(
        "/api/auth/register",
        json={"full_name": "Weak Pass", "email": "weak@test.dz", "password": "short"},
    )
    assert weak.status_code == 422
    assert weak.json()["error"]["code"] == "VALIDATION_ERROR"
    assert any(field["field"] == "password" for field in weak.json()["error"]["fields"])


def test_profile_updates_uniqueness_and_university_reset(client) -> None:
    alice = register_customer(client, email="alice@test.dz", full_name="Alice One")
    register_customer(client, email="bob@test.dz", full_name="Bob Two")

    renamed = client.patch(
        "/api/users/me", json={"full_name": "Alice Updated"}, headers=alice["headers"]
    )
    assert renamed.status_code == 200
    assert renamed.json()["full_name"] == "Alice Updated"

    university = client.patch(
        "/api/users/me",
        json={"university_email": "alice@univ-alger.dz"},
        headers=alice["headers"],
    )
    assert university.status_code == 200
    assert university.json()["university_email"] == "alice@univ-alger.dz"
    assert university.json()["university_email_verified"] is False

    with SessionLocal() as db:
        user = db.get(User, alice["user"]["id"])
        assert user is not None
        user.university_email_verified = True
        db.commit()

    changed = client.patch(
        "/api/users/me",
        json={"university_email": "alice@usthb.dz"},
        headers=alice["headers"],
    )
    assert changed.status_code == 200
    assert changed.json()["university_email_verified"] is False

    conflict = client.patch(
        "/api/users/me", json={"email": "bob@test.dz"}, headers=alice["headers"]
    )
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "EMAIL_ALREADY_REGISTERED"

    moved = client.patch(
        "/api/users/me", json={"email": "alice.new@test.dz"}, headers=alice["headers"]
    )
    assert moved.status_code == 200
    assert moved.json()["email"] == "alice.new@test.dz"

    old_login = client.post(
        "/api/auth/login", json={"email": "alice@test.dz", "password": "Password123!"}
    )
    new_login = client.post(
        "/api/auth/login", json={"email": "alice.new@test.dz", "password": "Password123!"}
    )
    assert old_login.status_code == 401
    assert new_login.status_code == 200


def test_error_envelope_security_headers_and_health(client) -> None:
    unauthenticated = client.get("/api/auth/me")
    assert unauthenticated.status_code == 401
    assert unauthenticated.json() == {
        "error": {
            "code": "NOT_AUTHENTICATED",
            "message": "Authentication is required.",
            "fields": [],
        }
    }

    missing = client.get("/api/does-not-exist")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "NOT_FOUND"

    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"
    assert health.json()["database"] == "ok"
    assert health.headers["x-content-type-options"] == "nosniff"
    assert health.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert health.headers["x-frame-options"] == "DENY"
    assert "content-security-policy" in {key.lower() for key in health.headers}
