from __future__ import annotations

from datetime import date

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.core.dates import local_naive_now
from app.exceptions.domain import ConflictError, NotFoundError, ValidationAppError
from app.models.holiday import Holiday
from app.models.reservation import Reservation, ReservationStatus
from app.models.room import Room
from app.models.room_closure import RoomClosure
from app.schemas.holiday import (
    AdminRoomClosureRead,
    HolidayCreate,
    HolidayUpdate,
    RoomClosureCreate,
    RoomClosureUpdate,
)

SUPPORTED_HOLIDAY_COUNTRY = "DZ"
MANAGER_SOURCE = "MANAGER"


def _today() -> date:
    return local_naive_now().date()


# --------------------------------------------------------------------------- #
# Holidays
# --------------------------------------------------------------------------- #


def list_holidays(
    db: Session,
    *,
    year: int | None = None,
    include_inactive: bool = True,
    date_from: date | None = None,
    date_to: date | None = None,
) -> list[Holiday]:
    statement = select(Holiday).order_by(Holiday.date.asc(), Holiday.id.asc())
    if year is not None:
        statement = statement.where(
            Holiday.date >= date(year, 1, 1),
            Holiday.date <= date(year, 12, 31),
        )
    if date_from is not None:
        statement = statement.where(Holiday.date >= date_from)
    if date_to is not None:
        statement = statement.where(Holiday.date <= date_to)
    if not include_inactive:
        statement = statement.where(Holiday.is_active.is_(True))
    return list(db.scalars(statement).all())


def _get_holiday(db: Session, holiday_id: int) -> Holiday:
    holiday = db.get(Holiday, holiday_id)
    if holiday is None:
        raise NotFoundError("Holiday not found.", code="HOLIDAY_NOT_FOUND")
    return holiday


def _holiday_exists(db: Session, on_date: date, country: str) -> bool:
    return (
        db.scalar(select(Holiday.id).where(Holiday.date == on_date, Holiday.country == country))
        is not None
    )


def create_holiday(db: Session, payload: HolidayCreate) -> Holiday:
    country = payload.country.strip().upper()
    if country != SUPPORTED_HOLIDAY_COUNTRY:
        message = "Only Algerian (DZ) public holidays can be managed here."
        raise ValidationAppError(
            message,
            code="UNSUPPORTED_COUNTRY",
            fields=[{"field": "country", "message": message}],
        )
    if _holiday_exists(db, payload.date, country):
        message = "A holiday already exists on this date."
        raise ConflictError(
            message,
            code="HOLIDAY_EXISTS",
            fields=[{"field": "date", "message": message}],
        )

    holiday = Holiday(
        date=payload.date,
        name=payload.name,
        country=country,
        is_active=True,
        source=MANAGER_SOURCE,
    )
    db.add(holiday)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        message = "A holiday already exists on this date."
        raise ConflictError(
            message,
            code="HOLIDAY_EXISTS",
            fields=[{"field": "date", "message": message}],
        ) from exc
    db.refresh(holiday)
    return holiday


def update_holiday(db: Session, holiday_id: int, payload: HolidayUpdate) -> Holiday:
    holiday = _get_holiday(db, holiday_id)
    fields_set = payload.model_fields_set
    if "name" in fields_set and payload.name is not None:
        holiday.name = payload.name
    if "is_active" in fields_set and payload.is_active is not None:
        holiday.is_active = payload.is_active
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError(
            "The holiday could not be updated because of a conflicting entry.",
            code="HOLIDAY_CONFLICT",
        ) from exc
    db.refresh(holiday)
    return holiday


# --------------------------------------------------------------------------- #
# Room closures
# --------------------------------------------------------------------------- #


def _confirmed_counts(db: Session, pairs: list[tuple[int, date]]) -> dict[tuple[int, date], int]:
    if not pairs:
        return {}
    room_ids = {room_id for room_id, _ in pairs}
    dates = [on_date for _, on_date in pairs]
    rows = db.execute(
        select(Reservation.room_id, Reservation.reservation_date, func.count(Reservation.id))
        .where(
            Reservation.status == ReservationStatus.CONFIRMED.value,
            Reservation.room_id.in_(room_ids),
            Reservation.reservation_date >= min(dates),
            Reservation.reservation_date <= max(dates),
        )
        .group_by(Reservation.room_id, Reservation.reservation_date)
    ).all()
    counts = {(room_id, on_date): int(count) for room_id, on_date, count in rows}
    return {pair: counts.get(pair, 0) for pair in pairs}


def _confirmed_count_for(db: Session, room_id: int, on_date: date) -> int:
    return int(
        db.scalar(
            select(func.count(Reservation.id)).where(
                Reservation.room_id == room_id,
                Reservation.reservation_date == on_date,
                Reservation.status == ReservationStatus.CONFIRMED.value,
            )
        )
        or 0
    )


def _closure_response(closure: RoomClosure, confirmed_reservations: int) -> AdminRoomClosureRead:
    return AdminRoomClosureRead(
        id=closure.id,
        room_id=closure.room_id,
        date=closure.date,
        reason=closure.reason,
        created_at=closure.created_at,
        room=closure.room,
        confirmed_reservations=confirmed_reservations,
    )


def list_closures(
    db: Session,
    *,
    room_id: int | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> list[AdminRoomClosureRead]:
    statement = (
        select(RoomClosure)
        .options(selectinload(RoomClosure.room))
        .order_by(RoomClosure.date.asc(), RoomClosure.room_id.asc(), RoomClosure.id.asc())
    )
    if room_id is not None:
        statement = statement.where(RoomClosure.room_id == room_id)
    if date_from is not None:
        statement = statement.where(RoomClosure.date >= date_from)
    if date_to is not None:
        statement = statement.where(RoomClosure.date <= date_to)
    closures = list(db.scalars(statement).all())
    counts = _confirmed_counts(db, [(closure.room_id, closure.date) for closure in closures])
    return [
        _closure_response(closure, counts.get((closure.room_id, closure.date), 0))
        for closure in closures
    ]


def list_room_closures(
    db: Session,
    room_id: int,
    *,
    date_from: date,
    date_to: date | None = None,
) -> list[RoomClosure]:
    statement = (
        select(RoomClosure)
        .where(RoomClosure.room_id == room_id, RoomClosure.date >= date_from)
        .order_by(RoomClosure.date.asc(), RoomClosure.id.asc())
    )
    if date_to is not None:
        statement = statement.where(RoomClosure.date <= date_to)
    return list(db.scalars(statement).all())


def _get_closure_for_update(db: Session, closure_id: int) -> RoomClosure:
    closure = db.scalar(select(RoomClosure).where(RoomClosure.id == closure_id).with_for_update())
    if closure is None:
        raise NotFoundError("Room closure not found.", code="CLOSURE_NOT_FOUND")
    return closure


def _lock_room(db: Session, room_id: int) -> Room:
    # Locking the room row serializes closures with reservation creation, which
    # takes the same lock before checking closures and existing bookings.
    room = db.scalar(select(Room).where(Room.id == room_id).with_for_update())
    if room is None:
        raise NotFoundError("Room not found.", code="ROOM_NOT_FOUND")
    return room


def _assert_schedulable(db: Session, room_id: int, on_date: date) -> None:
    if on_date < _today():
        message = "Closures can only be scheduled for today or a later date."
        raise ValidationAppError(
            message,
            code="CLOSURE_IN_PAST",
            fields=[{"field": "date", "message": message}],
        )
    duplicate = db.scalar(
        select(RoomClosure.id).where(RoomClosure.room_id == room_id, RoomClosure.date == on_date)
    )
    if duplicate is not None:
        message = "This room is already closed on that date."
        raise ConflictError(
            message,
            code="CLOSURE_EXISTS",
            fields=[{"field": "date", "message": message}],
        )
    confirmed = _confirmed_count_for(db, room_id, on_date)
    if confirmed:
        message = (
            f"This room has {confirmed} confirmed reservation"
            f"{'s' if confirmed != 1 else ''} on that date. "
            "Cancel the reservation first, then schedule the closure."
        )
        raise ConflictError(
            message,
            code="ROOM_HAS_RESERVATIONS",
            fields=[{"field": "date", "message": message}],
        )


def create_closure(db: Session, payload: RoomClosureCreate) -> AdminRoomClosureRead:
    try:
        room = _lock_room(db, payload.room_id)
        _assert_schedulable(db, room.id, payload.date)
        closure = RoomClosure(room_id=room.id, date=payload.date, reason=payload.reason)
        db.add(closure)
        db.commit()
        db.refresh(closure)
        return _closure_response(closure, 0)
    except IntegrityError as exc:
        db.rollback()
        message = "This room is already closed on that date."
        raise ConflictError(
            message,
            code="CLOSURE_EXISTS",
            fields=[{"field": "date", "message": message}],
        ) from exc
    except Exception:
        db.rollback()
        raise


def update_closure(
    db: Session, closure_id: int, payload: RoomClosureUpdate
) -> AdminRoomClosureRead:
    try:
        existing = db.get(RoomClosure, closure_id)
        if existing is None:
            raise NotFoundError("Room closure not found.", code="CLOSURE_NOT_FOUND")
        # Lock the room before the closure row, matching create_closure's order.
        _lock_room(db, existing.room_id)
        closure = _get_closure_for_update(db, closure_id)
        fields_set = payload.model_fields_set

        if "date" in fields_set and payload.date is not None and payload.date != closure.date:
            _assert_schedulable(db, closure.room_id, payload.date)
            closure.date = payload.date
        if "reason" in fields_set:
            closure.reason = payload.reason

        db.commit()
        db.refresh(closure)
        confirmed = _confirmed_count_for(db, closure.room_id, closure.date)
        return _closure_response(closure, confirmed)
    except IntegrityError as exc:
        db.rollback()
        message = "This room is already closed on that date."
        raise ConflictError(
            message,
            code="CLOSURE_EXISTS",
            fields=[{"field": "date", "message": message}],
        ) from exc
    except Exception:
        db.rollback()
        raise


def delete_closure(db: Session, closure_id: int) -> None:
    closure = db.get(RoomClosure, closure_id)
    if closure is None:
        raise NotFoundError("Room closure not found.", code="CLOSURE_NOT_FOUND")
    db.delete(closure)
    db.commit()
