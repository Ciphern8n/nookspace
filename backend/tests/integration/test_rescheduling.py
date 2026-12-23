from __future__ import annotations

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.reservation import Reservation
from tests.helpers import (
    booking_payload,
    create_manager_headers,
    create_room,
    next_open_date,
    register_customer,
)


def _book(client, headers: dict[str, str], payload: dict):
    return client.post("/api/reservations", json=payload, headers=headers)


def _reschedule(client, headers: dict[str, str], reservation_id: int, payload: dict):
    return client.patch(
        f"/api/reservations/{reservation_id}/reschedule", json=payload, headers=headers
    )


def _reschedule_payload(reservation_date, start_time: str, end_time: str) -> dict:
    return {
        "reservation_date": reservation_date.isoformat(),
        "start_time": start_time,
        "end_time": end_time,
    }


def test_customer_reschedules_own_reservation_and_price_recalculates(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(
        client, email="reschedule@test.dz", verified=True, university_email="r@univ.test.dz"
    )
    room = create_room(client, manager_headers, name="Reschedule Room", base_hourly_price=1000)
    original_date = next_open_date()
    new_date = next_open_date(min_offset=8)
    created = _book(
        client,
        customer["headers"],
        booking_payload(room["id"], original_date, "13:00", "15:00"),
    )
    assert created.status_code == 201, created.text
    reservation = created.json()
    assert reservation["final_price"] == 1400.0

    # Clear university verification so the new off-peak slot switches to the 30%
    # off-peak discount instead of the student discount (discounts never stack).
    with SessionLocal() as db:
        from app.models.user import User

        user = db.get(User, customer["user"]["id"])
        assert user is not None
        user.university_email_verified = False
        db.commit()

    moved = _reschedule(
        client,
        customer["headers"],
        reservation["id"],
        _reschedule_payload(new_date, "08:00", "10:00"),
    )
    assert moved.status_code == 200, moved.text
    body = moved.json()
    assert body["id"] == reservation["id"]
    assert body["room_id"] == room["id"]
    assert body["reservation_date"] == new_date.isoformat()
    assert body["start_time"] == "08:00:00"
    assert body["end_time"] == "10:00:00"
    assert body["status"] == "CONFIRMED"
    assert body["base_price"] == 2000.0
    assert body["discount_percentage"] == 30.0
    assert body["discount_amount"] == 600.0
    assert body["final_price"] == 1400.0

    with SessionLocal() as db:
        stored = db.get(Reservation, reservation["id"])
        assert stored is not None
        assert stored.reservation_date == new_date
        assert stored.start_time.isoformat() == "08:00:00"
        assert stored.end_time.isoformat() == "10:00:00"

    mine = client.get("/api/reservations/me", headers=customer["headers"])
    assert mine.status_code == 200
    assert [item["id"] for item in mine.json()] == [reservation["id"]]


def test_reschedule_checks_overlap_but_allows_own_old_slot(client) -> None:
    manager_headers = create_manager_headers(client)
    customer_a = register_customer(client, email="resched-a@test.dz")
    customer_b = register_customer(client, email="resched-b@test.dz")
    room = create_room(client, manager_headers, name="Reschedule Overlap Room")
    reservation_date = next_open_date()

    first = _book(
        client,
        customer_a["headers"],
        booking_payload(room["id"], reservation_date, "10:00", "12:00"),
    )
    assert first.status_code == 201
    second = _book(
        client,
        customer_b["headers"],
        booking_payload(room["id"], reservation_date, "14:00", "16:00"),
    )
    assert second.status_code == 201

    # Overlapping someone else's slot is rejected.
    blocked = _reschedule(
        client,
        customer_a["headers"],
        first.json()["id"],
        _reschedule_payload(reservation_date, "13:00", "15:00"),
    )
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "ROOM_ALREADY_BOOKED"

    # A slot that overlaps only the reservation's own previous window is allowed
    # because overlap checks exclude the reservation being moved.
    shifted = _reschedule(
        client,
        customer_a["headers"],
        first.json()["id"],
        _reschedule_payload(reservation_date, "11:00", "13:00"),
    )
    assert shifted.status_code == 200, shifted.text
    assert shifted.json()["start_time"] == "11:00:00"
    assert shifted.json()["end_time"] == "13:00:00"


def test_reschedule_authorization_and_status_guards(client) -> None:
    manager_headers = create_manager_headers(client)
    owner = register_customer(client, email="resched-owner@test.dz")
    other = register_customer(client, email="resched-other@test.dz")
    room = create_room(client, manager_headers, name="Reschedule Guard Room")
    reservation_date = next_open_date()
    new_date = next_open_date(min_offset=8)

    created = _book(
        client,
        owner["headers"],
        booking_payload(room["id"], reservation_date, "09:00", "10:00"),
    )
    assert created.status_code == 201
    reservation_id = created.json()["id"]

    anonymous = _reschedule(
        client, {}, reservation_id, _reschedule_payload(new_date, "09:00", "10:00")
    )
    assert anonymous.status_code == 401

    hidden = _reschedule(
        client,
        other["headers"],
        reservation_id,
        _reschedule_payload(new_date, "09:00", "10:00"),
    )
    assert hidden.status_code == 404
    assert hidden.json()["error"]["code"] == "RESERVATION_NOT_FOUND"

    invalid_window = _reschedule(
        client,
        owner["headers"],
        reservation_id,
        _reschedule_payload(new_date, "11:00", "10:00"),
    )
    assert invalid_window.status_code == 422

    past = client.patch(
        f"/api/reservations/{reservation_id}/reschedule",
        json={
            "reservation_date": "2020-01-01",
            "start_time": "09:00",
            "end_time": "10:00",
        },
        headers=owner["headers"],
    )
    assert past.status_code == 422
    assert past.json()["error"]["code"] == "RESERVATION_IN_PAST"

    cancelled = client.patch(f"/api/reservations/{reservation_id}/cancel", headers=owner["headers"])
    assert cancelled.status_code == 200
    after_cancel = _reschedule(
        client,
        owner["headers"],
        reservation_id,
        _reschedule_payload(new_date, "09:00", "10:00"),
    )
    assert after_cancel.status_code == 409
    assert after_cancel.json()["error"]["code"] == "ALREADY_CANCELLED"


def test_manager_can_reschedule_and_admin_detail_exposes_flag(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(client, email="resched-manager@test.dz")
    room = create_room(client, manager_headers, name="Manager Reschedule Room")
    reservation_date = next_open_date()
    new_date = next_open_date(min_offset=9)

    created = _book(
        client,
        customer["headers"],
        booking_payload(room["id"], reservation_date, "10:00", "12:00"),
    )
    assert created.status_code == 201
    reservation_id = created.json()["id"]

    detail = client.get(f"/api/admin/reservations/{reservation_id}", headers=manager_headers)
    assert detail.status_code == 200
    assert detail.json()["can_reschedule"] is True
    assert detail.json()["can_cancel"] is True

    moved = client.patch(
        f"/api/admin/reservations/{reservation_id}/reschedule",
        json=_reschedule_payload(new_date, "15:00", "16:00"),
        headers=manager_headers,
    )
    assert moved.status_code == 200, moved.text
    body = moved.json()
    assert body["reservation_date"] == new_date.isoformat()
    assert body["start_time"] == "15:00:00"
    assert body["end_time"] == "16:00:00"
    assert body["customer"]["email"] == "resched-manager@test.dz"
    assert body["can_reschedule"] is True

    with SessionLocal() as db:
        stored = db.scalar(select(Reservation).where(Reservation.id == reservation_id))
        assert stored is not None
        assert stored.reservation_date == new_date
