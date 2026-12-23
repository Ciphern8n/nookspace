from __future__ import annotations

from datetime import date, timedelta

from app.core.dates import local_naive_now
from app.db.session import SessionLocal
from app.models.room_closure import RoomClosure
from tests.helpers import create_manager_headers, create_room


def _today() -> date:
    return local_naive_now().date()


def _future_dates(count: int, *, start_offset: int = 12) -> list[date]:
    dates: list[date] = []
    day = _today() + timedelta(days=start_offset)
    while len(dates) < count:
        if day.weekday() not in {4, 5}:
            dates.append(day)
        day += timedelta(days=1)
    return dates


def _create_holiday(client, manager_headers, on_date: date, name: str) -> dict:
    response = client.post(
        "/api/admin/holidays",
        json={"date": on_date.isoformat(), "name": name, "country": "DZ"},
        headers=manager_headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _create_closure(
    client, manager_headers, room_id: int, on_date: date, reason: str | None = None
) -> dict:
    payload: dict = {"room_id": room_id, "date": on_date.isoformat()}
    if reason is not None:
        payload["reason"] = reason
    response = client.post("/api/admin/closures", json=payload, headers=manager_headers)
    assert response.status_code == 201, response.text
    return response.json()


# --------------------------------------------------------------------------- #
# Public holidays
# --------------------------------------------------------------------------- #


def test_public_holidays_listing_only_returns_active_entries(client) -> None:
    manager_headers = create_manager_headers(client)
    year = _today().year + 5
    active_first = date(year, 1, 5)
    active_second = date(year, 6, 5)
    archived = date(year, 9, 5)

    _create_holiday(client, manager_headers, active_first, "Eid Test")
    _create_holiday(client, manager_headers, active_second, "Spring Test")
    archived_holiday = _create_holiday(client, manager_headers, archived, "Archived Test")
    response = client.patch(
        f"/api/admin/holidays/{archived_holiday['id']}",
        json={"is_active": False},
        headers=manager_headers,
    )
    assert response.status_code == 200, response.text

    response = client.get("/api/holidays", params={"year": year})
    assert response.status_code == 200, response.text
    items = response.json()
    assert [item["date"] for item in items] == [
        active_first.isoformat(),
        active_second.isoformat(),
    ]
    assert [item["name"] for item in items] == ["Eid Test", "Spring Test"]
    assert set(items[0]) == {"date", "name", "country"}
    assert all(item["country"] == "DZ" for item in items)


def test_public_holidays_default_listing_is_next_twelve_months(client) -> None:
    manager_headers = create_manager_headers(client)
    today = _today()
    near = today + timedelta(days=25)
    just_outside = today + timedelta(days=365 + 20)
    past = today - timedelta(days=40)

    _create_holiday(client, manager_headers, near, "Near Holiday")
    _create_holiday(client, manager_headers, just_outside, "Far Holiday")
    _create_holiday(client, manager_headers, past, "Past Holiday")

    response = client.get("/api/holidays")
    assert response.status_code == 200, response.text
    dates = [item["date"] for item in response.json()]
    assert near.isoformat() in dates
    assert just_outside.isoformat() not in dates
    assert past.isoformat() not in dates

    bad_year = client.get("/api/holidays", params={"year": 1999})
    assert bad_year.status_code == 422


# --------------------------------------------------------------------------- #
# Public room closures
# --------------------------------------------------------------------------- #


def test_public_room_closures_list_upcoming_entries(client) -> None:
    manager_headers = create_manager_headers(client)
    room = create_room(client, manager_headers)
    first, second, third = _future_dates(3)
    _create_closure(client, manager_headers, room["id"], first, "Window repairs")
    _create_closure(client, manager_headers, room["id"], third)

    with SessionLocal() as db:
        db.add(
            RoomClosure(
                room_id=room["id"],
                date=_today() - timedelta(days=3),
                reason="Past maintenance",
            )
        )
        db.commit()

    response = client.get(f"/api/rooms/{room['id']}/closures")
    assert response.status_code == 200, response.text
    items = response.json()
    assert [item["date"] for item in items] == [first.isoformat(), third.isoformat()]
    assert items[0]["reason"] == "Window repairs"
    assert items[1]["reason"] is None
    assert set(items[0]) == {"id", "room_id", "date", "reason", "created_at"}

    past_from = client.get(
        f"/api/rooms/{room['id']}/closures",
        params={"date_from": (_today() - timedelta(days=30)).isoformat()},
    )
    assert past_from.status_code == 200
    assert [item["date"] for item in past_from.json()] == [
        first.isoformat(),
        third.isoformat(),
    ]

    filtered = client.get(
        f"/api/rooms/{room['id']}/closures",
        params={"date_from": second.isoformat(), "date_to": second.isoformat()},
    )
    assert filtered.status_code == 200
    assert filtered.json() == []

    only_last = client.get(
        f"/api/rooms/{room['id']}/closures",
        params={"date_to": first.isoformat()},
    )
    assert only_last.status_code == 200
    assert [item["date"] for item in only_last.json()] == [first.isoformat()]


def test_public_room_closures_respect_room_visibility(client) -> None:
    manager_headers = create_manager_headers(client)
    room = create_room(client, manager_headers)
    (closure_date,) = _future_dates(1)
    _create_closure(client, manager_headers, room["id"], closure_date, "Deep clean")

    deactivated = client.patch(
        f"/api/rooms/{room['id']}", json={"is_active": False}, headers=manager_headers
    )
    assert deactivated.status_code == 200, deactivated.text

    anonymous = client.get(f"/api/rooms/{room['id']}/closures")
    assert anonymous.status_code == 404
    assert anonymous.json()["error"]["code"] == "ROOM_NOT_FOUND"

    manager_view = client.get(f"/api/rooms/{room['id']}/closures", headers=manager_headers)
    assert manager_view.status_code == 200
    assert [item["date"] for item in manager_view.json()] == [closure_date.isoformat()]

    missing = client.get("/api/rooms/999999/closures")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "ROOM_NOT_FOUND"
