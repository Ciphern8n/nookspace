from __future__ import annotations

import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import date, time, timedelta
from decimal import Decimal

from sqlalchemy import func, select

from app.db.session import SessionLocal
from app.exceptions.domain import ConflictError
from app.models.holiday import Holiday
from app.models.reservation import Reservation, ReservationStatus
from app.models.room_closure import RoomClosure
from app.models.user import User
from app.schemas.reservation import ReservationCreate
from app.services import reservation_service
from tests.helpers import (
    booking_payload,
    create_manager_headers,
    create_room,
    next_friday_date,
    next_open_date,
    register_customer,
)


def _book(client, headers: dict[str, str], payload: dict):
    return client.post("/api/reservations", json=payload, headers=headers)


def test_quote_and_create_reservation_with_discounts(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(
        client,
        email="student@test.dz",
        verified=True,
        university_email="student@univ.test.dz",
    )
    room = create_room(client, manager_headers, name="Pricing Room", base_hourly_price=1000)
    reservation_date = next_open_date()
    payload = booking_payload(room["id"], reservation_date, "08:00", "10:00")

    quote = client.post("/api/reservations/quote", json=payload, headers=customer["headers"])
    assert quote.status_code == 200, quote.text
    assert quote.json() == {
        "duration_hours": 2.0,
        "base_price": 2000.0,
        "discount_percentage": 30.0,
        "discount_amount": 600.0,
        "final_price": 1400.0,
        "off_peak": True,
        "university_eligible": True,
        "discount_eligible": True,
        "discount_reasons": ["OFF_PEAK", "UNIVERSITY_EMAIL"],
    }

    anonymous_quote = client.post("/api/reservations/quote", json=payload)
    assert anonymous_quote.status_code == 200
    assert anonymous_quote.json()["university_eligible"] is False
    assert anonymous_quote.json()["final_price"] == 1400.0
    assert anonymous_quote.json()["discount_reasons"] == ["OFF_PEAK"]

    created = _book(client, customer["headers"], payload)
    assert created.status_code == 201, created.text
    reservation = created.json()
    assert reservation["status"] == "CONFIRMED"
    assert reservation["user_id"] == customer["user"]["id"]
    assert reservation["room"]["id"] == room["id"]
    assert reservation["room"]["name"] == "Pricing Room"
    assert reservation["base_price"] == 2000.0
    assert reservation["discount_percentage"] == 30.0
    assert reservation["discount_amount"] == 600.0
    assert reservation["final_price"] == 1400.0
    assert reservation["cancelled_at"] is None

    with SessionLocal() as db:
        stored = db.get(Reservation, reservation["id"])
        assert stored is not None
        assert stored.base_price == Decimal("2000.00")
        assert stored.discount_percentage == Decimal("30.00")
        assert stored.discount_amount == Decimal("600.00")
        assert stored.final_price == Decimal("1400.00")
        assert stored.status == ReservationStatus.CONFIRMED.value

    mine = client.get("/api/reservations/me", headers=customer["headers"])
    assert mine.status_code == 200
    assert [item["id"] for item in mine.json()] == [reservation["id"]]

    detail = client.get(f"/api/reservations/{reservation['id']}", headers=customer["headers"])
    assert detail.status_code == 200
    assert detail.json()["id"] == reservation["id"]


def test_overlap_rejected_and_adjacent_or_other_room_allowed(client) -> None:
    manager_headers = create_manager_headers(client)
    customer_a = register_customer(client, email="a@test.dz")
    customer_b = register_customer(client, email="b@test.dz")
    customer_c = register_customer(client, email="c@test.dz")
    room_one = create_room(client, manager_headers, name="Room One")
    room_two = create_room(client, manager_headers, name="Room Two")
    reservation_date = next_open_date()

    first = _book(
        client,
        customer_a["headers"],
        booking_payload(room_one["id"], reservation_date, "10:00", "12:00"),
    )
    assert first.status_code == 201

    overlap = _book(
        client,
        customer_b["headers"],
        booking_payload(room_one["id"], reservation_date, "11:00", "13:00"),
    )
    assert overlap.status_code == 409
    assert overlap.json()["error"]["code"] == "ROOM_ALREADY_BOOKED"
    assert "already reserved" in overlap.json()["error"]["message"]

    containing = _book(
        client,
        customer_c["headers"],
        booking_payload(room_one["id"], reservation_date, "09:00", "13:00"),
    )
    assert containing.status_code == 409
    assert containing.json()["error"]["code"] == "ROOM_ALREADY_BOOKED"

    adjacent = _book(
        client,
        customer_b["headers"],
        booking_payload(room_one["id"], reservation_date, "12:00", "14:00"),
    )
    assert adjacent.status_code == 201, adjacent.text

    other_room = _book(
        client,
        customer_b["headers"],
        booking_payload(room_two["id"], reservation_date, "10:00", "12:00"),
    )
    assert other_room.status_code == 201, other_room.text


def test_active_reservation_quota_is_two(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(client, email="quota@test.dz")
    room = create_room(client, manager_headers, name="Quota Room")
    reservation_date = next_open_date()

    first = _book(
        client, customer["headers"], booking_payload(room["id"], reservation_date, "09:00", "10:00")
    )
    second = _book(
        client, customer["headers"], booking_payload(room["id"], reservation_date, "10:00", "11:00")
    )
    assert first.status_code == 201
    assert second.status_code == 201

    third = _book(
        client, customer["headers"], booking_payload(room["id"], reservation_date, "11:00", "12:00")
    )
    assert third.status_code == 409
    assert third.json()["error"]["code"] == "ACTIVE_RESERVATION_LIMIT"

    cancelled = client.patch(
        f"/api/reservations/{first.json()['id']}/cancel", headers=customer["headers"]
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "CANCELLED"

    retry = _book(
        client, customer["headers"], booking_payload(room["id"], reservation_date, "11:00", "12:00")
    )
    assert retry.status_code == 201, retry.text


def test_cancellation_ownership_manager_override_and_completed_lock(client) -> None:
    manager_headers = create_manager_headers(client)
    owner = register_customer(client, email="owner@test.dz")
    other = register_customer(client, email="other@test.dz")
    room = create_room(client, manager_headers, name="Cancel Room")
    reservation_date = next_open_date()

    created = _book(
        client, owner["headers"], booking_payload(room["id"], reservation_date, "10:00", "12:00")
    )
    assert created.status_code == 201
    reservation_id = created.json()["id"]

    hidden = client.get(f"/api/reservations/{reservation_id}", headers=other["headers"])
    assert hidden.status_code == 404
    assert hidden.json()["error"]["code"] == "RESERVATION_NOT_FOUND"

    hidden_cancel = client.patch(
        f"/api/reservations/{reservation_id}/cancel", headers=other["headers"]
    )
    assert hidden_cancel.status_code == 404

    cancelled = client.patch(f"/api/reservations/{reservation_id}/cancel", headers=owner["headers"])
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "CANCELLED"
    assert cancelled.json()["cancelled_at"] is not None

    again = client.patch(f"/api/reservations/{reservation_id}/cancel", headers=owner["headers"])
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "ALREADY_CANCELLED"

    rebooked = _book(
        client, owner["headers"], booking_payload(room["id"], reservation_date, "10:00", "12:00")
    )
    assert rebooked.status_code == 201, rebooked.text
    rebooked_id = rebooked.json()["id"]

    manager_cancel = client.patch(
        f"/api/reservations/{rebooked_id}/cancel", headers=manager_headers
    )
    assert manager_cancel.status_code == 200
    assert manager_cancel.json()["status"] == "CANCELLED"

    afternoon = _book(
        client, owner["headers"], booking_payload(room["id"], reservation_date, "13:00", "15:00")
    )
    assert afternoon.status_code == 201
    with SessionLocal() as db:
        stored = db.get(Reservation, afternoon.json()["id"])
        assert stored is not None
        stored.status = ReservationStatus.COMPLETED.value
        db.commit()

    completed_cancel = client.patch(
        f"/api/reservations/{afternoon.json()['id']}/cancel", headers=owner["headers"]
    )
    assert completed_cancel.status_code == 409
    assert completed_cancel.json()["error"]["code"] == "ALREADY_COMPLETED"


def test_weekend_closures_and_holidays_block_booking(client) -> None:
    manager_headers = create_manager_headers(client)
    first = register_customer(client, email="first@test.dz")
    second = register_customer(client, email="second@test.dz")
    third = register_customer(client, email="third@test.dz")

    friday = next_friday_date()
    weekend_room = create_room(
        client,
        manager_headers,
        name="Weekend Closed",
        closed_on_weekends=True,
        closed_on_holidays=True,
    )
    weekend_attempt = _book(
        client, first["headers"], booking_payload(weekend_room["id"], friday, "10:00", "12:00")
    )
    assert weekend_attempt.status_code == 409
    assert weekend_attempt.json()["error"]["code"] == "ROOM_CLOSED"
    assert "weekends" in weekend_attempt.json()["error"]["message"]

    open_room = create_room(
        client,
        manager_headers,
        name="Open Holidays",
        closed_on_weekends=False,
        closed_on_holidays=False,
    )
    open_day = next_open_date()
    with SessionLocal() as db:
        db.add(RoomClosure(room_id=open_room["id"], date=open_day, reason="Deep cleaning"))
        db.commit()

    closure_attempt = _book(
        client, second["headers"], booking_payload(open_room["id"], open_day, "10:00", "12:00")
    )
    assert closure_attempt.status_code == 409
    assert closure_attempt.json()["error"]["code"] == "ROOM_CLOSED"
    assert "Deep cleaning" in closure_attempt.json()["error"]["message"]

    holiday_room = create_room(
        client,
        manager_headers,
        name="Holiday Room",
        closed_on_weekends=False,
        closed_on_holidays=True,
    )
    holiday_day = next_open_date(min_offset=9)
    with SessionLocal() as db:
        db.add(Holiday(date=holiday_day, name="Test Holiday", country="DZ"))
        db.commit()

    holiday_attempt = _book(
        client,
        second["headers"],
        booking_payload(holiday_room["id"], holiday_day, "10:00", "12:00"),
    )
    assert holiday_attempt.status_code == 409
    assert holiday_attempt.json()["error"]["code"] == "ROOM_CLOSED"
    assert "Test Holiday" in holiday_attempt.json()["error"]["message"]

    available = client.get(
        "/api/rooms/availability",
        params={
            "date": holiday_day.isoformat(),
            "start_time": "10:00",
            "end_time": "12:00",
        },
    )
    assert available.status_code == 200
    names = {item["room"]["name"] for item in available.json()}
    assert "Holiday Room" not in names
    assert "Open Holidays" in names

    open_on_holiday = _book(
        client, third["headers"], booking_payload(open_room["id"], holiday_day, "10:00", "12:00")
    )
    assert open_on_holiday.status_code == 201, open_on_holiday.text

    friday_available = client.get(
        "/api/rooms/availability",
        params={
            "date": friday.isoformat(),
            "start_time": "10:00",
            "end_time": "12:00",
        },
    )
    assert friday_available.status_code == 200
    assert "Weekend Closed" not in {item["room"]["name"] for item in friday_available.json()}


def test_past_dates_and_invalid_times_are_rejected(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(client, email="validator@test.dz")
    room = create_room(client, manager_headers, name="Validation Room")
    future = next_open_date()

    past = _book(
        client,
        customer["headers"],
        booking_payload(room["id"], date.today() - timedelta(days=1), "10:00", "11:00"),
    )
    assert past.status_code == 422
    assert past.json()["error"]["code"] == "RESERVATION_IN_PAST"

    reversed_window = _book(
        client, customer["headers"], booking_payload(room["id"], future, "12:00", "11:00")
    )
    assert reversed_window.status_code == 422
    assert reversed_window.json()["error"]["code"] == "VALIDATION_ERROR"

    seconds = _book(
        client, customer["headers"], booking_payload(room["id"], future, "10:00:30", "11:00")
    )
    assert seconds.status_code == 422
    assert seconds.json()["error"]["code"] == "VALIDATION_ERROR"

    quote_past = client.post(
        "/api/reservations/quote",
        json=booking_payload(room["id"], date.today() - timedelta(days=1), "10:00", "11:00"),
        headers=customer["headers"],
    )
    assert quote_past.status_code == 422
    assert quote_past.json()["error"]["code"] == "RESERVATION_IN_PAST"


def _attempt_booking(
    email: str,
    *,
    barrier: threading.Barrier,
    room_id: int,
    reservation_date: date,
    start_time: str,
    end_time: str,
) -> tuple[str, str | int]:
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == email))
        assert user is not None
        payload = ReservationCreate(
            room_id=room_id,
            reservation_date=reservation_date,
            start_time=time.fromisoformat(start_time),
            end_time=time.fromisoformat(end_time),
        )
        barrier.wait(timeout=10)
        try:
            reservation = reservation_service.create_reservation(db, user, payload)
            return ("created", reservation.id)
        except ConflictError as exc:
            return ("conflict", exc.code)


def test_concurrent_same_room_bookings_have_one_winner(client) -> None:
    manager_headers = create_manager_headers(client)
    customer_a = register_customer(client, email="race-a@test.dz")
    customer_b = register_customer(client, email="race-b@test.dz")
    room = create_room(client, manager_headers, name="Race Room")
    reservation_date = next_open_date()
    barrier = threading.Barrier(2)

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [
            pool.submit(
                _attempt_booking,
                customer_a["email"],
                barrier=barrier,
                room_id=room["id"],
                reservation_date=reservation_date,
                start_time="10:00",
                end_time="12:00",
            ),
            pool.submit(
                _attempt_booking,
                customer_b["email"],
                barrier=barrier,
                room_id=room["id"],
                reservation_date=reservation_date,
                start_time="10:00",
                end_time="12:00",
            ),
        ]
        results = [future.result(timeout=30) for future in futures]

    assert sorted(status for status, _ in results) == ["conflict", "created"]
    conflicts = [code for status, code in results if status == "conflict"]
    assert conflicts == ["ROOM_ALREADY_BOOKED"]

    with SessionLocal() as db:
        count = db.scalar(
            select(func.count(Reservation.id)).where(
                Reservation.status == ReservationStatus.CONFIRMED.value
            )
        )
        assert count == 1


def test_concurrent_bookings_cannot_exceed_active_quota(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(client, email="race-quota@test.dz")
    room_a = create_room(client, manager_headers, name="Quota Race A")
    room_b = create_room(client, manager_headers, name="Quota Race B")
    reservation_date = next_open_date()

    initial = _book(
        client,
        customer["headers"],
        booking_payload(room_a["id"], reservation_date, "09:00", "10:00"),
    )
    assert initial.status_code == 201

    barrier = threading.Barrier(2)
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [
            pool.submit(
                _attempt_booking,
                customer["email"],
                barrier=barrier,
                room_id=room_a["id"],
                reservation_date=reservation_date,
                start_time="10:00",
                end_time="12:00",
            ),
            pool.submit(
                _attempt_booking,
                customer["email"],
                barrier=barrier,
                room_id=room_b["id"],
                reservation_date=reservation_date,
                start_time="10:00",
                end_time="12:00",
            ),
        ]
        results = [future.result(timeout=30) for future in futures]

    assert sorted(status for status, _ in results) == ["conflict", "created"]
    conflicts = [code for status, code in results if status == "conflict"]
    assert conflicts == ["ACTIVE_RESERVATION_LIMIT"]

    with SessionLocal() as db:
        count = db.scalar(
            select(func.count(Reservation.id)).where(
                Reservation.user_id == customer["user"]["id"],
                Reservation.status == ReservationStatus.CONFIRMED.value,
            )
        )
        assert count == 2
