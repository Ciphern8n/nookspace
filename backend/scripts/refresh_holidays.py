"""Refresh Algerian public holidays from the configured provider.

Run from the backend directory, typically from a scheduled job (cron, Render
cron job, or the repository's scheduled GitHub Actions workflow):

    .venv/bin/python -m scripts.refresh_holidays
    .venv/bin/python -m scripts.refresh_holidays --years 3 --start-year 2027
"""

from __future__ import annotations

import argparse
import sys
from datetime import date
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.db.session import SessionLocal  # noqa: E402
from app.services.holiday_refresh_service import refresh_holidays_from_provider  # noqa: E402


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Refresh Algerian public holidays from the configured provider."
    )
    parser.add_argument(
        "--years",
        type=int,
        default=2,
        help="Number of consecutive years to refresh starting at --start-year (default: 2).",
    )
    parser.add_argument(
        "--start-year",
        type=int,
        default=None,
        help="First year to refresh (default: current year).",
    )
    args = parser.parse_args(argv)
    if args.years < 1 or args.years > 10:
        parser.error("--years must be between 1 and 10")
    return args


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    start_year = args.start_year or date.today().year
    if not 2000 <= start_year <= 2100:
        print("--start-year must be between 2000 and 2100.", file=sys.stderr)
        return 2
    years = list(range(start_year, start_year + args.years))
    with SessionLocal() as db:
        summary = refresh_holidays_from_provider(db, years)
    print(
        "Holiday refresh complete:",
        {
            "years": list(summary.years),
            "created": summary.created,
            "updated": summary.updated,
            "skipped": summary.skipped,
        },
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
