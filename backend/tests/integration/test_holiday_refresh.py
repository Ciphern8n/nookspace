from __future__ import annotations

from datetime import date

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.holiday import Holiday
from app.services.holiday_refresh_service import refresh_holidays_from_provider
from tests.helpers import create_manager_headers


class FakeProvider:
    def __init__(self, entries: dict[int, list[dict]]):
        self.entries = entries
        self.requested_years: list[int] = []

    def fetch_year(self, year: int) -> list[dict]:
        self.requested_years.append(year)
        return self.entries.get(year, [])


def test_refresh_creates_updates_and_preserves_manager_and_archived_rows(client) -> None:
    manager_headers = create_manager_headers(client)
    created_holiday = client.post(
        "/api/admin/holidays",
        json={"date": "2027-01-05", "name": "Manager Day", "country": "DZ"},
        headers=manager_headers,
    )
    assert created_holiday.status_code == 201, created_holiday.text

    with SessionLocal() as db:
        db.add(Holiday(date=date(2027, 2, 1), name="Old Local Name", country="DZ", source="LOCAL"))
        archived = Holiday(
            date=date(2027, 3, 1),
            name="Archived Provider Day",
            country="DZ",
            source="PROVIDER",
            is_active=False,
        )
        db.add(archived)
        db.commit()

    provider = FakeProvider(
        {
            2027: [
                {"date": date(2027, 1, 5), "name": "Provider Override Attempt"},
                {"date": date(2027, 1, 6), "name": "Provider New Day"},
                {"date": date(2027, 2, 1), "name": "Renamed Local Day"},
                {"date": date(2027, 3, 1), "name": "Archived Provider Day"},
            ]
        }
    )

    with SessionLocal() as db:
        summary = refresh_holidays_from_provider(db, [2027], provider=provider)
    assert provider.requested_years == [2027]
    assert summary.years == (2027,)
    assert summary.created == 1
    assert summary.updated == 1
    assert summary.skipped == 2

    with SessionLocal() as db:
        rows = {
            row.date: row
            for row in db.scalars(select(Holiday).where(Holiday.country == "DZ")).all()
        }
        assert rows[date(2027, 1, 5)].name == "Manager Day"
        assert rows[date(2027, 1, 5)].source == "MANAGER"
        assert rows[date(2027, 1, 6)].name == "Provider New Day"
        assert rows[date(2027, 1, 6)].source == "PROVIDER"
        assert rows[date(2027, 1, 6)].is_active is True
        assert rows[date(2027, 2, 1)].name == "Renamed Local Day"
        assert rows[date(2027, 2, 1)].source == "PROVIDER"
        assert rows[date(2027, 3, 1)].is_active is False
        assert rows[date(2027, 3, 1)].name == "Archived Provider Day"

    with SessionLocal() as db:
        repeat = refresh_holidays_from_provider(db, [2027], provider=provider)
    assert repeat.created == 0
    assert repeat.updated == 0
    assert repeat.skipped == 4


def test_refresh_handles_multiple_years_in_one_run() -> None:
    provider = FakeProvider(
        {
            2027: [{"date": date(2027, 12, 31), "name": "New Year Eve"}],
            2028: [{"date": date(2028, 1, 1), "name": "New Year"}],
        }
    )
    with SessionLocal() as db:
        summary = refresh_holidays_from_provider(db, [2028, 2027, 2027], provider=provider)
    assert provider.requested_years == [2027, 2028]
    assert summary.years == (2027, 2028)
    assert summary.created == 2
