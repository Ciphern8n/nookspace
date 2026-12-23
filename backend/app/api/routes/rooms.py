from __future__ import annotations

from datetime import date, time
from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from app.core.dates import local_naive_now
from app.core.dependencies import DbSession, ManagerUser, OptionalUser
from app.exceptions.domain import ForbiddenError
from app.models.user import UserRole
from app.schemas.availability import AvailabilityRoom
from app.schemas.holiday import RoomClosureRead
from app.schemas.room import RoomCreate, RoomRead, RoomUpdate
from app.services import availability_service, calendar_service, room_service
from app.services.pricing_service import quote_to_breakdown

router = APIRouter(prefix="/rooms", tags=["Rooms"])


def _is_manager(user) -> bool:
    return user is not None and user.role == UserRole.MANAGER.value


@router.get(
    "",
    response_model=list[RoomRead],
    summary="List rooms",
    description=(
        "Lists rooms. Customers and anonymous visitors only see active rooms; "
        "managers may pass include_inactive=true."
    ),
)
def list_rooms(
    db: DbSession,
    optional_user: OptionalUser,
    include_inactive: bool = Query(default=False),
    min_capacity: int | None = Query(default=None, ge=1, le=200),
    equipment: str | None = Query(
        default=None, description="Comma-separated equipment names; rooms must have all of them"
    ),
    location: str | None = Query(default=None, max_length=160),
    search: str | None = Query(default=None, max_length=120),
) -> list[RoomRead]:
    if include_inactive and not _is_manager(optional_user):
        raise ForbiddenError("Only managers can view inactive rooms.", code="FORBIDDEN")
    rooms = room_service.list_rooms(
        db,
        include_inactive=include_inactive,
        min_capacity=min_capacity,
        equipment=availability_service.parse_equipment_filter(equipment),
        location=location,
        search=search,
    )
    return [RoomRead.model_validate(room) for room in rooms]


@router.get(
    "/equipment",
    response_model=list[str],
    summary="List equipment names",
)
def list_equipment(db: DbSession) -> list[str]:
    return room_service.list_equipment_names(db)


@router.get(
    "/availability",
    response_model=list[AvailabilityRoom],
    summary="Search available rooms",
    description=(
        "Returns active rooms that are not closed and have no overlapping confirmed "
        "reservation for the requested date and time range. Prices include any "
        "automatic discount, including the verified university-email discount when "
        "the caller is signed in."
    ),
)
def search_availability(
    db: DbSession,
    optional_user: OptionalUser,
    reservation_date: Annotated[date, Query(alias="date")],
    start_time: Annotated[time, Query()],
    end_time: Annotated[time, Query()],
    min_capacity: int | None = Query(default=None, ge=1, le=200),
    equipment: str | None = Query(
        default=None, description="Comma-separated equipment names; rooms must have all of them"
    ),
    location: str | None = Query(default=None, max_length=160),
    search: str | None = Query(default=None, max_length=120),
) -> list[AvailabilityRoom]:
    results = availability_service.search_available_rooms(
        db,
        reservation_date=reservation_date,
        start_time=start_time,
        end_time=end_time,
        min_capacity=min_capacity,
        equipment=equipment,
        location=location,
        search=search,
        user=optional_user,
    )
    return [
        AvailabilityRoom(room=RoomRead.model_validate(room), price=quote_to_breakdown(quote))
        for room, quote in results
    ]


@router.get(
    "/{room_id}",
    response_model=RoomRead,
    summary="Get a room",
)
def get_room(room_id: int, db: DbSession, optional_user: OptionalUser) -> RoomRead:
    room = room_service.get_room(db, room_id, include_inactive=_is_manager(optional_user))
    return RoomRead.model_validate(room)


@router.get(
    "/{room_id}/closures",
    response_model=list[RoomClosureRead],
    summary="List upcoming closures for a room",
    description=(
        "Public closure calendar for an active room. Returns scheduled single-day "
        "closures from today onward, including optional reasons. Past closures are "
        "not exposed."
    ),
)
def list_room_closures(
    room_id: int,
    db: DbSession,
    optional_user: OptionalUser,
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
) -> list[RoomClosureRead]:
    room = room_service.get_room(db, room_id, include_inactive=_is_manager(optional_user))
    today = local_naive_now().date()
    start = max(date_from, today) if date_from is not None else today
    closures = calendar_service.list_room_closures(db, room.id, date_from=start, date_to=date_to)
    return [RoomClosureRead.model_validate(closure) for closure in closures]


@router.post(
    "",
    response_model=RoomRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a room (manager only)",
)
def create_room(payload: RoomCreate, db: DbSession, _: ManagerUser) -> RoomRead:
    room = room_service.create_room(db, payload)
    return RoomRead.model_validate(room)


@router.patch(
    "/{room_id}",
    response_model=RoomRead,
    summary="Update a room (manager only)",
)
def update_room(room_id: int, payload: RoomUpdate, db: DbSession, _: ManagerUser) -> RoomRead:
    room = room_service.update_room(db, room_id, payload)
    return RoomRead.model_validate(room)


@router.delete(
    "/{room_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete or deactivate a room (manager only)",
    description=(
        "Deletes rooms that have never been reserved. Rooms with reservation history "
        "are deactivated instead so past reservations remain intact."
    ),
)
def delete_room(room_id: int, db: DbSession, _: ManagerUser) -> Response:
    outcome = room_service.delete_room(db, room_id)
    # The X-Room-Delete-Result header tells the manager UI whether the room was
    # permanently deleted or kept as an inactive record for reservation history.
    return Response(
        status_code=status.HTTP_204_NO_CONTENT,
        headers={"X-Room-Delete-Result": outcome},
    )
