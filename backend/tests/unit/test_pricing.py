from __future__ import annotations

from datetime import time
from decimal import Decimal

import pytest

from app.exceptions.domain import ValidationAppError
from app.services.pricing_service import (
    calculate_quote,
    quote_to_breakdown,
    validate_time_window,
)


def test_standard_booking_has_no_discount() -> None:
    quote = calculate_quote(Decimal("900.00"), time(13, 0), time(15, 0), university_eligible=False)
    assert quote.duration_hours == Decimal("2.00")
    assert quote.base_price == Decimal("1800.00")
    assert quote.discount_percentage == Decimal("0.00")
    assert quote.discount_amount == Decimal("0.00")
    assert quote.final_price == Decimal("1800.00")
    assert quote.off_peak is False
    assert quote.university_eligible is False
    assert quote.discount_eligible is False
    assert quote.discount_reasons == []


def test_off_peak_window_gets_thirty_percent_discount() -> None:
    quote = calculate_quote(Decimal("900.00"), time(8, 0), time(11, 0), university_eligible=False)
    assert quote.base_price == Decimal("2700.00")
    assert quote.discount_percentage == Decimal("30.00")
    assert quote.discount_amount == Decimal("810.00")
    assert quote.final_price == Decimal("1890.00")
    assert quote.off_peak is True
    assert quote.discount_reasons == ["OFF_PEAK"]


def test_off_peak_window_boundaries() -> None:
    assert (
        calculate_quote(
            Decimal("1000"), time(7, 30), time(10, 30), university_eligible=False
        ).off_peak
        is False
    )
    assert (
        calculate_quote(
            Decimal("1000"), time(8, 0), time(11, 1), university_eligible=False
        ).off_peak
        is False
    )
    assert (
        calculate_quote(
            Decimal("1000"), time(8, 0), time(11, 0), university_eligible=False
        ).off_peak
        is True
    )
    assert (
        calculate_quote(
            Decimal("1000"), time(9, 0), time(9, 30), university_eligible=False
        ).off_peak
        is True
    )


def test_verified_university_email_gets_discount_outside_off_peak() -> None:
    quote = calculate_quote(Decimal("1000.00"), time(14, 0), time(15, 30), university_eligible=True)
    assert quote.duration_hours == Decimal("1.50")
    assert quote.base_price == Decimal("1500.00")
    assert quote.discount_amount == Decimal("450.00")
    assert quote.final_price == Decimal("1050.00")
    assert quote.off_peak is False
    assert quote.discount_reasons == ["UNIVERSITY_EMAIL"]


def test_discounts_are_not_stacked() -> None:
    quote = calculate_quote(Decimal("1000.00"), time(9, 0), time(10, 0), university_eligible=True)
    assert quote.discount_percentage == Decimal("30.00")
    assert quote.discount_amount == Decimal("300.00")
    assert quote.final_price == Decimal("700.00")
    assert quote.discount_reasons == ["OFF_PEAK", "UNIVERSITY_EMAIL"]


def test_money_rounding_uses_half_up_to_two_places() -> None:
    quote = calculate_quote(Decimal("733.33"), time(8, 15), time(9, 45), university_eligible=False)
    assert quote.duration_hours == Decimal("1.50")
    assert quote.base_price == Decimal("1100.00")
    assert quote.discount_amount == Decimal("330.00")
    assert quote.final_price == Decimal("770.00")


def test_invalid_time_interval_is_rejected() -> None:
    with pytest.raises(ValidationAppError) as exc_info:
        validate_time_window(time(10, 0), time(10, 0))
    assert exc_info.value.status_code == 422
    assert exc_info.value.code == "INVALID_TIME_RANGE"

    with pytest.raises(ValidationAppError) as reversed_info:
        calculate_quote(Decimal("900"), time(12, 0), time(11, 0), university_eligible=False)
    assert reversed_info.value.code == "INVALID_TIME_RANGE"


def test_breakdown_serializes_money_as_numbers() -> None:
    quote = calculate_quote(Decimal("1000.00"), time(9, 0), time(10, 0), university_eligible=True)
    data = quote_to_breakdown(quote).model_dump(mode="json")
    assert data["final_price"] == 700.0
    assert isinstance(data["final_price"], float)
    assert data["base_price"] == 1000.0
    assert data["discount_amount"] == 300.0
    assert data["duration_hours"] == 1.0
    assert data["discount_reasons"] == ["OFF_PEAK", "UNIVERSITY_EMAIL"]
