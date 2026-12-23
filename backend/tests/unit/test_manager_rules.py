from __future__ import annotations

from datetime import date, datetime, time
from decimal import Decimal
from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.models.reservation import ReservationStatus
from app.schemas.holiday import HolidayCreate, RoomClosureCreate, RoomClosureUpdate
from app.services.admin_service import (
    _algiers_date,
    _can_cancel,
    _hours_between,
    _operating_hours_between,
    _rate,
)


def test_operating_hours_are_clipped_to_the_dashboard_window() -> None:
    assert _operating_hours_between(time(8, 0), time(10, 0)) == Decimal(2)
    assert _operating_hours_between(time(6, 0), time(9, 0)) == Decimal(1)
    assert _operating_hours_between(time(19, 0), time(23, 0)) == Decimal(1)
    assert _operating_hours_between(time(6, 0), time(7, 0)) == Decimal(0)
    assert _operating_hours_between(time(21, 0), time(23, 0)) == Decimal(0)
    # Raw hours are not clipped for the upcoming-load chart.
    assert _hours_between(time(6, 0), time(9, 0)) == Decimal(3)
    assert _hours_between(time(10, 0), time(10, 0)) == Decimal(0)


def test_rate_helper_rounds_to_one_decimal_and_handles_empty_windows() -> None:
    assert _rate(Decimal(1), Decimal(3)) == 33.3
    assert _rate(Decimal(2), Decimal(168)) == 1.2
    assert _rate(Decimal(0), Decimal(100)) == 0.0
    assert _rate(Decimal(0), Decimal(0)) == 0.0


def test_algiers_date_converts_aware_timestamps_and_accepts_naive_ones() -> None:
    assert _algiers_date(datetime(2026, 12, 23, 23, 30)) == date(2026, 12, 23)
    aware = datetime.fromisoformat("2026-12-23T23:30:00+00:00")
    # 23:30 UTC is already the next day in Africa/Algiers (UTC+1).
    assert _algiers_date(aware) == date(2026, 12, 24)


def test_can_cancel_requires_confirmed_status_and_future_start() -> None:
    now = datetime(2026, 12, 23, 12, 0)
    future = SimpleNamespace(
        status=ReservationStatus.CONFIRMED.value,
        reservation_date=datetime(2026, 12, 24).date(),
        start_time=time(9, 0),
    )
    later_today = SimpleNamespace(
        status=ReservationStatus.CONFIRMED.value,
        reservation_date=datetime(2026, 12, 23).date(),
        start_time=time(13, 0),
    )
    started = SimpleNamespace(
        status=ReservationStatus.CONFIRMED.value,
        reservation_date=datetime(2026, 12, 23).date(),
        start_time=time(11, 59),
    )
    cancelled = SimpleNamespace(
        status=ReservationStatus.CANCELLED.value,
        reservation_date=datetime(2026, 12, 24).date(),
        start_time=time(9, 0),
    )
    completed = SimpleNamespace(
        status=ReservationStatus.COMPLETED.value,
        reservation_date=datetime(2026, 12, 24).date(),
        start_time=time(9, 0),
    )

    assert _can_cancel(future, now) is True
    assert _can_cancel(later_today, now) is True
    assert _can_cancel(started, now) is False
    assert _can_cancel(cancelled, now) is False
    assert _can_cancel(completed, now) is False


def test_closure_and_holiday_schemas_clean_and_validate_input() -> None:
    closure = RoomClosureCreate(room_id=3, date="2027-01-05", reason="  Deep   clean ")
    assert closure.reason == "Deep clean"
    assert RoomClosureCreate(room_id=3, date="2027-01-05", reason="   ").reason is None

    cleared = RoomClosureUpdate(reason=None)
    assert cleared.model_fields_set == {"reason"}
    assert cleared.reason is None
    assert RoomClosureUpdate().model_fields_set == set()

    holiday = HolidayCreate(date="2027-01-01", name="  New   Year ", country="dz")
    assert holiday.name == "New Year"
    assert holiday.country == "DZ"

    with pytest.raises(ValidationError):
        RoomClosureCreate(room_id=0, date="2027-01-05")
    with pytest.raises(ValidationError):
        RoomClosureCreate(room_id=3, date="2027-01-05", reason="x" * 256)
    with pytest.raises(ValidationError):
        HolidayCreate(date="2027-01-01", name="X")
    with pytest.raises(ValidationError):
        HolidayCreate(date="2027-01-01", name="Valid Name", extra="nope")
