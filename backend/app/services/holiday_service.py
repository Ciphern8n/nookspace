from __future__ import annotations

import json
import logging
import time as time_module
from datetime import date
from functools import lru_cache
from pathlib import Path

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dates import WEEKEND_DAYS
from app.exceptions.domain import ConflictError
from app.models.holiday import Holiday
from app.models.room import Room
from app.models.room_closure import RoomClosure

logger = logging.getLogger("nookspace.holidays")

HOLIDAY_DATA_FILE = (
    Path(__file__).resolve().parents[1] / "integrations" / "data" / "jours_feries_dz.json"
)
COUNTRY_CODE = "DZ"


@lru_cache
def load_local_holidays() -> tuple[dict[str, str], ...]:
    try:
        raw = json.loads(HOLIDAY_DATA_FILE.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        logger.exception("Unable to read bundled holiday data")
        return ()
    cleaned: list[dict[str, str]] = []
    for item in raw:
        try:
            parsed_date = date.fromisoformat(str(item["date"]))
        except (KeyError, TypeError, ValueError):
            continue
        cleaned.append(
            {"date": parsed_date.isoformat(), "name": str(item.get("name", "Public holiday"))}
        )
    return tuple(cleaned)


def local_holidays_for_year(year: int) -> list[dict[str, object]]:
    prefix = f"{year}-"
    return [
        {"date": date.fromisoformat(item["date"]), "name": item["name"]}
        for item in load_local_holidays()
        if item["date"].startswith(prefix)
    ]


class HolidayProvider:
    """Fetches public holidays from Nager.Date with a bundled fallback dataset."""

    def __init__(
        self,
        *,
        base_url: str | None = None,
        timeout_seconds: float | None = None,
        cache_ttl_seconds: int | None = None,
    ) -> None:
        self.base_url = (base_url or settings.holiday_provider_url).rstrip("/")
        self.timeout_seconds = timeout_seconds or settings.holiday_provider_timeout_seconds
        self.cache_ttl_seconds = cache_ttl_seconds or settings.holiday_cache_ttl_seconds
        self._cache: dict[int, tuple[float, list[dict[str, object]]]] = {}

    def fetch_year(self, year: int) -> list[dict[str, object]]:
        cached = self._cache.get(year)
        now = time_module.monotonic()
        if cached is not None and now - cached[0] < self.cache_ttl_seconds:
            return cached[1]

        url = f"{self.base_url}/PublicHolidays/{year}/{COUNTRY_CODE}"
        try:
            with httpx.Client(timeout=self.timeout_seconds) as client:
                response = client.get(url)
                response.raise_for_status()
                payload = response.json()
            if not isinstance(payload, list):
                raise ValueError("Holiday provider returned an unexpected payload")
            holidays: list[dict[str, object]] = []
            for item in payload:
                if not isinstance(item, dict):
                    continue
                parsed_date = date.fromisoformat(str(item["date"]))
                name = str(item.get("localName") or item.get("name") or "Public holiday")[:160]
                holidays.append({"date": parsed_date, "name": name})
            if not holidays:
                raise ValueError("Holiday provider returned no holidays")
            self._cache[year] = (now, holidays)
            return holidays
        except Exception as exc:  # noqa: BLE001 - fall back for any provider or network failure
            logger.warning("Holiday provider unavailable for %s: %s", year, exc)
            fallback = local_holidays_for_year(year)
            self._cache[year] = (now, fallback)
            return fallback


holiday_provider = HolidayProvider()


def is_weekend(value: date) -> bool:
    return value.weekday() in WEEKEND_DAYS


def active_holiday_map(db: Session, dates: set[date]) -> dict[date, str]:
    if not dates:
        return {}
    rows = db.execute(
        select(Holiday.date, Holiday.name).where(
            Holiday.is_active.is_(True), Holiday.date.in_(dates)
        )
    ).all()
    return {row_date: name for row_date, name in rows}


def calendar_closed_reason(
    room: Room, reservation_date: date, holiday_name: str | None
) -> str | None:
    if room.closed_on_weekends and is_weekend(reservation_date):
        return "This room is closed on weekends (Friday and Saturday)."
    if room.closed_on_holidays and holiday_name:
        return f"This room is closed on public holidays ({holiday_name})."
    return None


def assert_room_open(db: Session, room: Room, reservation_date: date) -> None:
    closure = db.scalar(
        select(RoomClosure).where(
            RoomClosure.room_id == room.id, RoomClosure.date == reservation_date
        )
    )
    if closure is not None:
        detail = f" ({closure.reason})" if closure.reason else ""
        raise ConflictError(
            f"This room is closed on the selected date{detail}.",
            code="ROOM_CLOSED",
            fields=[{"field": "reservation_date", "message": "The room is closed on this date."}],
        )
    holidays = active_holiday_map(db, {reservation_date})
    reason = calendar_closed_reason(room, reservation_date, holidays.get(reservation_date))
    if reason is not None:
        raise ConflictError(
            reason,
            code="ROOM_CLOSED",
            fields=[{"field": "reservation_date", "message": reason}],
        )
