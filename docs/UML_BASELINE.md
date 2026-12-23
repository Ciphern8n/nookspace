# NookSpace — Baseline UML Diagrams

These diagrams are the baseline for the NookSpace design report (NS-17). They mirror the
Sprint 1 implementation in `backend/` and `frontend/` and should be refined alongside the
written report in Sprint 6.

## 1. Use-case diagram

```mermaid
flowchart LR
    Guest([Visitor])
    Customer([Customer])
    Manager([Manager])

    subgraph NookSpace["NookSpace platform"]
        UC1[Browse spaces]
        UC2[Search availability]
        UC3[View room details and price]
        UC4[Register / sign in]
        UC5[Book a reservation]
        UC6[Cancel own reservation]
        UC7[View personal dashboard]
        UC8[Manage profile and university email]
        UC9[Manage rooms]
        UC10[View all reservations]
        UC11[View accounts and operations overview]
        UC12[Manage holidays and room closures]
        UC13[Manage users and reservations]
    end

    Guest --> UC1
    Guest --> UC2
    Guest --> UC3
    Guest --> UC4

    Customer --> UC5
    Customer --> UC6
    Customer --> UC7
    Customer --> UC8
    UC5 --> UC2

    Manager --> UC9
    Manager --> UC10
    Manager --> UC11
    Manager --> UC12
    Manager --> UC13
    Manager --> UC6

    UC5 -.include.-> UC4
```

Sprint 1 implements all customer and guest use cases and the manager read-only overview.
The manager operations workspace now implements manager flows for rooms, holidays, closures and
reservation cancellation (see [`MANAGER_WORKSPACE.md`](MANAGER_WORKSPACE.md)); account/user
management remains read-only and is planned for Sprint 2.

## 2. Class diagram (domain model)

```mermaid
classDiagram
    direction LR

    class User {
        +int id
        +string full_name
        +string email
        +string password_hash
        +string role
        +string university_email
        +bool university_email_verified
        +bool is_active
        +int token_version
        +datetime created_at
    }

    class Room {
        +int id
        +string name
        +string description
        +int capacity
        +string location
        +Decimal base_hourly_price
        +bool is_active
        +bool closed_on_weekends
        +bool closed_on_holidays
    }

    class Equipment {
        +int id
        +string name
    }

    class Reservation {
        +int id
        +date reservation_date
        +time start_time
        +time end_time
        +Decimal base_price
        +Decimal discount_percentage
        +Decimal discount_amount
        +Decimal final_price
        +string status
        +datetime cancelled_at
    }

    class Holiday {
        +int id
        +date date
        +string name
        +string country
        +bool is_active
        +string source
    }

    class RoomClosure {
        +int id
        +date date
        +string reason
    }

    class UniversityEmailToken {
        +int id
        +string email
        +string token_hash
        +datetime expires_at
        +datetime used_at
    }

    class PricingService {
        +calculate_quote(hourly_price, start, end, university_eligible) PriceQuote
        +validate_time_window(start, end)
    }

    class ReservationService {
        +quote_for_room(payload, university_eligible) PriceQuote
        +create_reservation(user, payload) Reservation
        +list_user_reservations(user) list
        +cancel_reservation(user, id) Reservation
        +complete_past_reservations()
    }

    class AvailabilityService {
        +search_available_rooms(filters, user) list
    }

    class HolidayService {
        +HolidayProvider.fetch_year(year)
        +assert_room_open(room, date)
    }

    User "1" -- "*" Reservation : owns
    Room "1" -- "*" Reservation : booked in
    User "1" -- "*" UniversityEmailToken : verifies
    Room "*" -- "*" Equipment : has
    Room "1" -- "*" RoomClosure : closed on
    Reservation --> User
    Reservation --> Room
    ReservationService ..> Reservation
    ReservationService ..> PricingService
    AvailabilityService ..> PricingService
    AvailabilityService ..> HolidayService
    ReservationService ..> HolidayService
```

Reservation state transitions:

```mermaid
stateDiagram-v2
    [*] --> CONFIRMED : booking succeeds
    CONFIRMED --> CANCELLED : PATCH /reservations/{id}/cancel before start
    CONFIRMED --> COMPLETED : end time passes
    CANCELLED --> [*]
    COMPLETED --> [*]
```

Database constraints:

- `reservations.end_time > start_time` and `discount_percentage` between 0 and 30.
- `rooms.capacity > 0` and `rooms.base_hourly_price >= 0`.
- Unique room names, equipment names, emails, `(date, country)` holidays, and `(room_id, date)` closures.
- PostgreSQL exclusion constraint `no_overlapping_confirmed_reservations` on
  `(room_id =, tsrange(reservation_date + start_time, reservation_date + end_time, '[)') &&)`
  restricted to `status = 'CONFIRMED'`.

## 3. Sequence diagram — customer creates a reservation

```mermaid
sequenceDiagram
    actor C as Customer
    participant UI as React SPA (Vercel)
    participant API as FastAPI (Render)
    participant Auth as Auth dependency
    participant RS as ReservationService
    participant DB as PostgreSQL (Neon)

    C->>UI: Choose room, date and time, click "Confirm reservation"
    UI->>UI: Client validation (future slot, end > start)
    UI->>API: POST /api/reservations with Bearer JWT
    API->>Auth: Decode JWT, load user, check active user and token_version
    Auth-->>API: Authenticated customer
    API->>RS: create_reservation(user, payload)
    RS->>DB: UPDATE expired CONFIRMED -> COMPLETED
    RS->>DB: SELECT ... FOR UPDATE user row
    RS->>DB: COUNT active reservations for user
    alt Two active reservations already held
        RS-->>API: ConflictError ACTIVE_RESERVATION_LIMIT (409)
    else Quota available
        RS->>DB: SELECT ... FOR UPDATE room row
        RS->>DB: Check closure, holiday and weekend policy
        RS->>DB: Check overlapping CONFIRMED reservation
        alt Closed or overlapping
            RS-->>API: ConflictError ROOM_CLOSED / ROOM_ALREADY_BOOKED (409)
        else Slot free
            RS->>RS: calculate_quote (Decimal, 30% never stacked)
            RS->>DB: INSERT reservation, COMMIT
            DB-->>RS: Reservation row
            RS-->>API: Reservation
            API-->>UI: 201 ReservationRead
            UI->>UI: Invalidate SWR caches, toast confirmation
            UI-->>C: Navigate to dashboard with new upcoming session
        end
    end
```

The database exclusion constraint is the final race guard if two transactions for the same
room reach the insert simultaneously; the room-row lock serialises the normal path.

## 4. Deployment diagram

```mermaid
flowchart TB
    User([User browser])

    subgraph Vercel["Vercel — frontend"]
        FE["React 19 + Vite SPA<br/>Tailwind CSS design tokens<br/>React Router, SWR, Zustand"]
        CFG["vercel.json<br/>SPA rewrites + security headers"]
    end

    subgraph Render["Render — backend"]
        BE["FastAPI + Uvicorn<br/>/api/* and /health<br/>SQLAlchemy 2.x"]
        MIG["Build step:<br/>pip install + alembic upgrade head"]
    end

    subgraph Neon["Neon — database"]
        PG[("PostgreSQL<br/>public schema + btree_gist")]
    end

    subgraph CI["GitHub Actions"]
        GH["Backend: ruff, black, pytest<br/>Frontend: eslint, tsc, vite build<br/>PostgreSQL 16 service container"]
    end

    Provider["Nager.Date public holidays API<br/>(HolidayProvider with timeout and bundled fallback)"]

    User -->|HTTPS| CFG
    CFG --> FE
    FE -->|HTTPS JSON + Bearer JWT| BE
    BE -->|psycopg 3, TLS, pooled| PG
    BE -.->|optional HTTPS, 2.5 s timeout| Provider
    GH -.->|deploy checks| FE
    GH -.->|deploy checks| BE
    MIG --> PG
```

## 5. Traceability to Sprint 1 tickets

| Ticket | Implementation evidence |
| --- | --- |
| NS-01 Repository foundation | `frontend/`, `backend/`, `.github/workflows/ci.yml`, `.gitignore`, `.editorconfig` |
| NS-02 Backend foundation & PostgreSQL | `backend/app/core/config.py`, `app/db/`, SQLAlchemy models, Alembic migration |
| NS-03 Migrations, seed & constraints | `migrations/versions/e8e7b207555d_initial_schema.py`, `scripts/seed.py` |
| NS-05–NS-09 Auth & accounts | `services/auth_service.py`, `api/routes/auth.py`, `users.py`, password hashing, JWT revocation, profile UI |
| NS-10 Availability service | `services/availability_service.py`, `holiday_service.py`, `jours_feries_dz.json` |
| NS-11 Pricing calculation | `services/pricing_service.py`, `tests/unit/test_pricing.py` |
| NS-12 Public catalogue API | `api/routes/rooms.py`, list/detail/equipment/availability endpoints |
| NS-13 Public discovery UI | `pages/HomePage.tsx`, `RoomsPage.tsx`, `RoomCard.tsx`, catalogue error/empty/loading states |
| NS-14 Frontend auth & booking UI | `LoginPage.tsx`, `RegisterPage.tsx`, `BookingWidget.tsx`, `DashboardPage.tsx`, `ReservationsPage.tsx` |
| NS-15 Backend & integration tests | `backend/tests/` — 31 passing tests including concurrency and ownership |
| NS-16 CI workflow | `.github/workflows/ci.yml` |
| NS-17 UML baseline | this document |
