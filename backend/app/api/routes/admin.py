from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Query, Response, status

from app.core.dependencies import DbSession, ManagerUser
from app.models.reservation import ReservationStatus
from app.schemas.admin import (
    AdminDashboardStats,
    AdminReservationPage,
    AdminReservationRead,
    AdminUserPage,
    AdminUserRead,
    AdminUserUpdate,
)
from app.schemas.auth import PasswordResetRequestRead
from app.schemas.holiday import (
    AdminRoomClosureRead,
    HolidayCreate,
    HolidayRead,
    HolidayUpdate,
    RoomClosureCreate,
    RoomClosureUpdate,
)
from app.schemas.reservation import ReservationReschedule
from app.services import admin_service, calendar_service, password_reset_service

router = APIRouter(prefix="/admin", tags=["Administration"])


@router.get(
    "/dashboard",
    response_model=AdminDashboardStats,
    summary="Manager dashboard metrics and insights",
    description=(
        "Returns reservation counts, upcoming reservations, recent manager activity, "
        "booking trends for the last 14 days, booked hours for the next 7 days, and a "
        "14-day room utilization breakdown (08:00–20:00 operating day, closed dates excluded)."
    ),
)
def dashboard(db: DbSession, _: ManagerUser) -> AdminDashboardStats:
    return admin_service.get_dashboard(db)


@router.get(
    "/reservations",
    response_model=AdminReservationPage,
    summary="Search and list all reservations (manager only)",
)
def list_reservations(
    db: DbSession,
    _: ManagerUser,
    status_filter: ReservationStatus | None = Query(
        default=None, alias="status", description="CONFIRMED, CANCELLED or COMPLETED"
    ),
    room_id: int | None = Query(default=None, gt=0),
    user_id: int | None = Query(default=None, gt=0),
    search: str | None = Query(
        default=None,
        max_length=120,
        description="Matches customer name, customer email, or room name",
    ),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> AdminReservationPage:
    return admin_service.list_reservations(
        db,
        status=status_filter.value if status_filter else None,
        room_id=room_id,
        user_id=user_id,
        search=search,
        date_from=date_from,
        date_to=date_to,
        page=page,
        page_size=page_size,
    )


@router.get(
    "/reservations/{reservation_id}",
    response_model=AdminReservationRead,
    summary="Inspect a reservation in detail (manager only)",
)
def get_reservation(reservation_id: int, db: DbSession, _: ManagerUser) -> AdminReservationRead:
    return admin_service.get_reservation(db, reservation_id)


@router.patch(
    "/reservations/{reservation_id}/cancel",
    response_model=AdminReservationRead,
    summary="Cancel an eligible reservation (manager only)",
    description=(
        "Uses the same rules as customer cancellation: only CONFIRMED reservations that "
        "have not started can be cancelled. Completed, already-cancelled, or started "
        "reservations are rejected with 409."
    ),
)
def cancel_reservation(
    reservation_id: int, db: DbSession, manager: ManagerUser
) -> AdminReservationRead:
    return admin_service.cancel_reservation(db, manager, reservation_id)


@router.patch(
    "/reservations/{reservation_id}/reschedule",
    response_model=AdminReservationRead,
    summary="Reschedule a reservation (manager only)",
    description=(
        "Moves a future CONFIRMED reservation to a new date and time window in the same "
        "room. Reuses the customer rescheduling rules: future slot validation, room "
        "opening calendar, overlap protection, and server-side price recalculation."
    ),
)
def reschedule_reservation(
    reservation_id: int,
    payload: ReservationReschedule,
    db: DbSession,
    manager: ManagerUser,
) -> AdminReservationRead:
    return admin_service.reschedule_reservation(db, manager, reservation_id, payload)


@router.get(
    "/users",
    response_model=AdminUserPage,
    summary="List accounts (manager only)",
)
def list_users(
    db: DbSession,
    _: ManagerUser,
    search: str | None = Query(default=None, max_length=120),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> AdminUserPage:
    return admin_service.list_users(db, search=search, page=page, page_size=page_size)


@router.patch(
    "/users/{user_id}",
    response_model=AdminUserRead,
    summary="Change an account's role or active status (manager only)",
    description=(
        "Promotes or demotes an account and/or disables or re-enables sign-in. "
        "Role changes and deactivation revoke the account's existing sessions. "
        "Managers cannot modify their own account, and the last active manager "
        "cannot be demoted or disabled."
    ),
)
def update_user(
    user_id: int, payload: AdminUserUpdate, db: DbSession, manager: ManagerUser
) -> AdminUserRead:
    return admin_service.update_user(db, manager, user_id, payload)


@router.post(
    "/users/{user_id}/password-reset",
    response_model=PasswordResetRequestRead,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Email a password reset link (manager only)",
    description=(
        "Generates a single-use, time-limited password reset link and emails it to the "
        "account's address through Resend. The raw token is never returned or stored, so "
        "managers never see or set passwords. Previous unused links are invalidated; "
        "returns 503 when email delivery is unavailable."
    ),
    responses={
        401: {"description": "Authentication is required."},
        403: {"description": "Manager role required."},
        404: {"description": "Account not found."},
        409: {"description": "The account is disabled."},
        503: {"description": "Email delivery is unavailable."},
    },
)
def request_password_reset(
    user_id: int, db: DbSession, response: Response, _: ManagerUser
) -> PasswordResetRequestRead:
    result = password_reset_service.request_password_reset(db, user_id)
    response.headers["Cache-Control"] = "no-store"
    return PasswordResetRequestRead(
        message="Password reset email sent.",
        expires_in_minutes=result.expires_in_minutes,
    )


@router.get(
    "/holidays",
    response_model=list[HolidayRead],
    summary="List Algerian public holidays (manager only)",
)
def list_holidays(
    db: DbSession,
    _: ManagerUser,
    year: int | None = Query(default=None, ge=2000, le=2100),
    include_inactive: bool = Query(default=True),
) -> list[HolidayRead]:
    holidays = calendar_service.list_holidays(db, year=year, include_inactive=include_inactive)
    return [HolidayRead.model_validate(holiday) for holiday in holidays]


@router.post(
    "/holidays",
    response_model=HolidayRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create an Algerian public holiday (manager only)",
)
def create_holiday(payload: HolidayCreate, db: DbSession, _: ManagerUser) -> HolidayRead:
    holiday = calendar_service.create_holiday(db, payload)
    return HolidayRead.model_validate(holiday)


@router.patch(
    "/holidays/{holiday_id}",
    response_model=HolidayRead,
    summary="Rename or archive/reactivate a holiday (manager only)",
)
def update_holiday(
    holiday_id: int, payload: HolidayUpdate, db: DbSession, _: ManagerUser
) -> HolidayRead:
    holiday = calendar_service.update_holiday(db, holiday_id, payload)
    return HolidayRead.model_validate(holiday)


@router.get(
    "/closures",
    response_model=list[AdminRoomClosureRead],
    summary="List room closures (manager only)",
)
def list_closures(
    db: DbSession,
    _: ManagerUser,
    room_id: int | None = Query(default=None, gt=0),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
) -> list[AdminRoomClosureRead]:
    return calendar_service.list_closures(db, room_id=room_id, date_from=date_from, date_to=date_to)


@router.post(
    "/closures",
    response_model=AdminRoomClosureRead,
    status_code=status.HTTP_201_CREATED,
    summary="Schedule a room closure (manager only)",
    description=(
        "Schedules a single-day closure for a room. Dates in the past are rejected with "
        "422, duplicate closures with 409 CLOSURE_EXISTS, and dates that still hold "
        "confirmed reservations with 409 ROOM_HAS_RESERVATIONS."
    ),
)
def create_closure(
    payload: RoomClosureCreate, db: DbSession, _: ManagerUser
) -> AdminRoomClosureRead:
    return calendar_service.create_closure(db, payload)


@router.patch(
    "/closures/{closure_id}",
    response_model=AdminRoomClosureRead,
    summary="Edit a room closure (manager only)",
)
def update_closure(
    closure_id: int, payload: RoomClosureUpdate, db: DbSession, _: ManagerUser
) -> AdminRoomClosureRead:
    return calendar_service.update_closure(db, closure_id, payload)


@router.delete(
    "/closures/{closure_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove a room closure (manager only)",
)
def delete_closure(closure_id: int, db: DbSession, _: ManagerUser) -> Response:
    calendar_service.delete_closure(db, closure_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
