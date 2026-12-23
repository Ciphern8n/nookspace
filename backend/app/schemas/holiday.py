from __future__ import annotations

from datetime import date as CalendarDate
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.room import RoomBrief


def _clean_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = " ".join(value.split())
    return cleaned or None


class HolidayRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    date: CalendarDate
    name: str
    country: str
    is_active: bool
    source: str
    created_at: datetime
    updated_at: datetime


class PublicHolidayRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    date: CalendarDate
    name: str
    country: str


class HolidayCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    date: CalendarDate
    name: str = Field(min_length=2, max_length=160)
    country: str = Field(default="DZ", min_length=2, max_length=2)

    @field_validator("name", "country")
    @classmethod
    def clean_text(cls, value: str) -> str:
        return " ".join(value.split()).upper() if len(value) <= 2 else " ".join(value.split())


class HolidayUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=160)
    is_active: bool | None = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str | None) -> str | None:
        return " ".join(value.split()) if value is not None else None


class RoomClosureRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    room_id: int
    date: CalendarDate
    reason: str | None = None
    created_at: datetime


class AdminRoomClosureRead(RoomClosureRead):
    room: RoomBrief
    confirmed_reservations: int = 0


class RoomClosureCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    room_id: int = Field(gt=0)
    date: CalendarDate
    reason: str | None = Field(default=None, max_length=255)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)


class RoomClosureUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    date: CalendarDate | None = None
    reason: str | None = Field(default=None, max_length=255)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)
