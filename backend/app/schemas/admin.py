from __future__ import annotations

from datetime import date as CalendarDate
from datetime import datetime, time
from typing import Literal

from pydantic import BaseModel, ConfigDict

from app.schemas.common import Money
from app.schemas.room import RoomBrief


class AdminCustomer(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str


class AdminReservationRead(BaseModel):
    id: int
    status: str
    reservation_date: CalendarDate
    start_time: time
    end_time: time
    base_price: Money
    discount_percentage: Money
    discount_amount: Money
    final_price: Money
    created_at: datetime
    cancelled_at: datetime | None = None
    can_cancel: bool = False
    can_reschedule: bool = False
    customer: AdminCustomer
    room: RoomBrief


class AdminReservationPage(BaseModel):
    items: list[AdminReservationRead]
    total: int
    page: int
    page_size: int


class ReservationDayPoint(BaseModel):
    date: CalendarDate
    created: int
    confirmed: int
    completed: int
    cancelled: int


class UpcomingDayLoad(BaseModel):
    date: CalendarDate
    booked_hours: float
    reservations: int


class RoomUtilizationItem(BaseModel):
    room_id: int
    room_name: str
    location: str
    reservations: int
    booked_hours: float
    bookable_hours: float
    utilization_rate: float


class AdminActivityItem(BaseModel):
    id: str
    kind: Literal[
        "RESERVATION_CREATED",
        "RESERVATION_CANCELLED",
        "CLOSURE_CREATED",
        "HOLIDAY_CREATED",
    ]
    title: str
    detail: str
    timestamp: datetime
    room_id: int | None = None
    reservation_id: int | None = None


class AdminDashboardStats(BaseModel):
    total_rooms: int
    active_rooms: int
    inactive_rooms: int
    total_customers: int
    total_reservations: int
    active_reservations: int
    completed_reservations: int
    cancelled_reservations: int
    upcoming_count: int
    today_reservations: int
    cancellation_rate: float
    occupancy_rate: float
    upcoming_reservations: list[AdminReservationRead]
    recent_activity: list[AdminActivityItem]
    daily_reservations: list[ReservationDayPoint]
    upcoming_load: list[UpcomingDayLoad]
    room_utilization: list[RoomUtilizationItem]


class AdminUserRead(AdminCustomer):
    role: str
    university_email_verified: bool
    is_active: bool
    created_at: datetime
    reservation_count: int = 0


class AdminUserPage(BaseModel):
    items: list[AdminUserRead]
    total: int
    page: int
    page_size: int


class AdminUserUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["CUSTOMER", "MANAGER"] | None = None
    is_active: bool | None = None
