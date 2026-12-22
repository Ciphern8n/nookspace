from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Query

from app.core.dependencies import DbSession, ManagerUser
from app.models.reservation import ReservationStatus
from app.schemas.admin import AdminDashboardStats, AdminReservationPage, AdminUserPage
from app.services import admin_service

router = APIRouter(prefix="/admin", tags=["Administration"])


@router.get(
    "/dashboard",
    response_model=AdminDashboardStats,
    summary="Manager dashboard metrics",
)
def dashboard(db: DbSession, _: ManagerUser) -> AdminDashboardStats:
    return admin_service.get_dashboard(db)


@router.get(
    "/reservations",
    response_model=AdminReservationPage,
    summary="List all reservations (manager only)",
)
def list_reservations(
    db: DbSession,
    _: ManagerUser,
    status_filter: ReservationStatus | None = Query(
        default=None, alias="status", description="CONFIRMED, CANCELLED or COMPLETED"
    ),
    room_id: int | None = Query(default=None, gt=0),
    user_id: int | None = Query(default=None, gt=0),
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
        date_from=date_from,
        date_to=date_to,
        page=page,
        page_size=page_size,
    )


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
