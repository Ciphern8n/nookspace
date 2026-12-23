from __future__ import annotations

from datetime import date, time

from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.dates import combine_local, ensure_future_slot, local_naive_now, now_utc
from app.exceptions.domain import ConflictError, ForbiddenError, NotFoundError
from app.models.reservation import Reservation, ReservationStatus
from app.models.room import Room
from app.models.user import User, UserRole
from app.schemas.reservation import ReservationCreate, ReservationReschedule
from app.services.holiday_service import assert_room_open
from app.services.pricing_service import PriceQuote, calculate_quote, validate_time_window

MAX_ACTIVE_RESERVATIONS = 2
OVERLAP_ERROR_MESSAGE = "This room is already reserved for the selected time range."
QUOTA_ERROR_MESSAGE = (
    "You can hold at most 2 active reservations at a time. "
    "Cancel an existing reservation before booking another."
)


def complete_past_reservations(db: Session) -> int:
    """Mark confirmed reservations whose end time has passed as completed."""
    now_local = local_naive_now()
    result = db.execute(
        update(Reservation)
        .where(
            Reservation.status == ReservationStatus.CONFIRMED.value,
            or_(
                Reservation.reservation_date < now_local.date(),
                and_(
                    Reservation.reservation_date == now_local.date(),
                    Reservation.end_time <= now_local.time(),
                ),
            ),
        )
        .values(status=ReservationStatus.COMPLETED.value, updated_at=func.now())
    )
    return result.rowcount or 0


def _active_reservation_count(db: Session, user_id: int) -> int:
    return (
        db.scalar(
            select(func.count(Reservation.id)).where(
                Reservation.user_id == user_id,
                Reservation.status == ReservationStatus.CONFIRMED.value,
            )
        )
        or 0
    )


def _overlap_exists(
    db: Session,
    room_id: int,
    reservation_date: date,
    start_time: time,
    end_time: time,
    *,
    exclude_id: int | None = None,
) -> bool:
    statement = (
        select(Reservation.id)
        .where(
            Reservation.room_id == room_id,
            Reservation.reservation_date == reservation_date,
            Reservation.status == ReservationStatus.CONFIRMED.value,
            Reservation.start_time < end_time,
            Reservation.end_time > start_time,
        )
        .limit(1)
    )
    if exclude_id is not None:
        statement = statement.where(Reservation.id != exclude_id)
    return db.scalar(statement) is not None


def quote_for_room(
    db: Session,
    *,
    payload: ReservationCreate,
    university_eligible: bool,
) -> PriceQuote:
    validate_time_window(payload.start_time, payload.end_time)
    ensure_future_slot(payload.reservation_date, payload.start_time)

    room = db.get(Room, payload.room_id)
    if room is None:
        raise NotFoundError("Room not found.", code="ROOM_NOT_FOUND")
    if not room.is_active:
        raise ConflictError(
            "This room is not currently available for booking.", code="ROOM_UNAVAILABLE"
        )
    assert_room_open(db, room, payload.reservation_date)
    return calculate_quote(
        room.base_hourly_price,
        payload.start_time,
        payload.end_time,
        university_eligible=university_eligible,
    )


def create_reservation(db: Session, user: User, payload: ReservationCreate) -> Reservation:
    validate_time_window(payload.start_time, payload.end_time)
    ensure_future_slot(payload.reservation_date, payload.start_time)

    try:
        complete_past_reservations(db)

        # Serialize bookings per customer so the two-active-reservation quota
        # cannot be exceeded by concurrent requests.
        locked_user = db.execute(
            select(User).where(User.id == user.id).with_for_update()
        ).scalar_one_or_none()
        if locked_user is None or not locked_user.is_active:
            raise ForbiddenError("This account has been disabled.", code="ACCOUNT_DISABLED")

        if _active_reservation_count(db, locked_user.id) >= MAX_ACTIVE_RESERVATIONS:
            raise ConflictError(
                QUOTA_ERROR_MESSAGE,
                code="ACTIVE_RESERVATION_LIMIT",
                fields=[{"field": "reservation", "message": QUOTA_ERROR_MESSAGE}],
            )

        # Lock the room row so concurrent requests for the same room queue up
        # and the overlap pre-check sees the latest committed bookings.
        room = db.execute(
            select(Room).where(Room.id == payload.room_id).with_for_update()
        ).scalar_one_or_none()
        if room is None:
            raise NotFoundError("Room not found.", code="ROOM_NOT_FOUND")
        if not room.is_active:
            raise ConflictError(
                "This room is not currently available for booking.", code="ROOM_UNAVAILABLE"
            )

        assert_room_open(db, room, payload.reservation_date)

        if _overlap_exists(
            db,
            room.id,
            payload.reservation_date,
            payload.start_time,
            payload.end_time,
        ):
            raise ConflictError(
                OVERLAP_ERROR_MESSAGE,
                code="ROOM_ALREADY_BOOKED",
                fields=[{"field": "start_time", "message": OVERLAP_ERROR_MESSAGE}],
            )

        quote = calculate_quote(
            room.base_hourly_price,
            payload.start_time,
            payload.end_time,
            university_eligible=locked_user.university_email_verified,
        )
        reservation = Reservation(
            user_id=user.id,
            room_id=room.id,
            reservation_date=payload.reservation_date,
            start_time=payload.start_time,
            end_time=payload.end_time,
            base_price=quote.base_price,
            discount_percentage=quote.discount_percentage,
            discount_amount=quote.discount_amount,
            final_price=quote.final_price,
            status=ReservationStatus.CONFIRMED.value,
        )
        db.add(reservation)
        db.commit()
        db.refresh(reservation)
        return reservation
    except IntegrityError as exc:
        db.rollback()
        constraint_name = getattr(getattr(exc.orig, "diag", None), "constraint_name", "") or ""
        if "overlap" in constraint_name or "overlap" in str(exc).lower():
            raise ConflictError(
                OVERLAP_ERROR_MESSAGE,
                code="ROOM_ALREADY_BOOKED",
                fields=[{"field": "start_time", "message": OVERLAP_ERROR_MESSAGE}],
            ) from exc
        raise
    except Exception:
        db.rollback()
        raise


def list_user_reservations(db: Session, user: User) -> list[Reservation]:
    try:
        complete_past_reservations(db)
        db.commit()
    except Exception:
        db.rollback()
        raise

    statement = (
        select(Reservation)
        .where(Reservation.user_id == user.id)
        .order_by(
            Reservation.reservation_date.desc(),
            Reservation.start_time.desc(),
            Reservation.id.desc(),
        )
    )
    return list(db.scalars(statement).all())


def _get_visible_reservation(db: Session, user: User, reservation_id: int) -> Reservation:
    reservation = db.scalar(
        select(Reservation).where(Reservation.id == reservation_id).with_for_update()
    )
    is_owner = reservation is not None and reservation.user_id == user.id
    if reservation is None or (not is_owner and user.role != UserRole.MANAGER.value):
        # Hide other customers' reservations instead of confirming they exist.
        raise NotFoundError("Reservation not found.", code="RESERVATION_NOT_FOUND")
    return reservation


def get_reservation(db: Session, user: User, reservation_id: int) -> Reservation:
    try:
        complete_past_reservations(db)
        db.commit()
    except Exception:
        db.rollback()
        raise
    reservation = db.scalar(select(Reservation).where(Reservation.id == reservation_id))
    is_owner = reservation is not None and reservation.user_id == user.id
    if reservation is None or (not is_owner and user.role != UserRole.MANAGER.value):
        raise NotFoundError("Reservation not found.", code="RESERVATION_NOT_FOUND")
    return reservation


def cancel_reservation(db: Session, user: User, reservation_id: int) -> Reservation:
    try:
        complete_past_reservations(db)
        reservation = _get_visible_reservation(db, user, reservation_id)

        if reservation.status == ReservationStatus.CANCELLED.value:
            raise ConflictError("This reservation is already cancelled.", code="ALREADY_CANCELLED")
        if reservation.status == ReservationStatus.COMPLETED.value:
            raise ConflictError(
                "Completed reservations cannot be cancelled.", code="ALREADY_COMPLETED"
            )
        if combine_local(reservation.reservation_date, reservation.start_time) <= local_naive_now():
            raise ConflictError(
                "Reservations cannot be cancelled after their start time.",
                code="CANNOT_CANCEL_STARTED",
            )

        reservation.status = ReservationStatus.CANCELLED.value
        reservation.cancelled_at = now_utc()
        db.commit()
        db.refresh(reservation)
        return reservation
    except Exception:
        db.rollback()
        raise


def reschedule_reservation(
    db: Session, user: User, reservation_id: int, payload: ReservationReschedule
) -> Reservation:
    validate_time_window(payload.start_time, payload.end_time)
    ensure_future_slot(payload.reservation_date, payload.start_time)

    try:
        complete_past_reservations(db)
        reservation = _get_visible_reservation(db, user, reservation_id)

        if reservation.status == ReservationStatus.CANCELLED.value:
            raise ConflictError("This reservation is already cancelled.", code="ALREADY_CANCELLED")
        if reservation.status == ReservationStatus.COMPLETED.value:
            raise ConflictError(
                "Completed reservations cannot be rescheduled.", code="ALREADY_COMPLETED"
            )
        if combine_local(reservation.reservation_date, reservation.start_time) <= local_naive_now():
            raise ConflictError(
                "Reservations cannot be rescheduled after their start time.",
                code="CANNOT_RESCHEDULE_STARTED",
            )

        # Lock the room after the reservation row, matching booking and closure
        # locking so the overlap check sees the latest committed bookings.
        room = db.execute(
            select(Room).where(Room.id == reservation.room_id).with_for_update()
        ).scalar_one_or_none()
        if room is None:
            raise NotFoundError("Room not found.", code="ROOM_NOT_FOUND")
        if not room.is_active:
            raise ConflictError(
                "This room is not currently available for booking.", code="ROOM_UNAVAILABLE"
            )

        assert_room_open(db, room, payload.reservation_date)

        if _overlap_exists(
            db,
            room.id,
            payload.reservation_date,
            payload.start_time,
            payload.end_time,
            exclude_id=reservation.id,
        ):
            raise ConflictError(
                OVERLAP_ERROR_MESSAGE,
                code="ROOM_ALREADY_BOOKED",
                fields=[{"field": "start_time", "message": OVERLAP_ERROR_MESSAGE}],
            )

        owner = db.get(User, reservation.user_id)
        quote = calculate_quote(
            room.base_hourly_price,
            payload.start_time,
            payload.end_time,
            university_eligible=bool(owner and owner.university_email_verified),
        )
        reservation.reservation_date = payload.reservation_date
        reservation.start_time = payload.start_time
        reservation.end_time = payload.end_time
        reservation.base_price = quote.base_price
        reservation.discount_percentage = quote.discount_percentage
        reservation.discount_amount = quote.discount_amount
        reservation.final_price = quote.final_price
        db.commit()
        db.refresh(reservation)
        return reservation
    except IntegrityError as exc:
        db.rollback()
        constraint_name = getattr(getattr(exc.orig, "diag", None), "constraint_name", "") or ""
        if "overlap" in constraint_name or "overlap" in str(exc).lower():
            raise ConflictError(
                OVERLAP_ERROR_MESSAGE,
                code="ROOM_ALREADY_BOOKED",
                fields=[{"field": "start_time", "message": OVERLAP_ERROR_MESSAGE}],
            ) from exc
        raise
    except Exception:
        db.rollback()
        raise
