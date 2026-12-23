from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Query

from app.core.dates import local_naive_now
from app.core.dependencies import DbSession
from app.schemas.holiday import PublicHolidayRead
from app.services import calendar_service

router = APIRouter(prefix="/holidays", tags=["Holidays"])

UPCOMING_WINDOW_DAYS = 365


@router.get(
    "",
    response_model=list[PublicHolidayRead],
    summary="List active Algerian public holidays",
    description=(
        "Public read-only holiday calendar. Pass `year` for a full calendar year, or omit "
        "it to list active holidays from today through the next 12 months."
    ),
)
def list_public_holidays(
    db: DbSession,
    year: int | None = Query(default=None, ge=2000, le=2100),
) -> list[PublicHolidayRead]:
    if year is not None:
        holidays = calendar_service.list_holidays(db, year=year, include_inactive=False)
    else:
        today = local_naive_now().date()
        holidays = calendar_service.list_holidays(
            db,
            include_inactive=False,
            date_from=today,
            date_to=today + timedelta(days=UPCOMING_WINDOW_DAYS),
        )
    return [PublicHolidayRead.model_validate(holiday) for holiday in holidays]
