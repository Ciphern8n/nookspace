from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from sqlalchemy import select

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.user import User, UserRole

DEFAULT_PASSWORD = "Password123!"
WEEKEND_DAYS = {4, 5}


def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def register_customer(
    client,
    *,
    email: str = "customer@test.dz",
    password: str = DEFAULT_PASSWORD,
    full_name: str = "Test Customer",
    verified: bool = False,
    university_email: str | None = None,
) -> dict[str, Any]:
    response = client.post(
        "/api/auth/register",
        json={"full_name": full_name, "email": email, "password": password},
    )
    assert response.status_code == 201, response.text
    data = response.json()
    if verified or university_email:
        with SessionLocal() as db:
            user = db.get(User, data["user"]["id"])
            assert user is not None
            user.university_email = university_email or "student@univ.test.dz"
            user.university_email_verified = verified
            db.commit()
    return {
        "token": data["access_token"],
        "headers": auth_headers(data["access_token"]),
        "user": data["user"],
        "email": email,
    }


def create_manager_headers(
    client,
    *,
    email: str = "manager@test.dz",
    password: str = DEFAULT_PASSWORD,
    full_name: str = "Test Manager",
) -> dict[str, str]:
    with SessionLocal() as db:
        existing = db.scalar(select(User).where(User.email == email))
        if existing is None:
            db.add(
                User(
                    full_name=full_name,
                    email=email,
                    password_hash=hash_password(password),
                    role=UserRole.MANAGER.value,
                )
            )
            db.commit()
    response = client.post("/api/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200, response.text
    return auth_headers(response.json()["access_token"])


def create_room(client, manager_headers: dict[str, str], **overrides: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "name": "Test Room",
        "description": "A room used in automated tests.",
        "capacity": 4,
        "location": "Algiers",
        "base_hourly_price": 1000,
        "is_active": True,
        "closed_on_weekends": False,
        "closed_on_holidays": False,
        "equipment": ["Wi-Fi", "Whiteboard"],
    }
    payload.update(overrides)
    response = client.post("/api/rooms", json=payload, headers=manager_headers)
    assert response.status_code == 201, response.text
    return response.json()


def next_open_date(start: date | None = None, *, min_offset: int = 7) -> date:
    value = (start or date.today()) + timedelta(days=min_offset)
    while value.weekday() in WEEKEND_DAYS:
        value += timedelta(days=1)
    return value


def next_friday_date() -> date:
    value = date.today() + timedelta(days=1)
    while value.weekday() != 4:
        value += timedelta(days=1)
    return value


def booking_payload(
    room_id: int,
    reservation_date: date,
    start_time: str = "10:00",
    end_time: str = "12:00",
) -> dict[str, Any]:
    return {
        "room_id": room_id,
        "reservation_date": reservation_date.isoformat(),
        "start_time": start_time,
        "end_time": end_time,
    }
