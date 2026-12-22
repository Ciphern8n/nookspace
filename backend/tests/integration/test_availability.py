from __future__ import annotations

from datetime import date, timedelta

from tests.helpers import (
    booking_payload,
    create_manager_headers,
    create_room,
    next_friday_date,
    next_open_date,
    register_customer,
)


def _availability(client, *, dates: date, start: str, end: str, headers=None, **extra):
    params = {
        "date": dates.isoformat(),
        "start_time": start,
        "end_time": end,
        **extra,
    }
    response = client.get("/api/rooms/availability", params=params, headers=headers or {})
    assert response.status_code == 200, response.text
    return response.json()


def test_availability_excludes_closed_and_overlapping_rooms(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(client, email="booker@test.dz")
    open_day = next_open_date()

    create_room(client, manager_headers, name="Open Room")
    create_room(client, manager_headers, name="Weekend Closed", closed_on_weekends=True)
    booked_room = create_room(client, manager_headers, name="Booked Room")

    booking = client.post(
        "/api/reservations",
        json=booking_payload(booked_room["id"], open_day, "10:00", "12:00"),
        headers=customer["headers"],
    )
    assert booking.status_code == 201, booking.text

    available = _availability(client, dates=open_day, start="10:00", end="11:00")
    names = {item["room"]["name"] for item in available}
    assert "Open Room" in names
    assert "Weekend Closed" in names
    assert "Booked Room" not in names

    later = _availability(client, dates=open_day, start="12:00", end="13:00")
    assert "Booked Room" in {item["room"]["name"] for item in later}

    friday = next_friday_date()
    friday_available = _availability(client, dates=friday, start="10:00", end="11:00")
    friday_names = {item["room"]["name"] for item in friday_available}
    assert "Open Room" in friday_names
    assert "Weekend Closed" not in friday_names


def test_availability_filters_and_pricing_preview(client) -> None:
    manager_headers = create_manager_headers(client)
    date = next_open_date()
    create_room(
        client,
        manager_headers,
        name="Small Focus",
        capacity=2,
        location="Algiers",
        equipment=["Wi-Fi"],
        base_hourly_price=600,
    )
    create_room(
        client,
        manager_headers,
        name="Team Studio",
        capacity=6,
        location="Algiers",
        equipment=["Wi-Fi", "Projector"],
        base_hourly_price=1000,
    )
    create_room(
        client,
        manager_headers,
        name="Boardroom",
        capacity=8,
        location="Algiers",
        equipment=["Projector"],
        base_hourly_price=2000,
    )
    verified = register_customer(
        client,
        email="verified@test.dz",
        verified=True,
        university_email="verified@univ.test.dz",
    )
    unverified = register_customer(client, email="plain@test.dz")

    filtered = _availability(
        client,
        dates=date,
        start="08:00",
        end="10:00",
        min_capacity=4,
        equipment="Wi-Fi,Projector",
        location="algiers",
    )
    assert [item["room"]["name"] for item in filtered] == ["Team Studio"]
    anonymous_price = filtered[0]["price"]
    assert anonymous_price["base_price"] == 2000.0
    assert anonymous_price["discount_percentage"] == 30.0
    assert anonymous_price["discount_amount"] == 600.0
    assert anonymous_price["final_price"] == 1400.0
    assert anonymous_price["duration_hours"] == 2.0
    assert anonymous_price["off_peak"] is True
    assert anonymous_price["university_eligible"] is False
    assert anonymous_price["discount_reasons"] == ["OFF_PEAK"]

    as_unverified = _availability(
        client,
        dates=date,
        start="08:00",
        end="10:00",
        min_capacity=4,
        equipment="Wi-Fi,Projector",
        headers=unverified["headers"],
    )
    assert as_unverified[0]["price"]["university_eligible"] is False
    assert as_unverified[0]["price"]["discount_reasons"] == ["OFF_PEAK"]

    as_verified = _availability(
        client,
        dates=date,
        start="08:00",
        end="10:00",
        min_capacity=4,
        equipment="Wi-Fi,Projector",
        headers=verified["headers"],
    )
    verified_price = as_verified[0]["price"]
    assert verified_price["university_eligible"] is True
    assert verified_price["discount_percentage"] == 30.0
    assert verified_price["final_price"] == 1400.0
    assert verified_price["discount_reasons"] == ["OFF_PEAK", "UNIVERSITY_EMAIL"]

    midday = _availability(
        client,
        dates=date,
        start="12:00",
        end="13:00",
        min_capacity=4,
        equipment="Wi-Fi,Projector",
    )
    assert midday[0]["price"]["off_peak"] is False
    assert midday[0]["price"]["base_price"] == 1000.0
    assert midday[0]["price"]["final_price"] == 1000.0
    assert midday[0]["price"]["discount_amount"] == 0.0
    assert midday[0]["price"]["discount_reasons"] == []

    everything = _availability(client, dates=date, start="10:00", end="11:00")
    assert [item["room"]["name"] for item in everything] == [
        "Small Focus",
        "Team Studio",
        "Boardroom",
    ]


def test_availability_rejects_past_or_invalid_windows(client) -> None:
    yesterday = date.today() - timedelta(days=1)
    past = client.get(
        "/api/rooms/availability",
        params={
            "date": yesterday.isoformat(),
            "start_time": "10:00",
            "end_time": "11:00",
        },
    )
    assert past.status_code == 422
    assert past.json()["error"]["code"] == "RESERVATION_IN_PAST"

    future = next_open_date()
    reversed_window = client.get(
        "/api/rooms/availability",
        params={
            "date": future.isoformat(),
            "start_time": "12:00",
            "end_time": "11:00",
        },
    )
    assert reversed_window.status_code == 422
    assert reversed_window.json()["error"]["code"] == "INVALID_TIME_RANGE"

    missing = client.get("/api/rooms/availability", params={"date": future.isoformat()})
    assert missing.status_code == 422
    assert missing.json()["error"]["code"] == "VALIDATION_ERROR"
