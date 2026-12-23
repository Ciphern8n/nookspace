from __future__ import annotations

from datetime import time, timedelta

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.reservation import Reservation, ReservationStatus
from app.models.user import User
from tests.helpers import (
    booking_payload,
    create_manager_headers,
    create_room,
    next_open_date,
    register_customer,
)


def test_admin_dashboard_reservations_and_users(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(
        client, email="student@test.dz", verified=True, university_email="s@univ.test.dz"
    )
    other = register_customer(client, email="other@test.dz", full_name="Other Person")
    room = create_room(client, manager_headers, name="Admin Room")
    reservation_date = next_open_date()

    first_booking = client.post(
        "/api/reservations",
        json=booking_payload(room["id"], reservation_date, "09:00", "10:00"),
        headers=customer["headers"],
    )
    assert first_booking.status_code == 201
    second_booking = client.post(
        "/api/reservations",
        json=booking_payload(room["id"], reservation_date, "10:00", "11:00"),
        headers=other["headers"],
    )
    assert second_booking.status_code == 201
    cancelled = client.patch(
        f"/api/reservations/{second_booking.json()['id']}/cancel", headers=other["headers"]
    )
    assert cancelled.status_code == 200

    guard = client.get("/api/admin/dashboard", headers=customer["headers"])
    assert guard.status_code == 403
    assert client.get("/api/admin/dashboard").status_code == 401

    dashboard = client.get("/api/admin/dashboard", headers=manager_headers)
    assert dashboard.status_code == 200
    body = dashboard.json()
    assert {
        key: body[key]
        for key in (
            "total_rooms",
            "active_rooms",
            "inactive_rooms",
            "total_customers",
            "total_reservations",
            "active_reservations",
            "completed_reservations",
            "cancelled_reservations",
        )
    } == {
        "total_rooms": 1,
        "active_rooms": 1,
        "inactive_rooms": 0,
        "total_customers": 2,
        "total_reservations": 2,
        "active_reservations": 1,
        "completed_reservations": 0,
        "cancelled_reservations": 1,
    }
    assert body["upcoming_count"] == 1
    assert body["today_reservations"] == 0
    assert body["cancellation_rate"] == 50.0
    assert body["occupancy_rate"] >= 0
    assert len(body["daily_reservations"]) == 14
    assert sum(point["created"] for point in body["daily_reservations"]) == 2
    assert len(body["upcoming_load"]) == 7
    assert body["upcoming_load"][0] == {
        "date": body["upcoming_load"][0]["date"],
        "booked_hours": 0.0,
        "reservations": 0,
    }
    assert len(body["upcoming_reservations"]) == 1
    assert body["upcoming_reservations"][0]["can_cancel"] is True
    assert len(body["room_utilization"]) == 1
    assert body["room_utilization"][0]["room_name"] == "Admin Room"
    assert [item["kind"] for item in body["recent_activity"]] == [
        "RESERVATION_CANCELLED",
        "RESERVATION_CREATED",
        "RESERVATION_CREATED",
    ]

    confirmed = client.get(
        "/api/admin/reservations",
        params={"status": "CONFIRMED"},
        headers=manager_headers,
    )
    assert confirmed.status_code == 200
    confirmed_body = confirmed.json()
    assert confirmed_body["total"] == 1
    assert confirmed_body["page"] == 1
    assert confirmed_body["page_size"] == 20
    item = confirmed_body["items"][0]
    assert item["customer"]["email"] == "student@test.dz"
    assert item["room"]["name"] == "Admin Room"
    assert item["final_price"] == first_booking.json()["final_price"]
    assert item["status"] == "CONFIRMED"

    paged = client.get(
        "/api/admin/reservations",
        params={"page": 1, "page_size": 1},
        headers=manager_headers,
    )
    assert paged.status_code == 200
    assert paged.json()["total"] == 2
    assert len(paged.json()["items"]) == 1

    users = client.get("/api/admin/users", params={"search": "Other"}, headers=manager_headers)
    assert users.status_code == 200
    users_body = users.json()
    assert users_body["total"] == 1
    assert users_body["items"][0]["email"] == "other@test.dz"
    assert users_body["items"][0]["reservation_count"] == 1

    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == "student@test.dz"))
        assert user is not None
        past_day = reservation_date - timedelta(days=14)
        db.add(
            Reservation(
                user_id=user.id,
                room_id=room["id"],
                reservation_date=past_day,
                start_time=time(10, 0),
                end_time=time(11, 0),
                base_price="1000.00",
                discount_percentage="30.00",
                discount_amount="300.00",
                final_price="700.00",
                status=ReservationStatus.CONFIRMED.value,
            )
        )
        db.commit()

    refreshed = client.get("/api/admin/dashboard", headers=manager_headers)
    assert refreshed.status_code == 200
    stats = refreshed.json()
    assert stats["completed_reservations"] == 1
    assert stats["active_reservations"] == 1
    assert stats["total_reservations"] == 3

    with SessionLocal() as db:
        completed = db.scalar(
            select(Reservation).where(
                Reservation.reservation_date == reservation_date - timedelta(days=14)
            )
        )
        assert completed is not None
        assert completed.status == ReservationStatus.COMPLETED.value
