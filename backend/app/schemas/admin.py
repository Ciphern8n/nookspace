from __future__ import annotations

from datetime import date, datetime, time

from pydantic import BaseModel, ConfigDict

from app.schemas.common import Money
from app.schemas.room import RoomBrief


class AdminDashboardStats(BaseModel):
    total_rooms: int
    active_rooms: int
    inactive_rooms: int
    total_customers: int
    total_reservations: int
    active_reservations: int
    completed_reservations: int
    cancelled_reservations: int


class AdminCustomer(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str


class AdminReservationRead(BaseModel):
    id: int
    status: str
    reservation_date: date
    start_time: time
    end_time: time
    base_price: Money
    discount_percentage: Money
    discount_amount: Money
    final_price: Money
    created_at: datetime
    cancelled_at: datetime | None = None
    customer: AdminCustomer
    room: RoomBrief


class AdminReservationPage(BaseModel):
    items: list[AdminReservationRead]
    total: int
    page: int
    page_size: int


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
