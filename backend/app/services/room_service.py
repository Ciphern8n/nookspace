from __future__ import annotations

from sqlalchemy import delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.exceptions.domain import ConflictError, NotFoundError
from app.models.reservation import Reservation
from app.models.room import Equipment, Room
from app.models.room_closure import RoomClosure
from app.schemas.room import RoomCreate, RoomUpdate


def _resolve_equipment(db: Session, names: list[str]) -> list[Equipment]:
    resolved: list[Equipment] = []
    for name in names:
        existing = db.scalar(select(Equipment).where(func.lower(Equipment.name) == name.lower()))
        if existing is None:
            existing = Equipment(name=name)
            db.add(existing)
            db.flush()
        if existing not in resolved:
            resolved.append(existing)
    return resolved


def list_rooms(
    db: Session,
    *,
    include_inactive: bool = False,
    min_capacity: int | None = None,
    equipment: list[str] | None = None,
    location: str | None = None,
    search: str | None = None,
) -> list[Room]:
    statement = select(Room).options(selectinload(Room.equipment))
    if not include_inactive:
        statement = statement.where(Room.is_active.is_(True))
    if min_capacity is not None:
        statement = statement.where(Room.capacity >= min_capacity)
    if location:
        statement = statement.where(Room.location.ilike(f"%{location.strip()}%"))
    if search:
        term = f"%{search.strip()}%"
        statement = statement.where(or_(Room.name.ilike(term), Room.location.ilike(term)))
    if equipment:
        for name in equipment:
            normalized = name.strip().lower()
            if normalized:
                statement = statement.where(
                    Room.equipment.any(func.lower(Equipment.name) == normalized)
                )
    statement = statement.order_by(func.lower(Room.name))
    return list(db.scalars(statement).all())


def get_room(db: Session, room_id: int, *, include_inactive: bool = False) -> Room:
    room = db.scalar(select(Room).where(Room.id == room_id).options(selectinload(Room.equipment)))
    if room is None or (not room.is_active and not include_inactive):
        raise NotFoundError("Room not found.", code="ROOM_NOT_FOUND")
    return room


def list_equipment_names(db: Session) -> list[str]:
    return list(db.scalars(select(Equipment.name).order_by(func.lower(Equipment.name))).all())


def _name_taken(db: Session, name: str, *, exclude_id: int | None = None) -> bool:
    statement = select(Room.id).where(func.lower(Room.name) == name.lower())
    if exclude_id is not None:
        statement = statement.where(Room.id != exclude_id)
    return db.scalar(statement) is not None


def create_room(db: Session, payload: RoomCreate) -> Room:
    if _name_taken(db, payload.name):
        raise ConflictError(
            "A room with this name already exists.",
            code="ROOM_NAME_EXISTS",
            fields=[{"field": "name", "message": "A room with this name already exists."}],
        )
    room = Room(
        name=payload.name,
        description=payload.description,
        capacity=payload.capacity,
        location=payload.location,
        base_hourly_price=payload.base_hourly_price,
        is_active=payload.is_active,
        closed_on_weekends=payload.closed_on_weekends,
        closed_on_holidays=payload.closed_on_holidays,
    )
    room.equipment = _resolve_equipment(db, payload.equipment)
    db.add(room)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError(
            "A room with this name already exists.",
            code="ROOM_NAME_EXISTS",
            fields=[{"field": "name", "message": "A room with this name already exists."}],
        ) from exc
    db.refresh(room)
    return room


def update_room(db: Session, room_id: int, payload: RoomUpdate) -> Room:
    room = get_room(db, room_id, include_inactive=True)
    fields_set = payload.model_fields_set

    if "equipment" in fields_set and payload.equipment is not None:
        room.equipment = _resolve_equipment(db, payload.equipment)

    if payload.name is not None and payload.name.lower() != room.name.lower():
        if _name_taken(db, payload.name, exclude_id=room.id):
            raise ConflictError(
                "A room with this name already exists.",
                code="ROOM_NAME_EXISTS",
                fields=[{"field": "name", "message": "A room with this name already exists."}],
            )

    for field in (
        "name",
        "description",
        "capacity",
        "location",
        "base_hourly_price",
        "is_active",
        "closed_on_weekends",
        "closed_on_holidays",
    ):
        if field in fields_set and getattr(payload, field) is not None:
            setattr(room, field, getattr(payload, field))

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError(
            "A room with this name already exists.",
            code="ROOM_NAME_EXISTS",
            fields=[{"field": "name", "message": "A room with this name already exists."}],
        ) from exc
    db.refresh(room)
    return room


def delete_room(db: Session, room_id: int) -> str:
    room = get_room(db, room_id, include_inactive=True)
    reservation_count = db.scalar(
        select(func.count(Reservation.id)).where(Reservation.room_id == room.id)
    )
    if reservation_count:
        room.is_active = False
        db.commit()
        return "deactivated"

    db.execute(delete(RoomClosure).where(RoomClosure.room_id == room.id))
    db.delete(room)
    db.commit()
    return "deleted"
