from __future__ import annotations

from datetime import date, datetime, time

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.common import Money
from app.schemas.room import RoomBrief


class ReservationTimeWindow(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reservation_date: date
    start_time: time
    end_time: time

    @model_validator(mode="after")
    def validate_time_window(self) -> ReservationTimeWindow:
        for value in (self.start_time, self.end_time):
            if value.second or value.microsecond:
                raise ValueError("Times must use whole minutes (HH:MM)")
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be after start_time")
        return self


class ReservationCreate(ReservationTimeWindow):
    room_id: int = Field(gt=0)


class ReservationReschedule(ReservationTimeWindow):
    """New date and time slot for an existing confirmed reservation."""


class PriceBreakdown(BaseModel):
    duration_hours: Money
    base_price: Money
    discount_percentage: Money
    discount_amount: Money
    final_price: Money
    off_peak: bool
    university_eligible: bool
    discount_eligible: bool
    discount_reasons: list[str]


class ReservationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    room_id: int
    reservation_date: date
    start_time: time
    end_time: time
    base_price: Money
    discount_percentage: Money
    discount_amount: Money
    final_price: Money
    status: str
    created_at: datetime
    updated_at: datetime
    cancelled_at: datetime | None = None
    room: RoomBrief
