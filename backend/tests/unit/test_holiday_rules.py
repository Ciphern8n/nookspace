from __future__ import annotations

from datetime import date, timedelta
from types import SimpleNamespace

from app.services.availability_service import parse_equipment_filter
from app.services.holiday_service import (
    calendar_closed_reason,
    is_weekend,
    load_local_holidays,
    local_holidays_for_year,
)


def _next_weekday(target_weekday: int) -> date:
    value = date.today() + timedelta(days=1)
    while value.weekday() != target_weekday:
        value += timedelta(days=1)
    return value


def test_friday_and_saturday_are_weekend_days_in_algeria() -> None:
    friday = _next_weekday(4)
    saturday = friday + timedelta(days=1)
    sunday = friday + timedelta(days=2)
    thursday = friday - timedelta(days=1)

    assert is_weekend(friday) is True
    assert is_weekend(saturday) is True
    assert is_weekend(sunday) is False
    assert is_weekend(thursday) is False


def test_calendar_closed_reason_respects_room_policy() -> None:
    friday = _next_weekday(4)
    tuesday = _next_weekday(1)

    strictly_closed = SimpleNamespace(closed_on_weekends=True, closed_on_holidays=True)
    holiday_open = SimpleNamespace(closed_on_weekends=True, closed_on_holidays=False)
    always_open = SimpleNamespace(closed_on_weekends=False, closed_on_holidays=False)

    weekend_reason = calendar_closed_reason(strictly_closed, friday, None)
    assert weekend_reason is not None
    assert "weekends" in weekend_reason

    holiday_reason = calendar_closed_reason(strictly_closed, tuesday, "Test Holiday")
    assert holiday_reason is not None
    assert "public holidays" in holiday_reason
    assert "Test Holiday" in holiday_reason

    assert calendar_closed_reason(holiday_open, tuesday, "Test Holiday") is None
    assert calendar_closed_reason(holiday_open, friday, None) is not None
    assert calendar_closed_reason(always_open, friday, "Test Holiday") is None
    assert calendar_closed_reason(strictly_closed, tuesday, None) is None


def test_local_holiday_dataset_covers_upcoming_years() -> None:
    holidays = load_local_holidays()
    assert len(holidays) >= 15
    assert {"date": "2027-01-01", "name": "New Year's Day"} in holidays
    upcoming = local_holidays_for_year(date.today().year + 1)
    assert upcoming
    assert all(isinstance(item["date"], date) for item in upcoming)
    assert local_holidays_for_year(1999) == []


def test_equipment_filter_trims_and_deduplicates() -> None:
    assert parse_equipment_filter(None) == []
    assert parse_equipment_filter("") == []
    assert parse_equipment_filter("Wi-Fi,  whiteboard , Wi-Fi,,") == ["Wi-Fi", "whiteboard"]
