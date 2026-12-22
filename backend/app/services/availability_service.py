from __future__ import annotations

from datetime import date, time

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.dates import ensure_future_slot
from app.models.reservation import Reservation, ReservationStatus
from app.models.room import Room
from app.models.room_closure import RoomClosure
from app.models.user import User
from app.services import room_service
from app.services.holiday_service import active_holiday_map, calendar_closed_reason
from app.services.pricing_service import PriceQuote, calculate_quote, validate_time_window


def parse_equipment_filter(raw: str | None) -> list[str]:
    if not raw:
        return []
    seen: set[str] = set()
    names: list[str] = []
    for part in raw.split(","):
        name = " ".join(part.split())
        if not name:
            continue
        key = name.lower()
        if key in seen:
            continue
        seen.add(key)
        names.append(name)
    return names


def search_available_rooms(
    db: Session,
    *,
    reservation_date: date,
    start_time: time,
    end_time: time,
    min_capacity: int | None = None,
    equipment: str | None = None,
    location: str | None = None,
    search: str | None = None,
    user: User | None = None,
) -> list[tuple[Room, PriceQuote]]:
    validate_time_window(start_time, end_time)
    ensure_future_slot(reservation_date, start_time)

    rooms = room_service.list_rooms(
        db,
        include_inactive=False,
        min_capacity=min_capacity,
        equipment=parse_equipment_filter(equipment),
        location=location,
        search=search,
    )
    if not rooms:
        return []

    booked_room_ids = set(
        db.scalars(
            select(Reservation.room_id).where(
                Reservation.reservation_date == reservation_date,
                Reservation.status == ReservationStatus.CONFIRMED.value,
                Reservation.start_time < end_time,
                Reservation.end_time > start_time,
            )
        ).all()
    )
    closed_room_ids = set(
        db.scalars(select(RoomClosure.room_id).where(RoomClosure.date == reservation_date)).all()
    )
    holidays = active_holiday_map(db, {reservation_date})
    holiday_name = holidays.get(reservation_date)
    university_eligible = bool(user and user.university_email_verified)

    available: list[tuple[Room, PriceQuote]] = []
    for room in rooms:
        if room.id in booked_room_ids or room.id in closed_room_ids:
            continue
        if calendar_closed_reason(room, reservation_date, holiday_name) is not None:
            continue
        quote = calculate_quote(
            room.base_hourly_price,
            start_time,
            end_time,
            university_eligible=university_eligible,
        )
        available.append((room, quote))

    available.sort(key=lambda item: (item[0].base_hourly_price, item[0].name.casefold()))
    return available
