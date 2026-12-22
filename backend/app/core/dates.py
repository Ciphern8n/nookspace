from __future__ import annotations

from datetime import UTC, date, datetime, time
from zoneinfo import ZoneInfo

from app.exceptions.domain import ValidationAppError

ALGIERS_TZ = ZoneInfo("Africa/Algiers")
WEEKEND_DAYS = {4, 5}  # Friday and Saturday in Algeria


def now_utc() -> datetime:
    return datetime.now(UTC)


def now_algiers() -> datetime:
    return datetime.now(ALGIERS_TZ)


def local_naive_now() -> datetime:
    return now_algiers().replace(tzinfo=None)


def combine_local(reservation_date: date, start_time: time) -> datetime:
    return datetime.combine(reservation_date, start_time)


def ensure_future_slot(reservation_date: date, start_time: time) -> None:
    if combine_local(reservation_date, start_time) <= local_naive_now():
        raise ValidationAppError(
            "Reservations must start in the future.",
            code="RESERVATION_IN_PAST",
            fields=[
                {
                    "field": "reservation_date",
                    "message": "Choose a future date and a start time later than now.",
                }
            ],
        )
