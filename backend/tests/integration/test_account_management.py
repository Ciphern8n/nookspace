from __future__ import annotations

import pytest
from sqlalchemy import select

from app.db.session import SessionLocal
from app.exceptions.domain import ConflictError
from app.models.user import User, UserRole
from app.schemas.admin import AdminUserUpdate
from app.services import admin_service
from tests.helpers import DEFAULT_PASSWORD, create_manager_headers, register_customer


def _find_user(client, manager_headers: dict[str, str], email: str) -> dict:
    response = client.get("/api/admin/users", params={"search": email}, headers=manager_headers)
    assert response.status_code == 200, response.text
    matches = [item for item in response.json()["items"] if item["email"] == email]
    assert len(matches) == 1
    return matches[0]


def _login(client, email: str, password: str = DEFAULT_PASSWORD):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def test_account_update_requires_manager(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(client, email="account-role-customer@test.dz")
    target_id = customer["user"]["id"]

    anonymous = client.patch(f"/api/admin/users/{target_id}", json={"is_active": False})
    assert anonymous.status_code == 401

    forbidden = client.patch(
        f"/api/admin/users/{target_id}",
        json={"role": "MANAGER"},
        headers=customer["headers"],
    )
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "FORBIDDEN"

    still_customer = _find_user(client, manager_headers, "account-role-customer@test.dz")
    assert still_customer["role"] == "CUSTOMER"
    assert still_customer["is_active"] is True


def test_role_change_promotes_and_revokes_existing_sessions(client) -> None:
    manager_headers = create_manager_headers(client)
    email = "account-promote@test.dz"
    customer = register_customer(client, email=email)
    target_id = customer["user"]["id"]

    promoted = client.patch(
        f"/api/admin/users/{target_id}", json={"role": "MANAGER"}, headers=manager_headers
    )
    assert promoted.status_code == 200, promoted.text
    body = promoted.json()
    assert body["role"] == "MANAGER"
    assert body["is_active"] is True
    assert body["email"] == email
    assert body["reservation_count"] == 0

    revoked = client.get("/api/auth/me", headers=customer["headers"])
    assert revoked.status_code == 401
    assert revoked.json()["error"]["code"] == "TOKEN_REVOKED"

    relogin = _login(client, email)
    assert relogin.status_code == 200, relogin.text
    assert relogin.json()["user"]["role"] == "MANAGER"
    new_headers = {"Authorization": f"Bearer {relogin.json()['access_token']}"}
    admin_access = client.get("/api/admin/users", headers=new_headers)
    assert admin_access.status_code == 200

    demoted = client.patch(
        f"/api/admin/users/{target_id}", json={"role": "CUSTOMER"}, headers=manager_headers
    )
    assert demoted.status_code == 200
    assert demoted.json()["role"] == "CUSTOMER"

    forbidden = client.get("/api/admin/users", headers=new_headers)
    assert forbidden.status_code == 401
    assert forbidden.json()["error"]["code"] == "TOKEN_REVOKED"

    final_login = _login(client, email)
    assert final_login.status_code == 200
    assert final_login.json()["user"]["role"] == "CUSTOMER"


def test_deactivation_blocks_sign_in_until_reactivated(client) -> None:
    manager_headers = create_manager_headers(client)
    email = "account-disable@test.dz"
    customer = register_customer(client, email=email)
    target_id = customer["user"]["id"]

    disabled = client.patch(
        f"/api/admin/users/{target_id}", json={"is_active": False}, headers=manager_headers
    )
    assert disabled.status_code == 200, disabled.text
    assert disabled.json()["is_active"] is False

    revoked = client.get("/api/auth/me", headers=customer["headers"])
    assert revoked.status_code == 401
    assert revoked.json()["error"]["code"] == "TOKEN_REVOKED"

    blocked = _login(client, email)
    assert blocked.status_code == 403
    assert blocked.json()["error"]["code"] == "ACCOUNT_DISABLED"

    enabled = client.patch(
        f"/api/admin/users/{target_id}", json={"is_active": True}, headers=manager_headers
    )
    assert enabled.status_code == 200
    assert enabled.json()["is_active"] is True

    allowed = _login(client, email)
    assert allowed.status_code == 200, allowed.text


def test_account_update_guards_self_and_validates_payload(client) -> None:
    manager_headers = create_manager_headers(client)
    manager = _find_user(client, manager_headers, "manager@test.dz")

    self_disable = client.patch(
        f"/api/admin/users/{manager['id']}",
        json={"is_active": False},
        headers=manager_headers,
    )
    assert self_disable.status_code == 409
    assert self_disable.json()["error"]["code"] == "SELF_ACCOUNT_ACTION"

    self_demote = client.patch(
        f"/api/admin/users/{manager['id']}",
        json={"role": "CUSTOMER"},
        headers=manager_headers,
    )
    assert self_demote.status_code == 409
    assert self_demote.json()["error"]["code"] == "SELF_ACCOUNT_ACTION"

    unknown = client.patch(
        "/api/admin/users/999999", json={"is_active": False}, headers=manager_headers
    )
    assert unknown.status_code == 404
    assert unknown.json()["error"]["code"] == "USER_NOT_FOUND"

    empty = client.patch(f"/api/admin/users/{manager['id']}", json={}, headers=manager_headers)
    assert empty.status_code == 422
    assert empty.json()["error"]["code"] == "EMPTY_UPDATE"

    extra = client.patch(
        f"/api/admin/users/{manager['id']}",
        json={"email": "someone@test.dz"},
        headers=manager_headers,
    )
    assert extra.status_code == 422
    assert extra.json()["error"]["code"] == "VALIDATION_ERROR"

    bad_role = client.patch(
        f"/api/admin/users/{manager['id']}",
        json={"role": "ADMIN"},
        headers=manager_headers,
    )
    assert bad_role.status_code == 422

    unchanged = client.patch(
        f"/api/admin/users/{manager['id']}",
        json={"role": "MANAGER"},
        headers=manager_headers,
    )
    assert unchanged.status_code == 200
    assert unchanged.json()["role"] == "MANAGER"


def test_last_active_manager_cannot_be_removed(client) -> None:
    create_manager_headers(client)
    with SessionLocal() as db:
        manager = db.scalar(select(User).where(User.email == "manager@test.dz"))
        assert manager is not None
        acting_manager = User(
            id=999999,
            full_name="Concurrent Manager",
            email="concurrent@test.dz",
            password_hash="unused",
            role=UserRole.MANAGER.value,
            is_active=True,
        )
        with pytest.raises(ConflictError) as exc_info:
            admin_service.update_user(
                db, acting_manager, manager.id, AdminUserUpdate(is_active=False)
            )
        assert exc_info.value.code == "LAST_MANAGER"
        db.rollback()
        db.refresh(manager)
        assert manager.is_active is True
