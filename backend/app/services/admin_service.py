from __future__ import annotations

from datetime import date, datetime, time, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.dates import ALGIERS_TZ, combine_local, local_naive_now
from app.exceptions.domain import ConflictError, NotFoundError, ValidationAppError
from app.models.holiday import Holiday
from app.models.reservation import Reservation, ReservationStatus
from app.models.room import Room
from app.models.room_closure import RoomClosure
from app.models.user import User, UserRole
from app.schemas.admin import (
    AdminActivityItem,
    AdminCustomer,
    AdminDashboardStats,
    AdminReservationPage,
    AdminReservationRead,
    AdminUserPage,
    AdminUserRead,
    AdminUserUpdate,
    ReservationDayPoint,
    RoomUtilizationItem,
    UpcomingDayLoad,
)
from app.schemas.reservation import ReservationReschedule
from app.services.holiday_service import active_holiday_map, is_weekend
from app.services.reservation_service import cancel_reservation as cancel_with_rules
from app.services.reservation_service import complete_past_reservations
from app.services.reservation_service import reschedule_reservation as reschedule_with_rules

DASHBOARD_WINDOW_DAYS = 14
UPCOMING_LOAD_DAYS = 7
OPERATING_START_MINUTES = 8 * 60
OPERATING_END_MINUTES = 20 * 60
OPERATING_HOURS_PER_DAY = Decimal(OPERATING_END_MINUTES - OPERATING_START_MINUTES) / Decimal(60)
TWO_PLACES = Decimal("0.01")
ONE_PLACE = Decimal("0.1")


def _sync_reservation_statuses(db: Session) -> None:
    try:
        complete_past_reservations(db)
        db.commit()
    except Exception:
        db.rollback()
        raise


def _count(db: Session, statement) -> int:
    return int(db.scalar(statement) or 0)


def _round2(value: Decimal) -> float:
    return float(value.quantize(TWO_PLACES, rounding=ROUND_HALF_UP))


def _rate(numerator: Decimal, denominator: Decimal) -> float:
    if denominator <= 0:
        return 0.0
    return float((numerator * 100 / denominator).quantize(ONE_PLACE, rounding=ROUND_HALF_UP))


def _algiers_date(value: datetime) -> date:
    if value.tzinfo is None:
        return value.date()
    return value.astimezone(ALGIERS_TZ).date()


def _minutes(start: time, end: time) -> int:
    return (end.hour * 60 + end.minute) - (start.hour * 60 + start.minute)


def _hours_between(start: time, end: time) -> Decimal:
    return Decimal(max(_minutes(start, end), 0)) / Decimal(60)


def _operating_hours_between(start: time, end: time) -> Decimal:
    start_minutes = max(start.hour * 60 + start.minute, OPERATING_START_MINUTES)
    end_minutes = min(end.hour * 60 + end.minute, OPERATING_END_MINUTES)
    return Decimal(max(end_minutes - start_minutes, 0)) / Decimal(60)


def _can_cancel(reservation: Reservation, now_local: datetime) -> bool:
    if reservation.status != ReservationStatus.CONFIRMED.value:
        return False
    return combine_local(reservation.reservation_date, reservation.start_time) > now_local


def _can_reschedule(reservation: Reservation, now_local: datetime) -> bool:
    return _can_cancel(reservation, now_local)


def _reservation_response(
    reservation: Reservation, now_local: datetime | None = None
) -> AdminReservationRead:
    moment = now_local or local_naive_now()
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
        can_cancel=_can_cancel(reservation, moment),
        can_reschedule=_can_reschedule(reservation, moment),
        customer=AdminCustomer.model_validate(reservation.user),
        room=reservation.room,
    )


def _build_daily_reservations(db: Session, today: date) -> list[ReservationDayPoint]:
    window_start = today - timedelta(days=DASHBOARD_WINDOW_DAYS - 1)
    window_start_utc = datetime.combine(window_start, time.min, tzinfo=ALGIERS_TZ)
    rows = db.execute(
        select(Reservation.status, Reservation.created_at).where(
            Reservation.created_at >= window_start_utc
        )
    ).all()
    buckets: dict[date, dict[str, int]] = {
        window_start
        + timedelta(days=offset): {
            "created": 0,
            "confirmed": 0,
            "completed": 0,
            "cancelled": 0,
        }
        for offset in range(DASHBOARD_WINDOW_DAYS)
    }
    for status, created_at in rows:
        bucket = buckets.get(_algiers_date(created_at))
        if bucket is None:
            continue
        bucket["created"] += 1
        if status == ReservationStatus.CONFIRMED.value:
            bucket["confirmed"] += 1
        elif status == ReservationStatus.COMPLETED.value:
            bucket["completed"] += 1
        elif status == ReservationStatus.CANCELLED.value:
            bucket["cancelled"] += 1
    return [ReservationDayPoint(date=day, **buckets[day]) for day in sorted(buckets)]


def _build_upcoming_load(db: Session, today: date) -> list[UpcomingDayLoad]:
    window_end = today + timedelta(days=UPCOMING_LOAD_DAYS - 1)
    rows = db.execute(
        select(Reservation.reservation_date, Reservation.start_time, Reservation.end_time).where(
            Reservation.status == ReservationStatus.CONFIRMED.value,
            Reservation.reservation_date >= today,
            Reservation.reservation_date <= window_end,
        )
    ).all()
    buckets: dict[date, list[Decimal | int]] = {
        today + timedelta(days=offset): [Decimal(0), 0] for offset in range(UPCOMING_LOAD_DAYS)
    }
    for reservation_date, start_time, end_time in rows:
        bucket = buckets.get(reservation_date)
        if bucket is None:
            continue
        bucket[0] = Decimal(bucket[0]) + _hours_between(start_time, end_time)
        bucket[1] = int(bucket[1]) + 1
    return [
        UpcomingDayLoad(
            date=day,
            booked_hours=_round2(Decimal(values[0])),
            reservations=int(values[1]),
        )
        for day, values in sorted(buckets.items())
    ]


def _build_utilization(db: Session, today: date) -> tuple[list[RoomUtilizationItem], float]:
    window_end = today + timedelta(days=DASHBOARD_WINDOW_DAYS - 1)
    window_dates = [today + timedelta(days=offset) for offset in range(DASHBOARD_WINDOW_DAYS)]
    rooms = list(db.scalars(select(Room).where(Room.is_active.is_(True))).all())
    if not rooms:
        return [], 0.0

    closures = {
        (room_id, on_date)
        for room_id, on_date in db.execute(
            select(RoomClosure.room_id, RoomClosure.date).where(
                RoomClosure.date >= today, RoomClosure.date <= window_end
            )
        ).all()
    }
    holiday_dates = set(active_holiday_map(db, set(window_dates)))
    booked_by_room: dict[int, list[tuple[time, time]]] = {}
    for room_id, _on_date, start_time, end_time in db.execute(
        select(
            Reservation.room_id,
            Reservation.reservation_date,
            Reservation.start_time,
            Reservation.end_time,
        ).where(
            Reservation.status == ReservationStatus.CONFIRMED.value,
            Reservation.reservation_date >= today,
            Reservation.reservation_date <= window_end,
        )
    ).all():
        booked_by_room.setdefault(room_id, []).append((start_time, end_time))

    items: list[RoomUtilizationItem] = []
    total_booked = Decimal(0)
    total_bookable = Decimal(0)
    for room in rooms:
        bookable = Decimal(0)
        for day in window_dates:
            if (room.id, day) in closures:
                continue
            if room.closed_on_weekends and is_weekend(day):
                continue
            if room.closed_on_holidays and day in holiday_dates:
                continue
            bookable += OPERATING_HOURS_PER_DAY
        sessions = booked_by_room.get(room.id, [])
        booked = sum((_operating_hours_between(start, end) for start, end in sessions), Decimal(0))
        total_booked += booked
        total_bookable += bookable
        items.append(
            RoomUtilizationItem(
                room_id=room.id,
                room_name=room.name,
                location=room.location,
                reservations=len(sessions),
                booked_hours=_round2(booked),
                bookable_hours=_round2(bookable),
                utilization_rate=_rate(booked, bookable),
            )
        )
    items.sort(key=lambda item: (-item.utilization_rate, item.room_name.casefold()))
    return items, _rate(total_booked, total_bookable)


def _build_recent_activity(db: Session) -> list[AdminActivityItem]:
    activities: list[AdminActivityItem] = []

    recent_reservations = db.scalars(
        select(Reservation)
        .options(selectinload(Reservation.user), selectinload(Reservation.room))
        .order_by(Reservation.created_at.desc(), Reservation.id.desc())
        .limit(8)
    ).all()
    for reservation in recent_reservations:
        activities.append(
            AdminActivityItem(
                id=f"reservation-{reservation.id}-created",
                kind="RESERVATION_CREATED",
                title="New reservation",
                detail=(
                    f"{reservation.user.full_name} booked {reservation.room.name} on "
                    f"{reservation.reservation_date.isoformat()} · "
                    f"{reservation.start_time.strftime('%H:%M')}–"
                    f"{reservation.end_time.strftime('%H:%M')}"
                ),
                timestamp=reservation.created_at,
                room_id=reservation.room_id,
                reservation_id=reservation.id,
            )
        )

    recent_cancellations = db.scalars(
        select(Reservation)
        .where(Reservation.cancelled_at.is_not(None))
        .options(selectinload(Reservation.user), selectinload(Reservation.room))
        .order_by(Reservation.cancelled_at.desc(), Reservation.id.desc())
        .limit(8)
    ).all()
    for reservation in recent_cancellations:
        if reservation.cancelled_at is None:
            continue
        activities.append(
            AdminActivityItem(
                id=f"reservation-{reservation.id}-cancelled",
                kind="RESERVATION_CANCELLED",
                title="Reservation cancelled",
                detail=(
                    f"{reservation.user.full_name} cancelled {reservation.room.name} on "
                    f"{reservation.reservation_date.isoformat()}"
                ),
                timestamp=reservation.cancelled_at,
                room_id=reservation.room_id,
                reservation_id=reservation.id,
            )
        )

    recent_closures = db.scalars(
        select(RoomClosure)
        .options(selectinload(RoomClosure.room))
        .order_by(RoomClosure.created_at.desc(), RoomClosure.id.desc())
        .limit(5)
    ).all()
    for closure in recent_closures:
        suffix = f" · {closure.reason}" if closure.reason else ""
        activities.append(
            AdminActivityItem(
                id=f"closure-{closure.id}-created",
                kind="CLOSURE_CREATED",
                title="Room closure scheduled",
                detail=f"{closure.room.name} closed on {closure.date.isoformat()}{suffix}",
                timestamp=closure.created_at,
                room_id=closure.room_id,
            )
        )

    recent_holidays = db.scalars(
        select(Holiday).order_by(Holiday.created_at.desc(), Holiday.id.desc()).limit(5)
    ).all()
    for holiday in recent_holidays:
        activities.append(
            AdminActivityItem(
                id=f"holiday-{holiday.id}-created",
                kind="HOLIDAY_CREATED",
                title="Holiday added",
                detail=f"{holiday.name} · {holiday.date.isoformat()}",
                timestamp=holiday.created_at,
            )
        )

    activities.sort(key=lambda item: item.timestamp, reverse=True)
    return activities[:10]


def get_dashboard(db: Session) -> AdminDashboardStats:
    _sync_reservation_statuses(db)
    now_local = local_naive_now()
    today = now_local.date()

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
    total_reservations = confirmed + completed + cancelled

    upcoming_filter = or_(
        Reservation.reservation_date > today,
        (Reservation.reservation_date == today) & (Reservation.start_time > now_local.time()),
    )
    upcoming_count = _count(
        db,
        select(func.count(Reservation.id)).where(
            Reservation.status == ReservationStatus.CONFIRMED.value, upcoming_filter
        ),
    )
    today_reservations = _count(
        db,
        select(func.count(Reservation.id)).where(
            Reservation.reservation_date == today,
            Reservation.status != ReservationStatus.CANCELLED.value,
        ),
    )

    upcoming_reservations = [
        _reservation_response(reservation, now_local)
        for reservation in db.scalars(
            select(Reservation)
            .where(Reservation.status == ReservationStatus.CONFIRMED.value)
            .options(selectinload(Reservation.user), selectinload(Reservation.room))
            .order_by(
                Reservation.reservation_date.asc(),
                Reservation.start_time.asc(),
                Reservation.id.asc(),
            )
            .limit(8)
        ).all()
    ]

    room_utilization, occupancy_rate = _build_utilization(db, today)
    cancellation_rate = _rate(Decimal(cancelled), Decimal(total_reservations))

    return AdminDashboardStats(
        total_rooms=total_rooms,
        active_rooms=active_rooms,
        inactive_rooms=total_rooms - active_rooms,
        total_customers=total_customers,
        total_reservations=total_reservations,
        active_reservations=confirmed,
        completed_reservations=completed,
        cancelled_reservations=cancelled,
        upcoming_count=upcoming_count,
        today_reservations=today_reservations,
        cancellation_rate=cancellation_rate,
        occupancy_rate=occupancy_rate,
        upcoming_reservations=upcoming_reservations,
        recent_activity=_build_recent_activity(db),
        daily_reservations=_build_daily_reservations(db, today),
        upcoming_load=_build_upcoming_load(db, today),
        room_utilization=room_utilization,
    )


def list_reservations(
    db: Session,
    *,
    status: str | None = None,
    room_id: int | None = None,
    user_id: int | None = None,
    search: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    page: int = 1,
    page_size: int = 20,
) -> AdminReservationPage:
    _sync_reservation_statuses(db)
    now_local = local_naive_now()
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
    if search and search.strip():
        term = f"%{search.strip()}%"
        filters.append(
            or_(
                Reservation.user.has(or_(User.full_name.ilike(term), User.email.ilike(term))),
                Reservation.room.has(Room.name.ilike(term)),
            )
        )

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
    items = [
        _reservation_response(reservation, now_local) for reservation in db.scalars(statement).all()
    ]
    return AdminReservationPage(items=items, total=total, page=page, page_size=page_size)


def get_reservation(db: Session, reservation_id: int) -> AdminReservationRead:
    _sync_reservation_statuses(db)
    reservation = db.scalar(
        select(Reservation)
        .where(Reservation.id == reservation_id)
        .options(selectinload(Reservation.user), selectinload(Reservation.room))
    )
    if reservation is None:
        raise NotFoundError("Reservation not found.", code="RESERVATION_NOT_FOUND")
    return _reservation_response(reservation)


def cancel_reservation(db: Session, manager: User, reservation_id: int) -> AdminReservationRead:
    # Reuse the customer cancellation rules so status checks, the start-time
    # cutoff, and row locking stay identical for every cancellation path.
    reservation = cancel_with_rules(db, manager, reservation_id)
    return _reservation_response(reservation)


def reschedule_reservation(
    db: Session, manager: User, reservation_id: int, payload: ReservationReschedule
) -> AdminReservationRead:
    # Reuse the customer rescheduling rules so slot, calendar, overlap, and
    # pricing checks stay identical for customer and manager paths.
    reservation = reschedule_with_rules(db, manager, reservation_id, payload)
    return _reservation_response(reservation)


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


def _admin_user_read(db: Session, user: User) -> AdminUserRead:
    reservation_count = _count(
        db, select(func.count(Reservation.id)).where(Reservation.user_id == user.id)
    )
    return AdminUserRead(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        role=user.role,
        university_email_verified=user.university_email_verified,
        is_active=user.is_active,
        created_at=user.created_at,
        reservation_count=reservation_count,
    )


def update_user(
    db: Session, manager: User, user_id: int, payload: AdminUserUpdate
) -> AdminUserRead:
    fields_set = payload.model_fields_set
    role_given = "role" in fields_set and payload.role is not None
    active_given = "is_active" in fields_set and payload.is_active is not None
    if not role_given and not active_given:
        raise ValidationAppError("Provide a role or account status to update.", code="EMPTY_UPDATE")

    # Lock active managers first so concurrent role changes cannot remove the last one.
    active_managers = list(
        db.scalars(
            select(User)
            .where(User.role == UserRole.MANAGER.value, User.is_active.is_(True))
            .with_for_update()
        ).all()
    )
    target = db.scalar(select(User).where(User.id == user_id).with_for_update())
    if target is None:
        raise NotFoundError("Account not found.", code="USER_NOT_FOUND")

    next_role = payload.role if role_given else target.role
    next_active = payload.is_active if active_given else target.is_active
    changes_role = next_role != target.role
    deactivates = target.is_active and not next_active
    if not changes_role and next_active == target.is_active:
        return _admin_user_read(db, target)

    if target.id == manager.id:
        raise ConflictError(
            "You cannot change the role or deactivate your own account.",
            code="SELF_ACCOUNT_ACTION",
        )

    target_is_active_manager = target.role == UserRole.MANAGER.value and target.is_active
    if target_is_active_manager and (deactivates or next_role != UserRole.MANAGER.value):
        if len(active_managers) <= 1:
            raise ConflictError(
                "At least one active manager account must remain.",
                code="LAST_MANAGER",
            )

    if changes_role:
        target.role = next_role
    if active_given and next_active != target.is_active:
        target.is_active = next_active
    if changes_role or deactivates:
        target.token_version += 1
    db.commit()
    db.refresh(target)
    return _admin_user_read(db, target)
