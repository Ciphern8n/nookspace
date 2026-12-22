from __future__ import annotations

from dataclasses import dataclass
from datetime import time
from decimal import ROUND_HALF_UP, Decimal

from app.exceptions.domain import ValidationAppError
from app.schemas.reservation import PriceBreakdown

DISCOUNT_PERCENTAGE = Decimal("30.00")
OFF_PEAK_START = time(8, 0)
OFF_PEAK_END = time(11, 0)
TWO_PLACES = Decimal("0.01")


@dataclass(frozen=True)
class PriceQuote:
    duration_hours: Decimal
    base_price: Decimal
    discount_percentage: Decimal
    discount_amount: Decimal
    final_price: Decimal
    off_peak: bool
    university_eligible: bool
    discount_eligible: bool
    discount_reasons: list[str]


def validate_time_window(start_time: time, end_time: time) -> None:
    if end_time <= start_time:
        raise ValidationAppError(
            "End time must be after start time.",
            code="INVALID_TIME_RANGE",
            fields=[{"field": "end_time", "message": "End time must be after start time."}],
        )


def duration_minutes(start_time: time, end_time: time) -> int:
    validate_time_window(start_time, end_time)
    start_minutes = start_time.hour * 60 + start_time.minute
    end_minutes = end_time.hour * 60 + end_time.minute
    return end_minutes - start_minutes


def is_off_peak(start_time: time, end_time: time) -> bool:
    return start_time >= OFF_PEAK_START and end_time <= OFF_PEAK_END


def calculate_quote(
    hourly_price: Decimal,
    start_time: time,
    end_time: time,
    *,
    university_eligible: bool,
) -> PriceQuote:
    minutes = duration_minutes(start_time, end_time)
    duration_hours = (Decimal(minutes) / Decimal(60)).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)
    base_price = (Decimal(hourly_price) * Decimal(minutes) / Decimal(60)).quantize(
        TWO_PLACES, rounding=ROUND_HALF_UP
    )

    off_peak = is_off_peak(start_time, end_time)
    reasons: list[str] = []
    if off_peak:
        reasons.append("OFF_PEAK")
    if university_eligible:
        reasons.append("UNIVERSITY_EMAIL")

    discount_eligible = bool(reasons)
    discount_percentage = DISCOUNT_PERCENTAGE if discount_eligible else Decimal("0.00")
    discount_amount = (
        (base_price * discount_percentage / Decimal(100)).quantize(
            TWO_PLACES, rounding=ROUND_HALF_UP
        )
        if discount_eligible
        else Decimal("0.00")
    )
    final_price = base_price - discount_amount

    return PriceQuote(
        duration_hours=duration_hours,
        base_price=base_price,
        discount_percentage=discount_percentage,
        discount_amount=discount_amount,
        final_price=final_price,
        off_peak=off_peak,
        university_eligible=university_eligible,
        discount_eligible=discount_eligible,
        discount_reasons=reasons,
    )


def quote_to_breakdown(quote: PriceQuote) -> PriceBreakdown:
    return PriceBreakdown(
        duration_hours=quote.duration_hours,
        base_price=quote.base_price,
        discount_percentage=quote.discount_percentage,
        discount_amount=quote.discount_amount,
        final_price=quote.final_price,
        off_peak=quote.off_peak,
        university_eligible=quote.university_eligible,
        discount_eligible=quote.discount_eligible,
        discount_reasons=quote.discount_reasons,
    )
