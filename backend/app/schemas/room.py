from __future__ import annotations

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.common import Money


def _clean_equipment(values: list[str]) -> list[str]:
    seen: set[str] = set()
    cleaned: list[str] = []
    for value in values:
        name = " ".join(value.split())
        if not name:
            continue
        key = name.casefold()
        if key in seen:
            continue
        seen.add(key)
        cleaned.append(name[:80])
    return cleaned


class RoomBase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=120)
    description: str = Field(default="", max_length=2000)
    capacity: int = Field(ge=1, le=200)
    location: str = Field(min_length=2, max_length=160)
    base_hourly_price: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    is_active: bool = True
    closed_on_weekends: bool = False
    closed_on_holidays: bool = True

    @field_validator("name", "location")
    @classmethod
    def clean_text(cls, value: str) -> str:
        return " ".join(value.split())


class RoomCreate(RoomBase):
    equipment: list[str] = Field(default_factory=list, max_length=30)

    @field_validator("equipment")
    @classmethod
    def clean_room_equipment(cls, value: list[str]) -> list[str]:
        return _clean_equipment(value)


class RoomUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    capacity: int | None = Field(default=None, ge=1, le=200)
    location: str | None = Field(default=None, min_length=2, max_length=160)
    base_hourly_price: Decimal | None = Field(default=None, ge=0, max_digits=10, decimal_places=2)
    is_active: bool | None = None
    closed_on_weekends: bool | None = None
    closed_on_holidays: bool | None = None
    equipment: list[str] | None = Field(default=None, max_length=30)

    @field_validator("name", "location")
    @classmethod
    def clean_optional_text(cls, value: str | None) -> str | None:
        return " ".join(value.split()) if value is not None else None

    @field_validator("description")
    @classmethod
    def clean_optional_description(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None

    @field_validator("equipment")
    @classmethod
    def clean_room_equipment(cls, value: list[str] | None) -> list[str] | None:
        return _clean_equipment(value) if value is not None else None


class RoomRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str
    capacity: int
    location: str
    base_hourly_price: Money
    is_active: bool
    closed_on_weekends: bool
    closed_on_holidays: bool
    equipment: list[str]
    created_at: datetime
    updated_at: datetime

    @field_validator("equipment", mode="before")
    @classmethod
    def extract_equipment_names(cls, value: object) -> list[str]:
        if not value:
            return []
        names = [item.name if hasattr(item, "name") else str(item) for item in value]  # type: ignore[union-attr]
        return sorted(names, key=str.casefold)


class RoomBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    location: str
    capacity: int
