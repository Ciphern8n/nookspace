from __future__ import annotations

from tests.helpers import (
    booking_payload,
    create_manager_headers,
    create_room,
    next_open_date,
    register_customer,
)


def test_manager_room_lifecycle_and_rbac(client) -> None:
    customer = register_customer(client, email="customer@test.dz")
    manager_headers = create_manager_headers(client)

    payload = {
        "name": "  Test Room  ",
        "description": "A room for integration tests.",
        "capacity": 4,
        "location": "Algiers",
        "base_hourly_price": 1000,
        "equipment": ["Whiteboard", "Wi-Fi", "whiteboard"],
    }
    created = client.post("/api/rooms", json=payload, headers=manager_headers)
    assert created.status_code == 201, created.text
    room = created.json()
    assert room["name"] == "Test Room"
    assert room["equipment"] == ["Whiteboard", "Wi-Fi"]
    assert room["base_hourly_price"] == 1000.0
    assert room["is_active"] is True

    forbidden = client.post("/api/rooms", json=payload, headers=customer["headers"])
    assert forbidden.status_code == 403
    assert forbidden.json()["error"]["code"] == "FORBIDDEN"

    anonymous = client.post("/api/rooms", json=payload)
    assert anonymous.status_code == 401

    listed = client.get("/api/rooms")
    assert listed.status_code == 200
    assert [item["name"] for item in listed.json()] == ["Test Room"]

    detail = client.get(f"/api/rooms/{room['id']}")
    assert detail.status_code == 200
    assert detail.json()["id"] == room["id"]

    updated = client.patch(
        f"/api/rooms/{room['id']}",
        json={"base_hourly_price": 1250.5, "equipment": ["Projector"]},
        headers=manager_headers,
    )
    assert updated.status_code == 200
    assert updated.json()["base_hourly_price"] == 1250.5
    assert updated.json()["equipment"] == ["Projector"]
    assert updated.json()["capacity"] == 4

    equipment = client.get("/api/rooms/equipment")
    assert equipment.status_code == 200
    assert "Projector" in equipment.json()

    duplicate = client.post(
        "/api/rooms",
        json={**payload, "name": " test room "},
        headers=manager_headers,
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "ROOM_NAME_EXISTS"

    invalid = client.patch(
        f"/api/rooms/{room['id']}", json={"capacity": 0}, headers=manager_headers
    )
    assert invalid.status_code == 422
    assert invalid.json()["error"]["code"] == "VALIDATION_ERROR"

    deleted = client.delete(f"/api/rooms/{room['id']}", headers=manager_headers)
    assert deleted.status_code == 204
    assert client.get(f"/api/rooms/{room['id']}").status_code == 404


def test_room_filters_and_inactive_visibility(client) -> None:
    manager_headers = create_manager_headers(client)
    create_room(
        client,
        manager_headers,
        name="Atlas Alpha",
        capacity=2,
        location="Hydra",
        equipment=["Wi-Fi"],
        base_hourly_price=800,
    )
    create_room(
        client,
        manager_headers,
        name="Sahara Beta",
        capacity=8,
        location="Oran",
        equipment=["Wi-Fi", "Projector"],
        base_hourly_price=2000,
    )
    create_room(
        client,
        manager_headers,
        name="Casbah Gamma",
        capacity=6,
        location="Hydra",
        equipment=["Projector"],
        base_hourly_price=1500,
    )
    inactive = create_room(
        client,
        manager_headers,
        name="Closed Delta",
        capacity=10,
        location="Hydra",
        equipment=["Wi-Fi", "Projector"],
        is_active=False,
    )

    public_names = [room["name"] for room in client.get("/api/rooms").json()]
    assert set(public_names) == {"Atlas Alpha", "Sahara Beta", "Casbah Gamma"}

    denied = client.get("/api/rooms", params={"include_inactive": "true"})
    assert denied.status_code == 403

    manager_all = client.get(
        "/api/rooms", params={"include_inactive": "true"}, headers=manager_headers
    )
    assert manager_all.status_code == 200
    assert {room["name"] for room in manager_all.json()} == {
        "Atlas Alpha",
        "Sahara Beta",
        "Casbah Gamma",
        "Closed Delta",
    }

    capacity = client.get("/api/rooms", params={"min_capacity": 6}).json()
    assert {room["name"] for room in capacity} == {"Sahara Beta", "Casbah Gamma"}

    equipment = client.get("/api/rooms", params={"equipment": "Wi-Fi,Projector"}).json()
    assert [room["name"] for room in equipment] == ["Sahara Beta"]

    location = client.get("/api/rooms", params={"location": "hydra"}).json()
    assert {room["name"] for room in location} == {"Atlas Alpha", "Casbah Gamma"}

    search = client.get("/api/rooms", params={"search": "beta"}).json()
    assert [room["name"] for room in search] == ["Sahara Beta"]

    assert client.get(f"/api/rooms/{inactive['id']}").status_code == 404
    manager_detail = client.get(f"/api/rooms/{inactive['id']}", headers=manager_headers)
    assert manager_detail.status_code == 200
    assert manager_detail.json()["is_active"] is False


def test_delete_room_with_reservation_history_deactivates_it(client) -> None:
    manager_headers = create_manager_headers(client)
    customer = register_customer(client, email="history@test.dz")
    room = create_room(client, manager_headers, name="Historic Room")
    date = next_open_date()

    booking = client.post(
        "/api/reservations",
        json=booking_payload(room["id"], date, "10:00", "12:00"),
        headers=customer["headers"],
    )
    assert booking.status_code == 201, booking.text

    deleted = client.delete(f"/api/rooms/{room['id']}", headers=manager_headers)
    assert deleted.status_code == 204

    assert client.get(f"/api/rooms/{room['id']}").status_code == 404
    as_manager = client.get(f"/api/rooms/{room['id']}", headers=manager_headers)
    assert as_manager.status_code == 200
    assert as_manager.json()["is_active"] is False

    availability = client.get(
        "/api/rooms/availability",
        params={
            "date": date.isoformat(),
            "start_time": "13:00",
            "end_time": "14:00",
        },
    )
    assert availability.status_code == 200
    assert room["name"] not in [item["room"]["name"] for item in availability.json()]
