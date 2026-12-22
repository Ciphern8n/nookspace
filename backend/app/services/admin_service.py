from __future__ import annotations

from datetime import date

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.models.reservation import Reservation, ReservationStatus
from app.models.room import Room
from app.models.user import User, UserRole
from app.schemas.admin import (
    AdminCustomer,
    AdminDashboardStats,
    AdminReservationPage,
    AdminReservationRead,
    AdminUserPage,
    AdminUserRead,
)
from app.services.reservation_service import complete_past_reservations


def _sync_reservation_statuses(db: Session) -> None:
    try:
        complete_past_reservations(db)
        db.commit()
    except Exception:
        db.rollback()
        raise


def _count(db: Session, statement) -> int:
    return int(db.scalar(statement) or 0)


def get_dashboard(db: Session) -> AdminDashboardStats:
    _sync_reservation_statuses(db)
    total_rooms = _count(db, select(func.count(Room.id)))
    active_rooms = _count(db, select(func.count(Room.id)).where(Room.is_active.is_(True)))
    total_customers = _count(
        db, select(func.count(User.id)).where(User.role == UserRole.CUSTOMER.value)
    )
    statuses = dict(
        db.execute(
            select(Reservation.status, func.count(Reservation.id)).group_by(Reservation.status)
        ).all()
    )
    confirmed = int(statuses.get(ReservationStatus.CONFIRMED.value, 0))
    completed = int(statuses.get(ReservationStatus.COMPLETED.value, 0))
    cancelled = int(statuses.get(ReservationStatus.CANCELLED.value, 0))
    return AdminDashboardStats(
        total_rooms=total_rooms,
        active_rooms=active_rooms,
        inactive_rooms=total_rooms - active_rooms,
        total_customers=total_customers,
        total_reservations=confirmed + completed + cancelled,
        active_reservations=confirmed,
        completed_reservations=completed,
        cancelled_reservations=cancelled,
    )


def _reservation_response(reservation: Reservation) -> AdminReservationRead:
    return AdminReservationRead(
        id=reservation.id,
        status=reservation.status,
        reservation_date=reservation.reservation_date,
        start_time=reservation.start_time,
        end_time=reservation.end_time,
        base_price=reservation.base_price,
        discount_percentage=reservation.discount_percentage,
        discount_amount=reservation.discount_amount,
        final_price=reservation.final_price,
        created_at=reservation.created_at,
        cancelled_at=reservation.cancelled_at,
        customer=AdminCustomer.model_validate(reservation.user),
        room=reservation.room,
    )


def list_reservations(
    db: Session,
    *,
    status: str | None = None,
    room_id: int | None = None,
    user_id: int | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    page: int = 1,
    page_size: int = 20,
) -> AdminReservationPage:
    _sync_reservation_statuses(db)
    filters = []
    if status:
        filters.append(Reservation.status == status)
    if room_id:
        filters.append(Reservation.room_id == room_id)
    if user_id:
        filters.append(Reservation.user_id == user_id)
    if date_from:
        filters.append(Reservation.reservation_date >= date_from)
    if date_to:
        filters.append(Reservation.reservation_date <= date_to)

    total = _count(db, select(func.count(Reservation.id)).where(*filters))
    statement = (
        select(Reservation)
        .where(*filters)
        .options(selectinload(Reservation.user), selectinload(Reservation.room))
        .order_by(
            Reservation.reservation_date.desc(),
            Reservation.start_time.desc(),
            Reservation.id.desc(),
        )
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    items = [_reservation_response(reservation) for reservation in db.scalars(statement).all()]
    return AdminReservationPage(items=items, total=total, page=page, page_size=page_size)


def list_users(
    db: Session,
    *,
    search: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> AdminUserPage:
    filters = []
    if search:
        term = f"%{search.strip()}%"
        filters.append(or_(User.full_name.ilike(term), User.email.ilike(term)))

    total = _count(db, select(func.count(User.id)).where(*filters))
    reservation_count = (
        select(Reservation.user_id, func.count(Reservation.id).label("total"))
        .group_by(Reservation.user_id)
        .subquery()
    )
    statement = (
        select(User, func.coalesce(reservation_count.c.total, 0))
        .outerjoin(reservation_count, reservation_count.c.user_id == User.id)
        .where(*filters)
        .order_by(User.created_at.desc(), User.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    items = [
        AdminUserRead(
            id=user.id,
            full_name=user.full_name,
            email=user.email,
            role=user.role,
            university_email_verified=user.university_email_verified,
            is_active=user.is_active,
            created_at=user.created_at,
            reservation_count=int(count),
        )
        for user, count in db.execute(statement).all()
    ]
    return AdminUserPage(items=items, total=total, page=page, page_size=page_size)
