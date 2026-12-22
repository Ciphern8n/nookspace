"""Idempotent demo data for NookSpace.

Run from the backend directory:
    .venv/bin/python -m scripts.seed
"""

from __future__ import annotations

import sys
from datetime import UTC, date, time, timedelta
from decimal import Decimal
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from pydantic import EmailStr, TypeAdapter, ValidationError  # noqa: E402
from sqlalchemy import func, select  # noqa: E402
from sqlalchemy.exc import IntegrityError  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.core.config import Settings, get_settings  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.models import (  # noqa: E402
    Equipment,
    Holiday,
    Reservation,
    ReservationStatus,
    Room,
    RoomClosure,
    User,
    UserRole,
)
from app.services.holiday_service import load_local_holidays  # noqa: E402
from app.services.pricing_service import calculate_quote  # noqa: E402

WEEKEND_DAYS = {4, 5}

DEMO_USERS = [
    {
        "full_name": "Nadia Benali",
        "email": "manager@nookspace.dz",
        "password": "Manager123!",
        "role": UserRole.MANAGER.value,
    },
    {
        "full_name": "Yacine Haddad",
        "email": "student@nookspace.dz",
        "password": "Student123!",
        "role": UserRole.CUSTOMER.value,
        "university_email": "yacine.haddad@univ-alger.dz",
        "university_email_verified": True,
    },
    {
        "full_name": "Amina Saidi",
        "email": "amina@nookspace.dz",
        "password": "Student123!",
        "role": UserRole.CUSTOMER.value,
        "university_email": "amina.saidi@usthb.dz",
        "university_email_verified": True,
    },
    {
        "full_name": "Karim Boudiaf",
        "email": "karim@nookspace.dz",
        "password": "Student123!",
        "role": UserRole.CUSTOMER.value,
    },
]

DEMO_EMAILS = tuple(user["email"].lower() for user in DEMO_USERS)
DEMO_PASSWORDS = frozenset(user["password"] for user in DEMO_USERS)
DEMO_PASSWORD_FOLDS = frozenset(password.casefold() for password in DEMO_PASSWORDS)
DEMO_SEED_ENVIRONMENTS = frozenset({"development", "dev", "local", "test"})
EMAIL_ADAPTER = TypeAdapter(EmailStr)

ROOMS = [
    {
        "name": "The Focus Pod",
        "description": (
            "A quiet two-person nook with a soft-closing door, task lamp and acoustic panels. "
            "Built for deep reading and exam revision."
        ),
        "capacity": 2,
        "location": "Dely Ibrahim",
        "base_hourly_price": Decimal("900.00"),
        "closed_on_weekends": False,
        "closed_on_holidays": True,
        "equipment": ["Wi-Fi", "Power Outlets", "Whiteboard", "Standing Desk"],
    },
    {
        "name": "Atlas Meeting Room",
        "description": (
            "A bright meeting room for project reviews, group assignments and client calls, "
            "with a wall-mounted display and plenty of writing space."
        ),
        "capacity": 6,
        "location": "Hydra",
        "base_hourly_price": Decimal("1500.00"),
        "closed_on_weekends": True,
        "closed_on_holidays": True,
        "equipment": ["Wi-Fi", "Projector", "Whiteboard", "Video Conferencing", "Power Outlets"],
    },
    {
        "name": "Casbah Studio",
        "description": (
            "A creative studio for design sprints and content recording, with a generous table, "
            "smart display and a soft neutral backdrop."
        ),
        "capacity": 4,
        "location": "Bab Ezzouar",
        "base_hourly_price": Decimal("1100.00"),
        "closed_on_weekends": False,
        "closed_on_holidays": True,
        "equipment": ["Wi-Fi", "Smart TV", "Whiteboard", "Power Outlets"],
    },
    {
        "name": "Sahara Boardroom",
        "description": (
            "Our largest boardroom for workshops, dissertation defences and team planning "
            "sessions, with conferencing and a wide display."
        ),
        "capacity": 10,
        "location": "Oran Centre",
        "base_hourly_price": Decimal("2400.00"),
        "closed_on_weekends": True,
        "closed_on_holidays": True,
        "equipment": [
            "Wi-Fi",
            "Projector",
            "Video Conferencing",
            "Smart TV",
            "Whiteboard",
            "Power Outlets",
        ],
    },
    {
        "name": "Tlemcen Quiet Room",
        "description": (
            "A single-occupancy focus booth for interviews, language practice or a "
            "distraction-free hour of writing. Open on public holidays."
        ),
        "capacity": 1,
        "location": "El Biar",
        "base_hourly_price": Decimal("600.00"),
        "closed_on_weekends": False,
        "closed_on_holidays": False,
        "equipment": ["Wi-Fi", "Power Outlets"],
    },
    {
        "name": "Hoggar Creative Lab",
        "description": (
            "A flexible lab for multimedia projects and small workshops, with a standing desk, "
            "large display and space to move."
        ),
        "capacity": 5,
        "location": "Constantine",
        "base_hourly_price": Decimal("1800.00"),
        "closed_on_weekends": True,
        "closed_on_holidays": True,
        "equipment": ["Wi-Fi", "Smart TV", "Standing Desk", "Whiteboard", "Power Outlets"],
    },
    {
        "name": "Didouche Study Hall",
        "description": (
            "A calm shared study hall with individual task lamps, ideal for group revision "
            "before exams and quiet co-working afternoons."
        ),
        "capacity": 8,
        "location": "Algiers Centre",
        "base_hourly_price": Decimal("1300.00"),
        "closed_on_weekends": False,
        "closed_on_holidays": True,
        "equipment": ["Wi-Fi", "Whiteboard", "Power Outlets"],
    },
]


def _ensure_user(db: Session, data: dict) -> User:
    email = data["email"].lower()
    user = db.scalar(select(User).where(func.lower(User.email) == email))
    if user is not None:
        return user
    user = User(
        full_name=data["full_name"],
        email=email,
        password_hash=hash_password(data["password"]),
        role=data["role"],
        university_email=data.get("university_email"),
        university_email_verified=bool(data.get("university_email_verified", False)),
    )
    db.add(user)
    db.flush()
    return user


def _resolve_equipment(db: Session, names: list[str]) -> list[Equipment]:
    resolved: list[Equipment] = []
    for name in names:
        equipment = db.scalar(select(Equipment).where(func.lower(Equipment.name) == name.lower()))
        if equipment is None:
            equipment = Equipment(name=name)
            db.add(equipment)
            db.flush()
        resolved.append(equipment)
    return resolved


def _seed_holidays(db: Session, reference_day: date) -> int:
    years = {reference_day.year, reference_day.year + 1, reference_day.year + 2}
    added = 0
    for item in load_local_holidays():
        holiday_date = date.fromisoformat(item["date"])
        if holiday_date.year not in years:
            continue
        exists = db.scalar(
            select(Holiday.id).where(Holiday.date == holiday_date, Holiday.country == "DZ")
        )
        if exists is None:
            db.add(Holiday(date=holiday_date, name=item["name"], country="DZ", source="LOCAL"))
            added += 1
    return added


def _next_working_day(start: date, *, avoid_holidays: set[date], weekend_closed: bool) -> date:
    current = start
    while (weekend_closed and current.weekday() in WEEKEND_DAYS) or current in avoid_holidays:
        current += timedelta(days=1)
    return current


def _add_reservation(
    db: Session,
    *,
    user: User,
    room: Room,
    reservation_date: date,
    start_time: time,
    end_time: time,
    status: str,
) -> None:
    quote = calculate_quote(
        room.base_hourly_price,
        start_time,
        end_time,
        university_eligible=user.university_email_verified,
    )
    db.add(
        Reservation(
            user_id=user.id,
            room_id=room.id,
            reservation_date=reservation_date,
            start_time=start_time,
            end_time=end_time,
            base_price=quote.base_price,
            discount_percentage=quote.discount_percentage,
            discount_amount=quote.discount_amount,
            final_price=quote.final_price,
            status=status,
            cancelled_at=datetime_now() if status == ReservationStatus.CANCELLED.value else None,
        )
    )


def datetime_now():
    from datetime import datetime

    return datetime.now(UTC)


def _demo_seed_allowed(settings: Settings) -> bool:
    return settings.environment.strip().lower() in DEMO_SEED_ENVIRONMENTS


def _demo_seed_disabled_message(settings: Settings) -> str:
    if settings.is_production:
        return (
            "Demo data seeding is disabled when ENVIRONMENT=production. "
            "Use the MANAGER_EMAIL / MANAGER_PASSWORD bootstrap instead."
        )
    environment = settings.environment.strip() or "<empty>"
    return (
        f"Demo data seeding is disabled for ENVIRONMENT={environment!r}; "
        "it is only allowed for development, dev, local, or test. "
        "Set ENVIRONMENT=development for local demo data, or ENVIRONMENT=production "
        "with MANAGER_EMAIL / MANAGER_PASSWORD for the production bootstrap."
    )


def _validated_manager_bootstrap(settings: Settings) -> tuple[str, str, str]:
    email = settings.manager_email.strip().lower()
    password = settings.manager_password
    full_name = settings.manager_full_name.strip() or "NookSpace Manager"

    if not email or not password:
        raise SystemExit(
            "Refusing to seed demo accounts when ENVIRONMENT=production. "
            "Set MANAGER_EMAIL and MANAGER_PASSWORD to create the initial manager account."
        )

    try:
        email = str(EMAIL_ADAPTER.validate_python(email))
    except ValidationError as exc:
        raise SystemExit("MANAGER_EMAIL must be a valid email address.") from exc

    if len(email) > 255:
        raise SystemExit("MANAGER_EMAIL must be at most 255 characters.")
    if email in DEMO_EMAILS:
        raise SystemExit("MANAGER_EMAIL must not reuse a demo email address.")
    if len(full_name) > 120:
        raise SystemExit("MANAGER_FULL_NAME must be at most 120 characters.")
    if not password.strip():
        raise SystemExit("MANAGER_PASSWORD must not be blank or whitespace only.")
    if password.casefold() in DEMO_PASSWORD_FOLDS:
        raise SystemExit("MANAGER_PASSWORD must not reuse a demo password.")
    if not 8 <= len(password) <= 128:
        raise SystemExit("MANAGER_PASSWORD must contain between 8 and 128 characters.")

    return email, password, full_name


def _warn_about_active_demo_accounts(db: Session) -> None:
    active_emails = list(
        db.scalars(
            select(User.email)
            .where(func.lower(User.email).in_(DEMO_EMAILS), User.is_active.is_(True))
            .order_by(User.email)
        ).all()
    )
    if not active_emails:
        return
    print(
        "WARNING: active demo accounts with publicly known passwords still exist: "
        + ", ".join(active_emails)
        + ". Disable them and bump token_version (see README security notes).",
        file=sys.stderr,
    )


def _handle_existing_manager(existing: User, email: str) -> User:
    if existing.role != UserRole.MANAGER.value:
        raise SystemExit(
            f"The account {email} already exists with role {existing.role}; "
            "use a different MANAGER_EMAIL or promote it manually."
        )
    if not existing.is_active:
        raise SystemExit(
            f"The manager account {email} already exists but is inactive; "
            "refusing to reactivate it automatically. Use a different MANAGER_EMAIL "
            "or reactivate it deliberately."
        )
    print(f"Manager account {email} already exists; leaving it unchanged.")
    return existing


def seed_production_manager(db: Session, settings: Settings) -> User:
    email, password, full_name = _validated_manager_bootstrap(settings)
    _warn_about_active_demo_accounts(db)

    existing = db.scalar(select(User).where(func.lower(User.email) == email))
    if existing is not None:
        return _handle_existing_manager(existing, email)

    user = User(
        full_name=full_name,
        email=email,
        password_hash=hash_password(password),
        role=UserRole.MANAGER.value,
        is_active=True,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raced = db.scalar(select(User).where(func.lower(User.email) == email))
        if raced is None:
            raise
        return _handle_existing_manager(raced, email)
    db.refresh(user)
    print(f"Created production manager account {email}.")
    return user


def seed_demo_data(db: Session, *, settings: Settings | None = None) -> dict[str, int]:
    active_settings = settings or get_settings()
    if not _demo_seed_allowed(active_settings):
        raise RuntimeError(_demo_seed_disabled_message(active_settings))

    today = date.today()
    summary = {"users_created": 0, "rooms_created": 0, "holidays_created": 0}

    existing_emails = {email.lower() for email in db.scalars(select(User.email)).all()}
    for data in DEMO_USERS:
        if data["email"].lower() not in existing_emails:
            summary["users_created"] += 1
        _ensure_user(db, data)

    for data in ROOMS:
        existing = db.scalar(select(Room).where(func.lower(Room.name) == data["name"].lower()))
        if existing is not None:
            continue
        room = Room(
            name=data["name"],
            description=data["description"],
            capacity=data["capacity"],
            location=data["location"],
            base_hourly_price=data["base_hourly_price"],
            closed_on_weekends=data["closed_on_weekends"],
            closed_on_holidays=data["closed_on_holidays"],
            is_active=True,
        )
        room.equipment = _resolve_equipment(db, data["equipment"])
        db.add(room)
        summary["rooms_created"] += 1

    summary["holidays_created"] = _seed_holidays(db, today)
    db.commit()

    users = {
        user.email: user
        for user in db.scalars(
            select(User).where(User.email.in_([data["email"].lower() for data in DEMO_USERS]))
        ).all()
    }
    rooms = {
        room.name: room
        for room in db.scalars(
            select(Room).where(Room.name.in_([data["name"] for data in ROOMS]))
        ).all()
    }
    holiday_dates = set(
        db.scalars(
            select(Holiday.date).where(
                Holiday.is_active.is_(True),
                Holiday.date >= today,
                Holiday.date <= today + timedelta(days=45),
            )
        ).all()
    )

    if not db.scalar(select(RoomClosure.id).limit(1)):
        focus_pod = rooms.get("The Focus Pod")
        if focus_pod is not None:
            closure_date = _next_working_day(
                today + timedelta(days=10),
                avoid_holidays=holiday_dates,
                weekend_closed=focus_pod.closed_on_weekends,
            )
            db.add(
                RoomClosure(
                    room_id=focus_pod.id,
                    date=closure_date,
                    reason="Acoustic panel maintenance",
                )
            )

    if not db.scalar(select(Reservation.id).limit(1)):
        student = users.get("student@nookspace.dz")
        amina = users.get("amina@nookspace.dz")
        karim = users.get("karim@nookspace.dz")
        focus_pod = rooms.get("The Focus Pod")
        atlas = rooms.get("Atlas Meeting Room")
        casbah = rooms.get("Casbah Studio")

        if student and focus_pod:
            _add_reservation(
                db,
                user=student,
                room=focus_pod,
                reservation_date=today - timedelta(days=6),
                start_time=time(10, 0),
                end_time=time(12, 0),
                status=ReservationStatus.COMPLETED.value,
            )
        if amina and atlas:
            upcoming = _next_working_day(
                today + timedelta(days=2),
                avoid_holidays=holiday_dates,
                weekend_closed=atlas.closed_on_weekends,
            )
            _add_reservation(
                db,
                user=amina,
                room=atlas,
                reservation_date=upcoming,
                start_time=time(13, 0),
                end_time=time(15, 0),
                status=ReservationStatus.CONFIRMED.value,
            )
        if karim and casbah:
            cancelled_day = _next_working_day(
                today + timedelta(days=4),
                avoid_holidays=holiday_dates,
                weekend_closed=casbah.closed_on_weekends,
            )
            _add_reservation(
                db,
                user=karim,
                room=casbah,
                reservation_date=cancelled_day,
                start_time=time(9, 0),
                end_time=time(10, 0),
                status=ReservationStatus.CANCELLED.value,
            )

    db.commit()
    return summary


def _table_counts(db: Session) -> dict[str, int]:
    return {
        "users": db.scalar(select(func.count(User.id))) or 0,
        "rooms": db.scalar(select(func.count(Room.id))) or 0,
        "equipment": db.scalar(select(func.count(Equipment.id))) or 0,
        "holidays": db.scalar(select(func.count(Holiday.id))) or 0,
        "closures": db.scalar(select(func.count(RoomClosure.id))) or 0,
        "reservations": db.scalar(select(func.count(Reservation.id))) or 0,
    }


def main() -> None:
    active_settings = get_settings()
    if not active_settings.is_production and not _demo_seed_allowed(active_settings):
        raise SystemExit(_demo_seed_disabled_message(active_settings))

    with SessionLocal() as db:
        if active_settings.is_production:
            seed_production_manager(db, active_settings)
            print("Production bootstrap complete:", {"totals": _table_counts(db)})
            return

        summary = seed_demo_data(db, settings=active_settings)
        counts = _table_counts(db)

    print(
        "Seed complete:",
        {**summary, "totals": counts},
    )
    print("Demo accounts:")
    for account in DEMO_USERS:
        print(f"  {account['role']:<8} {account['email']} / {account['password']}")


if __name__ == "__main__":
    main()
