from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class HolidayRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    date: date
    name: str
    country: str
    is_active: bool
    source: str


class HolidayCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    date: date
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


class RoomClosureRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    room_id: int
    date: date
    reason: str | None = None
    created_at: datetime


class RoomClosureCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    room_id: int = Field(gt=0)
    date: date
    reason: str | None = Field(default=None, max_length=255)
