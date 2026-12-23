from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.holiday import Holiday
from app.services.holiday_service import COUNTRY_CODE, HolidayProvider, holiday_provider

MANAGER_SOURCE = "MANAGER"
PROVIDER_SOURCE = "PROVIDER"


@dataclass
class HolidayRefreshSummary:
    years: tuple[int, ...] = ()
    created: int = 0
    updated: int = 0
    skipped: int = 0


def refresh_holidays_from_provider(
    db: Session,
    years: list[int] | tuple[int, ...],
    *,
    provider: HolidayProvider | None = None,
) -> HolidayRefreshSummary:
    """Upsert public holidays for the given years from the configured provider.

    Manager-managed rows are never changed, and archived rows are never
    reactivated (a manager archive stays archived). Provider/local rows whose
    name still matches are left untouched, making repeated runs idempotent.
    """
    active_provider = provider or holiday_provider
    requested_years = tuple(sorted(set(years)))
    summary = HolidayRefreshSummary(years=requested_years)

    try:
        for year in requested_years:
            for item in active_provider.fetch_year(year):
                on_date = item.get("date")
                if not isinstance(on_date, date):
                    continue
                name = str(item.get("name") or "Public holiday").strip()[:160] or "Public holiday"
                existing = db.scalar(
                    select(Holiday).where(Holiday.date == on_date, Holiday.country == COUNTRY_CODE)
                )
                if existing is None:
                    db.add(
                        Holiday(
                            date=on_date,
                            name=name,
                            country=COUNTRY_CODE,
                            is_active=True,
                            source=PROVIDER_SOURCE,
                        )
                    )
                    summary.created += 1
                elif existing.source == MANAGER_SOURCE:
                    summary.skipped += 1
                elif existing.name != name:
                    existing.name = name
                    existing.source = PROVIDER_SOURCE
                    summary.updated += 1
                else:
                    summary.skipped += 1
        db.commit()
    except IntegrityError:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    return summary
