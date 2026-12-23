from __future__ import annotations

from datetime import date, time, timedelta

from sqlalchemy import select

from app.core.dates import local_naive_now
from app.db.session import SessionLocal
from app.models.reservation import Reservation, ReservationStatus
from app.models.room_closure import RoomClosure
from app.models.user import User
from tests.helpers import (
    booking_payload,
    create_manager_headers,
    create_room,
    register_customer,
)


def _open_dates(count: int, start_offset: int = 9) -> list[date]:
    """Consecutive open (non-Friday/Saturday) dates, distinct from each other."""
    dates: list[date] = []
    day = date.today() + timedelta(days=start_offset)
    while len(dates) < count:
        if day.weekday() not in {4, 5}:
            dates.append(day)
        day += timedelta(days=1)
    return dates


def _holiday_payload(on_date, name: str = "Test Holiday", country: str = "DZ") -> dict:
    return {"date": on_date.isoformat(), "name": name, "country": country}


def _create_holiday(client, manager_headers, on_date, **overrides) -> dict:
    response = client.post(
        "/api/admin/holidays",
        json=_holiday_payload(on_date, **overrides),
        headers=manager_headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _create_closure(
    client, manager_headers, room_id: int, on_date, reason: str | None = None
) -> dict:
    payload: dict = {"room_id": room_id, "date": on_date.isoformat()}
    if reason is not None:
        payload["reason"] = reason
    response = client.post("/api/admin/closures", json=payload, headers=manager_headers)
    assert response.status_code == 201, response.text
    return response.json()


# --------------------------------------------------------------------------- #
# Holidays
# --------------------------------------------------------------------------- #


def test_holiday_endpoints_require_manager(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(client, email="holiday-customer@test.dz")
    on_date, other_date = _open_dates(2)
    holiday = _create_holiday(client, manager_headers, on_date)

    for method, path, body in (
        ("get", "/api/admin/holidays", None),
        ("post", "/api/admin/holidays", _holiday_payload(other_date)),
        ("patch", f"/api/admin/holidays/{holiday['id']}", {"name": "Archived"}),
    ):
        anonymous = (
            getattr(client, method)(path, json=body) if body else getattr(client, method)(path)
        )
        assert anonymous.status_code == 401
        forbidden = (
            getattr(client, method)(path, json=body, headers=customer["headers"])
            if body
            else getattr(client, method)(path, headers=customer["headers"])
        )
        assert forbidden.status_code == 403
        assert forbidden.json()["error"]["code"] == "FORBIDDEN"


def test_holiday_create_update_list_and_validation(client) -> None:
    manager_headers = create_manager_headers(client)
    date_a, date_b, date_c = _open_dates(3)

    created = _create_holiday(client, manager_headers, date_a, name="  Eid   Test  ")
    assert created["date"] == date_a.isoformat()
    assert created["name"] == "Eid Test"
    assert created["country"] == "DZ"
    assert created["is_active"] is True
    assert created["source"] == "MANAGER"
    assert created["created_at"] and created["updated_at"]

    duplicate = client.post(
        "/api/admin/holidays",
        json=_holiday_payload(date_a, name="Duplicate"),
        headers=manager_headers,
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "HOLIDAY_EXISTS"
    assert duplicate.json()["error"]["fields"][0]["field"] == "date"

    unsupported = client.post(
        "/api/admin/holidays",
        json=_holiday_payload(date_b, country="FR"),
        headers=manager_headers,
    )
    assert unsupported.status_code == 422
    assert unsupported.json()["error"]["code"] == "UNSUPPORTED_COUNTRY"
    assert unsupported.json()["error"]["fields"][0]["field"] == "country"

    invalid = client.post(
        "/api/admin/holidays",
        json={"date": "not-a-date", "name": "X"},
        headers=manager_headers,
    )
    assert invalid.status_code == 422

    extra_field = client.post(
        "/api/admin/holidays",
        json={**_holiday_payload(date_b), "is_active": False},
        headers=manager_headers,
    )
    assert extra_field.status_code == 422

    renamed = client.patch(
        f"/api/admin/holidays/{created['id']}",
        json={"name": "  Eid   al-Adha  "},
        headers=manager_headers,
    )
    assert renamed.status_code == 200
    assert renamed.json()["name"] == "Eid al-Adha"

    archived = client.patch(
        f"/api/admin/holidays/{created['id']}",
        json={"is_active": False},
        headers=manager_headers,
    )
    assert archived.status_code == 200
    assert archived.json()["is_active"] is False
    assert archived.json()["name"] == "Eid al-Adha"

    other_year_date = date_b + timedelta(days=365)
    other_year = _create_holiday(client, manager_headers, other_year_date, name="Next Year")
    all_holidays = client.get("/api/admin/holidays", headers=manager_headers)
    assert all_holidays.status_code == 200
    assert {item["id"] for item in all_holidays.json()} == {created["id"], other_year["id"]}

    active_only = client.get(
        "/api/admin/holidays",
        params={"include_inactive": "false"},
        headers=manager_headers,
    )
    assert [item["id"] for item in active_only.json()] == [other_year["id"]]

    by_year = client.get(
        "/api/admin/holidays",
        params={"year": date_b.year},
        headers=manager_headers,
    )
    expected_ids = {created["id"]}
    if other_year_date.year == date_b.year:
        expected_ids.add(other_year["id"])
    assert {item["id"] for item in by_year.json()} == expected_ids
    assert date_c.year in {date_b.year, other_year_date.year}

    missing = client.patch(
        "/api/admin/holidays/9999", json={"name": "Nope"}, headers=manager_headers
    )
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "HOLIDAY_NOT_FOUND"


def test_manager_holiday_controls_booking_calendar(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(client, email="holiday-booking@test.dz")
    room = create_room(client, manager_headers, name="Holiday Room", closed_on_holidays=True)
    (holiday_date,) = _open_dates(1)
    holiday = _create_holiday(client, manager_headers, holiday_date, name="National Test Day")

    blocked = client.post(
        "/api/reservations",
        json=booking_payload(room["id"], holiday_date, "10:00", "11:00"),
        headers=customer["headers"],
    )
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "ROOM_CLOSED"
    assert "National Test Day" in blocked.json()["error"]["message"]

    archived = client.patch(
        f"/api/admin/holidays/{holiday['id']}",
        json={"is_active": False},
        headers=manager_headers,
    )
    assert archived.status_code == 200

    booked = client.post(
        "/api/reservations",
        json=booking_payload(room["id"], holiday_date, "10:00", "11:00"),
        headers=customer["headers"],
    )
    assert booked.status_code == 201, booked.text


# --------------------------------------------------------------------------- #
# Room closures
# --------------------------------------------------------------------------- #


def test_closure_endpoints_require_manager(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(client, email="closure-customer@test.dz")
    room = create_room(client, manager_headers, name="Closure Guard Room")
    on_date, other_date = _open_dates(2)
    closure = _create_closure(client, manager_headers, room["id"], on_date)

    requests = [
        ("get", "/api/admin/closures", None),
        (
            "post",
            "/api/admin/closures",
            {"room_id": room["id"], "date": other_date.isoformat()},
        ),
        ("patch", f"/api/admin/closures/{closure['id']}", {"reason": "Changed"}),
        ("delete", f"/api/admin/closures/{closure['id']}", None),
    ]
    for method, path, body in requests:
        anonymous = (
            getattr(client, method)(path, json=body) if body else getattr(client, method)(path)
        )
        assert anonymous.status_code == 401
        forbidden = (
            getattr(client, method)(path, json=body, headers=customer["headers"])
            if body
            else getattr(client, method)(path, headers=customer["headers"])
        )
        assert forbidden.status_code == 403


def test_closure_crud_validation_and_booking_integrity(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(client, email="closure-booking@test.dz")
    room = create_room(client, manager_headers, name="Closure Room")
    other_room = create_room(client, manager_headers, name="Second Closure Room")
    date_a, date_b, date_c, date_d = _open_dates(4)

    created = _create_closure(
        client, manager_headers, room["id"], date_a, reason="  Deep   cleaning  "
    )
    assert created["room_id"] == room["id"]
    assert created["date"] == date_a.isoformat()
    assert created["reason"] == "Deep cleaning"
    assert created["room"] == {
        "id": room["id"],
        "name": "Closure Room",
        "location": room["location"],
        "capacity": room["capacity"],
    }
    assert created["confirmed_reservations"] == 0

    duplicate = client.post(
        "/api/admin/closures",
        json={"room_id": room["id"], "date": date_a.isoformat()},
        headers=manager_headers,
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "CLOSURE_EXISTS"

    other_room_closure = _create_closure(
        client, manager_headers, other_room["id"], date_c, reason="Private event"
    )
    same_room_closure = _create_closure(
        client, manager_headers, room["id"], date_c, reason="Staff training"
    )

    past = client.post(
        "/api/admin/closures",
        json={
            "room_id": room["id"],
            "date": (local_naive_now().date() - timedelta(days=1)).isoformat(),
        },
        headers=manager_headers,
    )
    assert past.status_code == 422
    assert past.json()["error"]["code"] == "CLOSURE_IN_PAST"

    bad_reason = client.post(
        "/api/admin/closures",
        json={"room_id": room["id"], "date": date_b.isoformat(), "reason": "x" * 256},
        headers=manager_headers,
    )
    assert bad_reason.status_code == 422

    unknown_room = client.post(
        "/api/admin/closures",
        json={"room_id": 9999, "date": date_b.isoformat()},
        headers=manager_headers,
    )
    assert unknown_room.status_code == 404
    assert unknown_room.json()["error"]["code"] == "ROOM_NOT_FOUND"

    # A scheduled closure blocks customer bookings on that date.
    blocked = client.post(
        "/api/reservations",
        json=booking_payload(room["id"], date_a, "10:00", "11:00"),
        headers=customer["headers"],
    )
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "ROOM_CLOSED"
    assert "Deep cleaning" in blocked.json()["error"]["message"]

    # A date with a confirmed reservation cannot be closed.
    booked = client.post(
        "/api/reservations",
        json=booking_payload(room["id"], date_b, "10:00", "11:00"),
        headers=customer["headers"],
    )
    assert booked.status_code == 201, booked.text
    conflict = client.post(
        "/api/admin/closures",
        json={"room_id": room["id"], "date": date_b.isoformat()},
        headers=manager_headers,
    )
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "ROOM_HAS_RESERVATIONS"
    assert conflict.json()["error"]["fields"][0]["field"] == "date"

    # Moving an existing closure onto a booked date or another closure's date fails.
    move_to_booked = client.patch(
        f"/api/admin/closures/{created['id']}",
        json={"date": date_b.isoformat()},
        headers=manager_headers,
    )
    assert move_to_booked.status_code == 409
    assert move_to_booked.json()["error"]["code"] == "ROOM_HAS_RESERVATIONS"

    move_to_duplicate = client.patch(
        f"/api/admin/closures/{created['id']}",
        json={"date": date_c.isoformat()},
        headers=manager_headers,
    )
    assert move_to_duplicate.status_code == 409
    assert move_to_duplicate.json()["error"]["code"] == "CLOSURE_EXISTS"

    # Editing the reason and clearing it both work.
    updated = client.patch(
        f"/api/admin/closures/{created['id']}",
        json={"date": date_d.isoformat(), "reason": "Maintenance"},
        headers=manager_headers,
    )
    assert updated.status_code == 200
    assert updated.json()["date"] == date_d.isoformat()
    assert updated.json()["reason"] == "Maintenance"

    cleared = client.patch(
        f"/api/admin/closures/{created['id']}",
        json={"reason": None},
        headers=manager_headers,
    )
    assert cleared.status_code == 200
    assert cleared.json()["reason"] is None
    assert cleared.json()["date"] == date_d.isoformat()

    listed = client.get("/api/admin/closures", headers=manager_headers)
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()] == [
        same_room_closure["id"],
        other_room_closure["id"],
        created["id"],
    ]

    filtered = client.get(
        "/api/admin/closures",
        params={"room_id": other_room["id"]},
        headers=manager_headers,
    )
    assert [item["id"] for item in filtered.json()] == [other_room_closure["id"]]

    # Dates above have no confirmed reservations.
    assert all(item["confirmed_reservations"] == 0 for item in listed.json())

    deleted = client.delete(f"/api/admin/closures/{created['id']}", headers=manager_headers)
    assert deleted.status_code == 204
    assert [
        item["id"] for item in client.get("/api/admin/closures", headers=manager_headers).json()
    ] == [same_room_closure["id"], other_room_closure["id"]]

    removed_again = client.delete(f"/api/admin/closures/{created['id']}", headers=manager_headers)
    assert removed_again.status_code == 404
    assert removed_again.json()["error"]["code"] == "CLOSURE_NOT_FOUND"

    unknown_update = client.patch(
        "/api/admin/closures/9999", json={"reason": "Nope"}, headers=manager_headers
    )
    assert unknown_update.status_code == 404

    # Booking is possible again once the closure is removed.
    reopened = client.post(
        "/api/reservations",
        json=booking_payload(room["id"], date_a, "10:00", "11:00"),
        headers=customer["headers"],
    )
    assert reopened.status_code == 201, reopened.text


def test_closure_list_reports_confirmed_reservations_from_existing_data(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(client, email="legacy-closure@test.dz")
    room = create_room(client, manager_headers, name="Legacy Room")
    (on_date,) = _open_dates(1)
    booking = client.post(
        "/api/reservations",
        json=booking_payload(room["id"], on_date, "10:00", "11:00"),
        headers=customer["headers"],
    )
    assert booking.status_code == 201, booking.text

    # Simulate a closure that predates the reservation (for example imported data).
    with SessionLocal() as db:
        db.add(RoomClosure(room_id=room["id"], date=on_date, reason="Imported"))
        db.commit()

    listed = client.get("/api/admin/closures", headers=manager_headers)
    assert listed.status_code == 200
    assert listed.json()[0]["confirmed_reservations"] == 1


# --------------------------------------------------------------------------- #
# Reservations
# --------------------------------------------------------------------------- #


def test_admin_reservation_search_detail_and_cancel_rules(client) -> None:
    manager_headers = create_manager_headers(client)
    alice = register_customer(client, email="alice.manager@test.dz", full_name="Alice Benali")
    bob = register_customer(client, email="bob.manager@test.dz", full_name="Bob Kaci")
    atlas = create_room(client, manager_headers, name="Atlas Studio")
    sahara = create_room(client, manager_headers, name="Sahara Hall")
    date_a, date_b = _open_dates(2)

    alice_booking = client.post(
        "/api/reservations",
        json=booking_payload(atlas["id"], date_a, "10:00", "12:00"),
        headers=alice["headers"],
    )
    assert alice_booking.status_code == 201, alice_booking.text
    bob_booking = client.post(
        "/api/reservations",
        json=booking_payload(sahara["id"], date_b, "13:00", "14:00"),
        headers=bob["headers"],
    )
    assert bob_booking.status_code == 201, bob_booking.text

    # RBAC on the new manager reservation endpoints.
    assert client.get("/api/admin/reservations/1").status_code == 401
    assert client.get("/api/admin/reservations/1", headers=alice["headers"]).status_code == 403
    assert (
        client.patch(
            f"/api/admin/reservations/{alice_booking.json()['id']}/cancel",
            headers=alice["headers"],
        ).status_code
        == 403
    )

    by_room = client.get(
        "/api/admin/reservations", params={"search": "atlas"}, headers=manager_headers
    )
    assert by_room.status_code == 200
    assert by_room.json()["total"] == 1
    assert by_room.json()["items"][0]["id"] == alice_booking.json()["id"]

    by_customer_name = client.get(
        "/api/admin/reservations", params={"search": "Bob"}, headers=manager_headers
    )
    assert [item["id"] for item in by_customer_name.json()["items"]] == [bob_booking.json()["id"]]

    by_customer_email = client.get(
        "/api/admin/reservations",
        params={"search": "ALICE.MANAGER"},
        headers=manager_headers,
    )
    assert [item["id"] for item in by_customer_email.json()["items"]] == [
        alice_booking.json()["id"]
    ]

    no_match = client.get(
        "/api/admin/reservations", params={"search": "nobody"}, headers=manager_headers
    )
    assert no_match.json()["total"] == 0
    assert no_match.json()["items"] == []

    combined = client.get(
        "/api/admin/reservations",
        params={"search": "atlas", "room_id": sahara["id"]},
        headers=manager_headers,
    )
    assert combined.json()["total"] == 0

    detail = client.get(
        f"/api/admin/reservations/{alice_booking.json()['id']}", headers=manager_headers
    )
    assert detail.status_code == 200
    detail_body = detail.json()
    assert detail_body["customer"]["full_name"] == "Alice Benali"
    assert detail_body["room"]["name"] == "Atlas Studio"
    assert detail_body["can_cancel"] is True
    assert detail_body["status"] == "CONFIRMED"

    missing = client.get("/api/admin/reservations/9999", headers=manager_headers)
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "RESERVATION_NOT_FOUND"

    cancelled = client.patch(
        f"/api/admin/reservations/{alice_booking.json()['id']}/cancel",
        headers=manager_headers,
    )
    assert cancelled.status_code == 200
    cancelled_body = cancelled.json()
    assert cancelled_body["status"] == "CANCELLED"
    assert cancelled_body["cancelled_at"] is not None
    assert cancelled_body["can_cancel"] is False

    again = client.patch(
        f"/api/admin/reservations/{alice_booking.json()['id']}/cancel",
        headers=manager_headers,
    )
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "ALREADY_CANCELLED"

    # A started reservation cannot be cancelled.
    with SessionLocal() as db:
        bob_user = db.scalar(select(User).where(User.email == "bob.manager@test.dz"))
        assert bob_user is not None
        started = Reservation(
            user_id=bob_user.id,
            room_id=atlas["id"],
            reservation_date=local_naive_now().date(),
            start_time=time(0, 0),
            end_time=time(23, 59),
            base_price="1000.00",
            discount_percentage="0.00",
            discount_amount="0.00",
            final_price="1000.00",
            status=ReservationStatus.CONFIRMED.value,
        )
        db.add(started)
        db.commit()
        started_id = started.id

    started_detail = client.get(f"/api/admin/reservations/{started_id}", headers=manager_headers)
    assert started_detail.status_code == 200
    assert started_detail.json()["can_cancel"] is False
    started_cancel = client.patch(
        f"/api/admin/reservations/{started_id}/cancel", headers=manager_headers
    )
    assert started_cancel.status_code == 409
    assert started_cancel.json()["error"]["code"] == "CANNOT_CANCEL_STARTED"

    # A completed reservation cannot be cancelled.
    with SessionLocal() as db:
        completed = db.get(Reservation, bob_booking.json()["id"])
        assert completed is not None
        completed.status = ReservationStatus.COMPLETED.value
        db.commit()

    completed_cancel = client.patch(
        f"/api/admin/reservations/{bob_booking.json()['id']}/cancel",
        headers=manager_headers,
    )
    assert completed_cancel.status_code == 409
    assert completed_cancel.json()["error"]["code"] == "ALREADY_COMPLETED"


def test_manager_cancellation_releases_customer_quota(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(client, email="quota.manager@test.dz")
    room_a = create_room(client, manager_headers, name="Quota Room A")
    room_b = create_room(client, manager_headers, name="Quota Room B")
    room_c = create_room(client, manager_headers, name="Quota Room C")
    date_a, date_b, date_c = _open_dates(3)

    first = client.post(
        "/api/reservations",
        json=booking_payload(room_a["id"], date_a, "10:00", "11:00"),
        headers=customer["headers"],
    )
    second = client.post(
        "/api/reservations",
        json=booking_payload(room_b["id"], date_b, "10:00", "11:00"),
        headers=customer["headers"],
    )
    assert first.status_code == 201 and second.status_code == 201
    blocked = client.post(
        "/api/reservations",
        json=booking_payload(room_c["id"], date_c, "10:00", "11:00"),
        headers=customer["headers"],
    )
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "ACTIVE_RESERVATION_LIMIT"

    cancelled = client.patch(
        f"/api/admin/reservations/{first.json()['id']}/cancel", headers=manager_headers
    )
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "CANCELLED"

    allowed = client.post(
        "/api/reservations",
        json=booking_payload(room_c["id"], date_c, "10:00", "11:00"),
        headers=customer["headers"],
    )
    assert allowed.status_code == 201, allowed.text


# --------------------------------------------------------------------------- #
# Room deletion feedback and dashboard insights
# --------------------------------------------------------------------------- #


def test_room_delete_reports_deleted_or_deactivated(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(client, email="delete-headers@test.dz")
    fresh = create_room(client, manager_headers, name="Fresh Room")
    fresh_delete = client.delete(f"/api/rooms/{fresh['id']}", headers=manager_headers)
    assert fresh_delete.status_code == 204
    assert fresh_delete.headers["X-Room-Delete-Result"] == "deleted"

    historic = create_room(client, manager_headers, name="Historic Header Room")
    booking = client.post(
        "/api/reservations",
        json=booking_payload(historic["id"], _open_dates(1)[0], "10:00", "11:00"),
        headers=customer["headers"],
    )
    assert booking.status_code == 201, booking.text
    historic_delete = client.delete(f"/api/rooms/{historic['id']}", headers=manager_headers)
    assert historic_delete.status_code == 204
    assert historic_delete.headers["X-Room-Delete-Result"] == "deactivated"


def test_dashboard_occupancy_activity_and_utilization(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(client, email="insights@test.dz", full_name="Insight User")
    room = create_room(
        client,
        manager_headers,
        name="Insight Room",
        closed_on_weekends=False,
        closed_on_holidays=False,
    )
    booking_date, closure_date, holiday_date = _open_dates(3, start_offset=3)

    holiday = _create_holiday(client, manager_headers, holiday_date, name="Insight Day")
    closure = _create_closure(
        client,
        manager_headers,
        room["id"],
        closure_date,
        reason="Insight maintenance",
    )
    booking = client.post(
        "/api/reservations",
        json=booking_payload(room["id"], booking_date, "10:00", "12:00"),
        headers=customer["headers"],
    )
    assert booking.status_code == 201, booking.text

    response = client.get("/api/admin/dashboard", headers=manager_headers)
    assert response.status_code == 200
    body = response.json()

    # 14-day window = 168 hours minus one 12-hour closure = 156 bookable hours;
    # one 2-hour confirmed booking is 2 / 156 = 1.28% -> 1.3%.
    assert body["occupancy_rate"] == 1.3
    assert body["upcoming_count"] == 1
    assert body["cancellation_rate"] == 0.0
    assert body["upcoming_reservations"][0]["id"] == booking.json()["id"]

    utilization = next(item for item in body["room_utilization"] if item["room_id"] == room["id"])
    assert utilization["reservations"] == 1
    assert utilization["booked_hours"] == 2.0
    assert utilization["bookable_hours"] == 156.0
    assert utilization["utilization_rate"] == 1.3

    load_by_date = {item["date"]: item for item in body["upcoming_load"]}
    assert load_by_date[booking_date.isoformat()]["booked_hours"] == 2.0
    assert load_by_date[booking_date.isoformat()]["reservations"] == 1
    assert len(body["upcoming_load"]) == 7

    daily_by_date = {item["date"]: item for item in body["daily_reservations"]}
    today_point = daily_by_date[local_naive_now().date().isoformat()]
    assert today_point["created"] == 1
    assert today_point["confirmed"] == 1

    activity_kinds = [item["kind"] for item in body["recent_activity"]]
    assert activity_kinds[0] == "RESERVATION_CREATED"
    assert "HOLIDAY_CREATED" in activity_kinds
    assert "CLOSURE_CREATED" in activity_kinds
    closure_activity = next(
        item for item in body["recent_activity"] if item["kind"] == "CLOSURE_CREATED"
    )
    assert closure_activity["detail"] == (
        f"Insight Room closed on {closure['date']} · Insight maintenance"
    )
    holiday_activity = next(
        item for item in body["recent_activity"] if item["kind"] == "HOLIDAY_CREATED"
    )
    assert holiday_activity["detail"] == f"Insight Day · {holiday['date']}"


def test_dashboard_room_utilization_excludes_closed_dates(client) -> None:
    manager_headers = create_manager_headers(client)
    today = local_naive_now().date()
    window_end = today + timedelta(days=13)

    weekday_room = create_room(
        client, manager_headers, name="Weekday Room", closed_on_weekends=True
    )
    create_room(client, manager_headers, name="Open Room", closed_on_weekends=False)

    # Count weekend days inside the 14-day window.
    weekend_days = sum(
        1 for offset in range(14) if (today + timedelta(days=offset)).weekday() in {4, 5}
    )
    data = client.get("/api/admin/dashboard", headers=manager_headers).json()
    by_room = {item["room_id"]: item for item in data["room_utilization"]}
    assert by_room[weekday_room["id"]]["bookable_hours"] == float((14 - weekend_days) * 12)
    assert by_room[weekday_room["id"]]["utilization_rate"] == 0.0

    # A closure inside the window removes one more operating day from one room.
    open_room = next(item for item in data["room_utilization"] if item["room_name"] == "Open Room")
    closure_response = client.post(
        "/api/admin/closures",
        json={
            "room_id": open_room["room_id"],
            "date": (today + timedelta(days=1)).isoformat(),
            "reason": "Training",
        },
        headers=manager_headers,
    )
    assert closure_response.status_code == 201, closure_response.text
    assert closure_response.json()["date"] <= window_end.isoformat()

    refreshed = client.get("/api/admin/dashboard", headers=manager_headers).json()
    refreshed_room = next(
        item for item in refreshed["room_utilization"] if item["room_name"] == "Open Room"
    )
    assert refreshed_room["bookable_hours"] == 156.0
