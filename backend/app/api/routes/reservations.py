from __future__ import annotations

from fastapi import APIRouter, status

from app.core.dependencies import CurrentUser, DbSession, OptionalUser
from app.schemas.reservation import (
    PriceBreakdown,
    ReservationCreate,
    ReservationRead,
    ReservationReschedule,
)
from app.services import reservation_service
from app.services.pricing_service import quote_to_breakdown

router = APIRouter(prefix="/reservations", tags=["Reservations"])


@router.post(
    "/quote",
    response_model=PriceBreakdown,
    summary="Preview the reservation price",
    description=(
        "Calculates the exact server-side price for a room and time range, including "
        "the 08:00-11:00 off-peak discount and the verified university-email discount."
    ),
)
def quote_reservation(
    payload: ReservationCreate, db: DbSession, optional_user: OptionalUser
) -> PriceBreakdown:
    quote = reservation_service.quote_for_room(
        db,
        payload=payload,
        university_eligible=bool(optional_user and optional_user.university_email_verified),
    )
    return quote_to_breakdown(quote)


@router.post(
    "",
    response_model=ReservationRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a reservation",
    description=(
        "Creates a confirmed reservation for the signed-in customer. Server-side rules "
        "enforce future dates, room opening calendars, no overlapping reservations, "
        "and a maximum of two active reservations per customer."
    ),
)
def create_reservation(
    payload: ReservationCreate, current_user: CurrentUser, db: DbSession
) -> ReservationRead:
    reservation = reservation_service.create_reservation(db, current_user, payload)
    return ReservationRead.model_validate(reservation)


@router.get(
    "/me",
    response_model=list[ReservationRead],
    summary="List my reservations",
)
def list_my_reservations(current_user: CurrentUser, db: DbSession) -> list[ReservationRead]:
    reservations = reservation_service.list_user_reservations(db, current_user)
    return [ReservationRead.model_validate(reservation) for reservation in reservations]


@router.get(
    "/{reservation_id}",
    response_model=ReservationRead,
    summary="Get a reservation",
)
def get_reservation(
    reservation_id: int, current_user: CurrentUser, db: DbSession
) -> ReservationRead:
    reservation = reservation_service.get_reservation(db, current_user, reservation_id)
    return ReservationRead.model_validate(reservation)


@router.patch(
    "/{reservation_id}/cancel",
    response_model=ReservationRead,
    summary="Cancel a reservation",
    description=(
        "Cancels a future confirmed reservation. Customers can only cancel their own "
        "reservations; managers can cancel any reservation that has not started."
    ),
)
def cancel_reservation(
    reservation_id: int, current_user: CurrentUser, db: DbSession
) -> ReservationRead:
    reservation = reservation_service.cancel_reservation(db, current_user, reservation_id)
    return ReservationRead.model_validate(reservation)


@router.patch(
    "/{reservation_id}/reschedule",
    response_model=ReservationRead,
    summary="Reschedule a reservation",
    description=(
        "Moves a future confirmed reservation to a new date and time window in the same "
        "room. Server-side rules re-check the future slot, room opening calendar, overlap "
        "protection, and recompute the price (including eligible discounts). Only the owner "
        "or a manager can reschedule a reservation."
    ),
)
def reschedule_reservation(
    reservation_id: int, payload: ReservationReschedule, current_user: CurrentUser, db: DbSession
) -> ReservationRead:
    reservation = reservation_service.reschedule_reservation(
        db, current_user, reservation_id, payload
    )
    return ReservationRead.model_validate(reservation)
