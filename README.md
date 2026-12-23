<p align="center">
  <img src="docs/assets/logo.svg" alt="NookSpace" width="64" height="64" />
</p>

# NookSpace

[![CI](https://github.com/moriaty-ctrls-projects/v0-nookspace-project-master-prompt-bLSjorCbfKU/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/moriaty-ctrls-projects/v0-nookspace-project-master-prompt-bLSjorCbfKU/actions/workflows/ci.yml)

NookSpace is a modern coworking and study-room reservation platform for students,
freelancers and professionals in Algeria. This repository contains the Sprint 1 foundation,
university email verification and the manager operations workspace: a FastAPI + PostgreSQL
backend and a React + TypeScript + Tailwind frontend.

## Screenshots

![Landing page](docs/screenshots/landing.png)

| Room discovery | Room detail with live quote |
| --- | --- |
| ![Room discovery](docs/screenshots/rooms.png) | ![Room detail and booking widget](docs/screenshots/room-detail.png) |

| Manager operations overview | Reservation management |
| --- | --- |
| ![Manager operations overview](docs/screenshots/manager-dashboard.png) | ![Reservation management](docs/screenshots/manager-reservations.png) |

## What is included

- **Authentication & accounts** — email + password registration and login, Argon2id password
  hashing, JWT bearer tokens, logout that revokes existing tokens, profile updates, and a
  `CUSTOMER` / `MANAGER` role model.
- **University email verification** — random single-use tokens stored only as SHA-256 hashes,
  30-minute expiry, per-account resend cooldown, Resend delivery configured strictly through
  environment variables, account/email ownership checks, duplicate-email protection with a
  partial unique index, and a profile page status/resend/confirm flow. Changing the university
  email resets verification and clears pending links. See
  [`docs/UNIVERSITY_EMAIL_VERIFICATION.md`](docs/UNIVERSITY_EMAIL_VERIFICATION.md).
- **Room catalogue & availability search** — public list/detail endpoints, filters for minimum
  capacity, equipment, location and search term, and an availability endpoint that excludes
  booked rooms, room closures, weekend-closed rooms and rooms closed on public holidays.
- **Server-side pricing** — Decimal money arithmetic, automatic 30% discount for off-peak slots
  (08:00–11:00) and for verified university emails, never stacked. A quote endpoint powers live
  price previews.
- **Reservations** — booking creation with future-slot validation, room/calendar policy checks,
  overlap protection, a maximum of two active reservations per customer, listing, detail,
  cancellation, and rescheduling (customers move their own confirmed future bookings; managers
  can move any eligible booking through the admin endpoint) with server-side revalidation and
  price recalculation.
- **Password resets** — managers trigger a single-use, time-limited reset link from account
  management; the raw token is emailed through Resend and never stored or shown to the manager.
  The public confirmation endpoint sets the new password and revokes every existing session.
- **Security controls** — server-side authorization for every protected read/write, ownership
  checks (customers cannot read, cancel, or reschedule other customers' reservations), RBAC on
  room management and admin endpoints, parameterized ORM queries, CORS allow-list, hardened
  response headers, an optional `HttpOnly` session cookie issued alongside bearer tokens, failed
  login throttling and registration rate limiting with `Retry-After`, and no password/hash
  exposure in response models.
- **Data integrity** — Alembic migration with check constraints, unique constraints, indexes and a
  PostgreSQL GiST exclusion constraint that prevents overlapping `CONFIRMED` reservations at the
  database level. Row-level locks (`SELECT … FOR UPDATE`) serialise quota and room-overlap checks.
- **Manager operations workspace** — manager-only pages for operations overview (upcoming
  reservations, recent activity, occupancy, charts), reservation search/detail/cancel, room
  create/edit/deactivate/safe-delete, Algerian holiday list/create/edit/archive, single-day
  room closures, and account management (role changes, disable/re-enable with session revocation
  and self/last-manager guards). Backend endpoints under `/api/admin/*` enforce `MANAGER` role,
  validate input, protect confirmed reservations from closure conflicts, and reuse the existing
  cancellation and room services. Full contract in [`docs/MANAGER_WORKSPACE.md`](docs/MANAGER_WORKSPACE.md).
- **Customer closure calendar** — room detail pages list the space's upcoming single-day closures
  and, when the room observes public holidays, its upcoming public holidays, backed by the public
  read-only endpoints `GET /api/rooms/{id}/closures` and `GET /api/holidays`.
- **Frontend experience** — public landing page, room discovery with live availability filters,
  room detail page, booking widget with live quote, login/register, customer dashboard, full
  reservations page with accessible cancel dialog, profile page, and the manager workspace.
  Loading skeletons, error states, empty states, toasts, responsive layouts, reduced-motion support
  and keyboard/focus handling are implemented throughout.
- **Quality** — 108 backend unit/integration tests (including two real concurrency race tests,
  the university-verification lifecycle, manager operations, public calendar, account-management,
  rescheduling, password-reset, auth-hardening and holiday-refresh coverage), 40 frontend Vitest
  + Testing Library tests across 10 files, 2 Playwright end-to-end smoke tests (booking +
  reschedule and manager account management), Ruff + Black + Prettier checks, TypeScript
  type-check, ESLint, and a Vite production build, all wired into GitHub Actions (`NS-16`).
- **Documentation** — OpenAPI/Swagger at `/docs`, this README, the manager workspace reference in
  [`docs/MANAGER_WORKSPACE.md`](docs/MANAGER_WORKSPACE.md), the baseline UML set in
  [`docs/UML_BASELINE.md`](docs/UML_BASELINE.md) (`NS-17`) and the final UML set, ADRs, deployment
  guide, sprint reports and audit preparation in `docs/` (see [Documentation](#documentation)).

## Repository structure

```text
.
├── backend/
│   ├── app/
│   │   ├── api/routes/        # auth, users, rooms, holidays, reservations, admin, health
│   │   ├── core/              # settings, security, dependencies, date helpers
│   │   ├── db/                # declarative base, session factory
│   │   ├── exceptions/        # domain errors and JSON error handlers
│   │   ├── integrations/       # Resend client + bundled Algerian holiday dataset
│   │   ├── models/             # SQLAlchemy models
│   │   ├── repositories/       # reserved for query-object extraction in Sprint 2
│   │   ├── schemas/            # Pydantic request/response schemas
│   │   └── services/           # auth, email, verification, pricing, availability, admin
│   ├── migrations/            # Alembic environment and initial migration
│   ├── scripts/               # seed.py (demo + production bootstrap), refresh_holidays.py
│   ├── tests/                 # unit + integration tests
│   ├── alembic.ini
│   ├── Dockerfile             # container alternative for the API (runs migrations on start)
│   ├── .dockerignore
│   ├── pyproject.toml
│   ├── requirements.txt       # pinned dependencies
│   └── .env.example
├── frontend/
│   ├── public/                # favicon + generated hero/about imagery
│   ├── src/
│   │   ├── api/               # Axios client, error normalization, SWR fetcher
│   │   ├── components/        # ui, layout, booking, reservations, manager workspace
│   │   ├── hooks/             # SWR data hooks (customer + manager) + session sync
│   │   ├── lib/               # formatting, validation, navigation helpers
│   │   ├── pages/             # Home, Rooms, RoomDetail, Login, Dashboard, Admin* manager pages, …
│   │   ├── stores/            # Zustand auth store
│   │   ├── test/              # Vitest setup and fixtures
│   │   └── types/             # Typed API contracts
│   ├── index.html
│   ├── vercel.json            # SPA rewrites + security headers
│   └── .env.example
├── docs/
│   ├── MANAGER_WORKSPACE.md          # Manager API + dashboard metric definitions
│   ├── UNIVERSITY_EMAIL_VERIFICATION.md
│   ├── UML_BASELINE.md               # Sprint 1 baseline diagrams
│   ├── uml/                          # Final use-case, class, sequence, state, activity, deployment
│   ├── ADR.md                        # Architecture decision records
│   ├── DEPLOYMENT.md                 # Production setup and verification checklist
│   ├── SPRINT_1.md · SPRINT_2.md     # Sprint reports
│   ├── CODE_AUDIT_PREPARATION.md     # Audit evidence map, questions, demo script
│   ├── assets/logo.svg
│   └── screenshots/                  # UI screenshots used above
├── .github/workflows/ci.yml
├── docker-compose.yml         # local PostgreSQL 16
└── render.yaml                # Render blueprint for the FastAPI service
```

## Documentation

| Document | Contents |
| --- | --- |
| [`docs/uml/`](docs/uml/) | Final UML set: [use case](docs/uml/use-case.md), [class](docs/uml/class-diagram.md), [sequence](docs/uml/sequence-diagram.md), [state machine](docs/uml/state-machine.md), [activity](docs/uml/activity-diagram.md), [deployment](docs/uml/deployment-diagram.md) |
| [`docs/ADR.md`](docs/ADR.md) | Architecture decisions: stack, concurrency, authentication, pricing, holidays, verification, deployment |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Environment variables, Neon/Render/Vercel steps, migrations, post-deploy verification |
| [`docs/MANAGER_WORKSPACE.md`](docs/MANAGER_WORKSPACE.md) | Manager API contract and dashboard metric definitions |
| [`docs/UNIVERSITY_EMAIL_VERIFICATION.md`](docs/UNIVERSITY_EMAIL_VERIFICATION.md) | Verification endpoints, token rules and error codes |
| [`docs/UML_BASELINE.md`](docs/UML_BASELINE.md) | Sprint 1 baseline diagrams kept for traceability |
| [`docs/SPRINT_1.md`](docs/SPRINT_1.md) · [`docs/SPRINT_2.md`](docs/SPRINT_2.md) | Sprint objectives, evidence, verification results, limitations and retrospectives |
| [`docs/CODE_AUDIT_PREPARATION.md`](docs/CODE_AUDIT_PREPARATION.md) | Audit evidence map, security controls, likely questions and demo script |

## Local development

### Prerequisites

- Python 3.13
- Node.js 24+ and npm
- PostgreSQL 16 (the bundled `docker-compose.yml` provides one with `btree_gist` support)

### 1. Backend

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env: set DATABASE_URL and a JWT_SECRET (minimum 32 chars), e.g.
#   python -c "import secrets; print(secrets.token_hex(32))"
alembic upgrade head
python -m scripts.seed
uvicorn app.main:app --reload --port 8000
```

- API: <http://localhost:8000>
- Swagger UI: <http://localhost:8000/docs> · ReDoc: <http://localhost:8000/redoc>
- Health check: <http://localhost:8000/health>

`DATABASE_URL` accepts a plain `postgresql://` URL and converts it to the psycopg driver.
The v0 workspace reads `DATABASE_URL` from the project environment file automatically.

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

Vite serves the app at <http://localhost:5173> and proxies `/api` and `/health` to
`http://127.0.0.1:8000` by default (`VITE_PROXY_TARGET` overrides this). To point the SPA at a
deployed API, set `VITE_API_URL` (for example `https://nookspace-api.onrender.com`) before
building.

### Demo accounts (created by `scripts.seed`)

These accounts are for local development and demo environments only. `scripts.seed` only creates
them when `ENVIRONMENT` is `development`, `dev`, `local`, or `test`; production (`production` /
`prod`) instead bootstraps a single manager from `MANAGER_EMAIL` / `MANAGER_PASSWORD`. Any other
or blank `ENVIRONMENT` value is refused rather than falling back to the demo seed.

| Role     | Email                    | Password      | Notes                                  |
| -------- | ------------------------ | ------------- | -------------------------------------- |
| Manager  | `manager@nookspace.dz`   | `Manager123!` | Sees the manager operations overview   |
| Customer | `student@nookspace.dz`   | `Student123!` | Verified university email, 30% discount |
| Customer | `amina@nookspace.dz`     | `Student123!` | Verified university email              |
| Customer | `karim@nookspace.dz`     | `Student123!` | No university email                    |

The login page includes one-click "Customer demo" and "Manager demo" buttons that fill these
credentials in local development builds only.

## Environment variables

### Backend (`backend/.env`, see `.env.example`)

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | PostgreSQL/Neon connection string |
| `JWT_SECRET` | yes | Signing secret, at least 32 characters |
| `JWT_ALGORITHM` | no | Defaults to `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | no | Defaults to `60` |
| `ENVIRONMENT` | no | `development` (default) / `production`; production enables HSTS; demo seed only allowed in development, dev, local, or test |
| `CORS_ORIGINS` | production | Comma-separated browser origins allowed to call the API |
| `FRONTEND_BASE_URL` | production | Public frontend origin (used for links/emails) |
| `MANAGER_EMAIL`, `MANAGER_PASSWORD`, `MANAGER_FULL_NAME` | production bootstrap | Initial manager account created once by `scripts.seed`; demo emails and passwords (case-insensitively) are rejected, and inactive existing managers are not reactivated |
| `RESEND_API_KEY`, `EMAIL_FROM` | for verification | Resend API key and verified sender identity; both must be set or verification requests fail closed with `503` |
| `UNIVERSITY_VERIFICATION_TOKEN_TTL_MINUTES` | no | Verification token lifetime in minutes, default `30` (5–1440) |
| `UNIVERSITY_VERIFICATION_COOLDOWN_SECONDS` | no | Per-account resend cooldown in seconds, default `60` (1–3600); repeated requests return `429` with `Retry-After` |
| `PASSWORD_RESET_TOKEN_TTL_MINUTES` | no | Manager-issued password reset link lifetime in minutes, default `30` (5–1440) |
| `AUTH_LOGIN_MAX_FAILURES`, `AUTH_LOGIN_WINDOW_SECONDS` | no | Failed-login throttle per email + client address, defaults `5` and `900` (in-memory per API worker) |
| `AUTH_REGISTER_MAX_ATTEMPTS`, `AUTH_REGISTER_WINDOW_SECONDS` | no | Registration attempts per client address, defaults `20` and `3600` |
| `AUTH_COOKIE_ENABLED`, `AUTH_COOKIE_NAME`, `AUTH_COOKIE_SAMESITE`, `AUTH_COOKIE_SECURE` | no | Optional HttpOnly session cookie alongside bearer tokens (disabled by default; `secure` is forced in production or when `SameSite=None`) |
| `HOLIDAY_PROVIDER_URL`, `HOLIDAY_PROVIDER_TIMEOUT_SECONDS`, `HOLIDAY_CACHE_TTL_SECONDS` | no | Nager.Date holiday provider settings |

### Frontend (`frontend/.env`)

| Variable | Purpose |
| --- | --- |
| `VITE_API_URL` | Deployed backend origin; leave empty for local Vite proxy |
| `VITE_PROXY_TARGET` | Target for the local Vite dev proxy |

## API overview

All responses are JSON. Successful responses return the resource; errors use a consistent
envelope:

```json
{ "error": { "code": "ROOM_ALREADY_BOOKED", "message": "…", "fields": [] } }
```

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| GET | `/health` | public | Lightweight API + database health check |
| POST | `/api/auth/register` | public | Create a customer account (201) |
| POST | `/api/auth/login` | public | Obtain a bearer token (throttled with `429` + `Retry-After` after repeated failed attempts; issues the optional HttpOnly cookie when enabled) |
| POST | `/api/auth/logout` | customer | Revoke all tokens for the account and clear the session cookie |
| GET | `/api/auth/me` | customer/manager | Current account (bearer token or enabled session cookie) |
| POST | `/api/auth/reset-password` | public | Complete a manager-triggered reset with `{ "token", "new_password" }`; revokes existing sessions |
| POST | `/api/auth/request-university-verification` | customer/manager | Send/resend a single-use university email link through Resend (202; 429 with `Retry-After`; 503 when delivery is unavailable) |
| POST | `/api/auth/verify-university-email` | customer/manager | Confirm the signed-in account's university email with `{ "token": "…" }` and return the updated user |
| GET / PATCH | `/api/users/me` | customer/manager | Read/update profile (name, email, university email) |
| GET | `/api/rooms` | public | List active rooms; managers may pass `include_inactive=true` |
| GET | `/api/rooms/equipment` | public | Distinct equipment names |
| GET | `/api/rooms/availability` | public | Availability search: `date`, `start_time`, `end_time`, `min_capacity`, `equipment`, `location`, `search` |
| GET | `/api/rooms/{id}` | public | Room detail |
| GET | `/api/rooms/{id}/closures` | public | Upcoming single-day closures for an active room (`date_from`, `date_to`); past closures are never returned |
| GET | `/api/holidays` | public | Active Algerian public holidays; pass `year` for a calendar year or omit it for the next 12 months |
| POST / PATCH / DELETE | `/api/rooms` & `/api/rooms/{id}` | manager | Room management; deletion deactivates rooms with history and sets `X-Room-Delete-Result: deleted \| deactivated` |
| POST | `/api/reservations/quote` | public | Server-side price preview (student discount included when signed in) |
| POST | `/api/reservations` | customer | Create a confirmed reservation (201) |
| GET | `/api/reservations/me` | customer | List own reservations |
| GET | `/api/reservations/{id}` | owner/manager | Reservation detail |
| PATCH | `/api/reservations/{id}/cancel` | owner/manager | Cancel a future confirmed reservation |
| PATCH | `/api/reservations/{id}/reschedule` | owner/manager | Move a future confirmed reservation to a new date/time in the same room; rechecks calendar, overlap and pricing |
| GET | `/api/admin/dashboard` | manager | Counts for rooms, customers and reservation states plus upcoming reservations, recent activity, 14-day booking trend, 7-day load and room utilization; metric definitions in [`docs/MANAGER_WORKSPACE.md`](docs/MANAGER_WORKSPACE.md) |
| GET | `/api/admin/reservations` | manager | Paginated reservation list with filters (`status`, `room_id`, `user_id`, `search`, `date_from`, `date_to`, `page`, `page_size`); `search` matches customer name/email or room name |
| GET | `/api/admin/reservations/{id}` | manager | Reservation detail including a server-computed `can_cancel` flag |
| PATCH | `/api/admin/reservations/{id}/cancel` | manager | Cancel an eligible reservation using the same rules and locking as customer cancellation |
| PATCH | `/api/admin/reservations/{id}/reschedule` | manager | Reschedule an eligible reservation using the same rules as customer rescheduling |
| GET / POST | `/api/admin/holidays` | manager | List (`year`, `include_inactive`) or create Algerian (`DZ`) holidays |
| PATCH | `/api/admin/holidays/{id}` | manager | Rename, archive (`is_active: false`) or restore a holiday; dates are immutable |
| GET / POST | `/api/admin/closures` | manager | List closures (`room_id`, `date_from`, `date_to`) or schedule one (`room_id`, `date`, `reason`) |
| PATCH / DELETE | `/api/admin/closures/{id}` | manager | Edit a closure's date/reason or remove it |
| GET | `/api/admin/users` | manager | Paginated account list with reservation counts and search |
| PATCH | `/api/admin/users/{id}` | manager | Change an account's `role` and/or `is_active`; role changes and deactivation revoke sessions, and self-changes or removing the last active manager are rejected (`409`) |
| POST | `/api/admin/users/{id}/password-reset` | manager | Email a single-use password reset link (`202`; `409` for disabled accounts; `503` when email delivery is unavailable) |

### Business rules enforced on the server

- **Currency and money** — prices are stored as `NUMERIC(10,2)` in Algerian dinar and computed
  with `Decimal`. Money is rounded half-up to two decimal places.
- **Discounts** — 30% for bookings entirely inside 08:00–11:00 and 30% for verified university
  emails. When both apply the discount is still 30%; the `discount_reasons` list reports both.
  Eligibility comes only from the backend `university_email_verified` flag; the browser cannot
  set it.
- **University email verification** — links contain a 256-bit random token whose SHA-256 hash is
  the only value stored. Tokens expire (default 30 minutes), are single-use, and are bound to both
  the account and its currently saved university email. Resending supersedes older links, a
  60-second per-account cooldown returns `429` with `Retry-After`, and missing/invalid Resend
  configuration returns `503` rather than a false success. Changing or removing the university
  email resets verification and clears pending tokens. A partial unique index plus service checks
  prevent two accounts from verifying the same address. See
  [`docs/UNIVERSITY_EMAIL_VERIFICATION.md`](docs/UNIVERSITY_EMAIL_VERIFICATION.md) for the full
  endpoint and error-code reference.
- **Reservation window** — `end_time > start_time`, whole-minute times, single day, and the start
  must be in the future in the `Africa/Algiers` timezone.
- **Calendar rules** — a room can be configured as closed on weekends (Friday and Saturday in
  Algeria) and/or on public holidays. Per-room closure dates take precedence and include an
  optional reason. Customers can read upcoming closures per room and the active holiday calendar
  through public endpoints; past closures are never exposed.
- **Account management** — only managers can change roles or disable accounts, and only through
  `PATCH /api/admin/users/{id}`. Role changes and deactivation bump `token_version` so existing
  sessions stop working immediately. Managers cannot modify their own account, and the last
  active manager cannot be demoted or disabled. Managers never see or set passwords.
- **Quota** — a customer can hold at most two `CONFIRMED` reservations. Past confirmed
  reservations are transitioned to `COMPLETED` automatically before quota checks and list reads.
- **Cancellation** — allowed until the session start time; repeat cancellation is rejected with
  `409 ALREADY_CANCELLED`. Reservations in progress or completed cannot be cancelled.
- **Rescheduling** — only future `CONFIRMED` reservations can move, and the new slot must also be
  in the future, inside a room that is open on that date, and non-overlapping with every other
  confirmed booking (a booking's own previous slot is excluded from the check). The room stays
  the same; the price is recomputed from the current hourly price and the owner's verified
  university status. Cancelled/completed/started bookings return `409`, invalid windows `422`,
  and other customers' reservations stay hidden behind `404`.
- **Password resets** — only managers can request one, and only for an active account. The
  generated token is 256-bit random, stored only as a SHA-256 hash, expires after the configured
  lifetime, is single-use, and supersedes earlier unused links. The raw token appears only in the
  emailed link; managers never see or set passwords. Completing the reset bumps `token_version`
  so every existing session is revoked.
- **Authentication throttling** — repeated failed logins for the same email + client address
  return `429 LOGIN_RATE_LIMITED` with `Retry-After`; a successful login clears the counter.
  Registration is limited per client address (`429 REGISTER_RATE_LIMITED`). Counters are held in
  memory per API worker (documented in `docs/DEPLOYMENT.md`).
- **Privacy** — a customer requesting another customer's reservation receives `404`, not `403`,
  to avoid confirming that the resource exists.
- **Manager operations** — all `/api/admin/*` endpoints and room writes require `MANAGER`
  (`401` anonymous, `403` customer). Holidays are restricted to Algeria (`DZ`) and unique per date
  (`409 HOLIDAY_EXISTS`). Closures are single-day, cannot be scheduled in the past (`422
  CLOSURE_IN_PAST`), cannot duplicate an existing closure (`409 CLOSURE_EXISTS`), and cannot target
  a date with confirmed reservations (`409 ROOM_HAS_RESERVATIONS`); closure creation locks the room
  row so it serialises with booking creation and never bypasses the reservation constraints.
  Manager cancellation reuses the customer cancellation service (status, start-time cutoff and row
  locking), releasing the customer's quota. Dashboard utilization uses a documented 12-hour
  operating day (08:00–20:00) over the next 14 days, excluding closures, weekend-closed days and
  active holidays. See [`docs/MANAGER_WORKSPACE.md`](docs/MANAGER_WORKSPACE.md).

### Public holidays

The `holidays` table drives holiday closures. `scripts/seed.py` loads the bundled
`backend/app/integrations/data/jours_feries_dz.json` file (Algerian public holidays for
2025–2027 from the Nager.Date API) for the current and next two years. `HolidayProvider` in
`app/services/holiday_service.py` can fetch a year from Nager.Date with a 2.5-second timeout,
in-memory caching and the bundled dataset as fallback. Managers can list, create, rename, archive
and restore holidays from `/admin/holidays` through the manager-only `/api/admin/holidays`
endpoints (dates are immutable, `DZ` only, unique per date); archived holidays stay on record but
no longer close rooms. Scheduled refresh is provided by
`python -m scripts.refresh_holidays --years 2`, wired to the daily
[`.github/workflows/holiday-refresh.yml`](.github/workflows/holiday-refresh.yml) workflow (it runs
when the `PRODUCTION_DATABASE_URL` repository secret is set; otherwise it logs a notice and
skips). The refresh upserts provider rows by date, never changes manager-managed rows, and never
reactivates archived holidays. The public Nager.Date feed for Algeria lists the fixed national
holidays; religious holidays can be added to the `holidays` table as manager-managed entries.

## Testing and quality checks

### Backend

```bash
cd backend
.venv/bin/ruff check .
.venv/bin/black --check .
.venv/bin/pytest -q
```

- **108 tests pass** locally against PostgreSQL 16. Tests cover pricing and discounts, weekend and
  holiday rules, auth register/login/logout/token revocation, Argon2id storage, profile updates,
  room CRUD and RBAC, filters, inactive-room visibility, availability, booking creation,
  overlap and adjacency, quota, ownership privacy, cancellation, completion transition, closures,
  holidays, admin stats/lists, two thread-level concurrency races (same room double-book race
  and two-room quota race), university email verification (valid confirmation, token hashing,
  invalid/expired/reused tokens, email-change invalidation, duplicate ownership, wrong-account
  attempts, rate limiting/resend supersession, delivery failure without false success, and
  before/after backend discount eligibility), manager operations (holiday CRUD validation and
  booking-calendar effect, closure CRUD with reservation-conflict protection, reservation
  search/detail/cancel rules and quota release, room delete outcome header, dashboard
  occupancy/utilization/activity, account role/activation changes with session revocation,
  self-change and last-manager guards, public holiday/room-closure calendar endpoints),
  reservation rescheduling (price recalculation, own-slot exclusion, overlap, authorization,
  status and past-slot guards, manager path), manager-triggered password resets (hashing,
  supersession, expiry, single use, disabled accounts, delivery failure, session revocation),
  auth hardening (login/register throttling, counter reset on success, optional cookie session
  and secure-cookie rules), holiday-provider refresh (create/update/skip manager and archived
  rows, idempotency, multi-year runs), plus unit tests for operating-hour math, rates, cancel
  eligibility and schema validation. Tests inject fake senders and leave Resend credentials
  blank, so the suite never sends real email.
- Integration tests need a PostgreSQL database with the `btree_gist` extension available. By
  default they target `postgresql+psycopg://postgres@127.0.0.1:5432/nookspace_test`.
  Override with `TEST_DATABASE_URL`. The test session **drops and recreates the `public` schema**
  of that database, and `tests/conftest.py` refuses to run against `neon.tech` or `render.com`
  hostnames.
- With the Docker Compose database:
  ```bash
  docker compose up -d postgres
  docker compose exec postgres createdb -U nookspace nookspace_test
  cd backend
  TEST_DATABASE_URL='postgresql+psycopg://nookspace:nookspace@localhost:5432/nookspace_test' \
    .venv/bin/pytest -q
  ```

### Frontend

```bash
cd frontend
npm test
npx tsc --noEmit
npm run lint
npm run build
```

- **40 Vitest + Testing Library tests pass** across 10 files. They cover manager-only route guards
  (anonymous redirect, customer 403, manager navigation), the operations dashboard (stats, charts,
  upcoming reservations, activity, empty/loading/error states and retry), reservation search and
  filters, detail inspection and eligible/ineligible cancellation, room listing, filtering,
  deactivate, safe-delete outcome and validated creation, holiday create/edit/archive/filter flows,
  closure timeframe filtering, conflict visibility, create/edit/delete confirmation flows,
  account role changes, password reset email trigger, disable confirmation/re-enable,
  self-account locking and search, the reschedule dialog (customer/manager modes, validation and
  server errors), the password reset page (missing token, validation, success and expired link),
  and the customer closure/holiday calendar on room detail pages. Page tests mock the data hooks
  and request functions; the real hooks are exercised by the Playwright suite below.
- **Playwright end-to-end tests**: `cd frontend && npm run test:e2e` runs 2 smoke tests against a
  seeded development API + Vite server (`booking.spec.ts`: customer signs in, books The Focus Pod,
  reschedules it on the dashboard; manager opens account management and sees password reset
  actions). The suite expects a fresh demo seed; CI provisions it in the `e2e` job.
- Type-check and production build pass. ESLint reports zero errors (two advisory Fast Refresh
  warnings for `Button.tsx` and `Toast.tsx`, which intentionally export helper hooks/styles).

### CI

`.github/workflows/ci.yml` runs three jobs on pushes and pull requests:

1. **Backend** — PostgreSQL 16 service container, pip install, `ruff check`, `black --check`,
   `pytest --cov=app`.
2. **Frontend** — Node 24, `npm ci`, `npm test`, `npx prettier --check .`, `npm run lint`,
   `npm run build` (`tsc --noEmit && vite build`).
3. **E2E** — PostgreSQL 16 service container, `alembic upgrade head`, demo seed, local API +
   Vite dev server, Chromium via Playwright, `npm run test:e2e`, report upload on failure.

`.github/workflows/holiday-refresh.yml` is a separate scheduled workflow (daily 03:20 UTC and
manual dispatch) that runs `python -m scripts.refresh_holidays --years 2` against the
`PRODUCTION_DATABASE_URL` repository secret; it skips with a notice when the secret is not set.

## Deployment

The full step-by-step guide, environment-variable table, rollback notes and the post-deploy
verification checklist live in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md). The summary below
covers the three managed pieces. The live deployment has not been verified end to end yet.

### Database — Neon

1. Provision a Neon PostgreSQL database (the v0 Neon integration already provides `DATABASE_URL`
   in this workspace).
2. Apply migrations:
   ```bash
   cd backend
   alembic upgrade head
   ```
   The initial migration requires `btree_gist`; Neon permits this trusted extension and the
   migration creates it automatically.
3. Bootstrap the first manager with a unique password. With `ENVIRONMENT=production`,
   `python -m scripts.seed` will never create the demo accounts; it requires
   `MANAGER_EMAIL` and `MANAGER_PASSWORD` (and optional `MANAGER_FULL_NAME`) and creates that
   manager idempotently:
   ```bash
   cd backend
   MANAGER_EMAIL=you@your-domain.dz \
   MANAGER_PASSWORD='<unique-password-at-least-8-chars>' \
   python -m scripts.seed
   ```
   Existing active manager accounts are left unchanged, so rotating `MANAGER_PASSWORD` later does
   not reset a password that was changed in the app. The bootstrap refuses demo email addresses,
   inactive existing manager accounts, and demo passwords (case-insensitively). If active demo
   accounts from an older seed are found, it prints a warning on stderr (see Security notes for
   cleanup). Demo seeding remains available only when `ENVIRONMENT` is `development`, `dev`,
   `local`, or `test`; any other or blank value is refused.

### Backend — Render

Use [`render.yaml`](render.yaml) as a Blueprint (or create a Web Service manually with
`rootDir=backend`):

- Build command: `pip install -r requirements.txt && alembic upgrade head`
- Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- Health check path: `/health`
- Environment: `DATABASE_URL` (Neon), `JWT_SECRET` (Render can generate one), `ENVIRONMENT=production`,
  `CORS_ORIGINS` (your Vercel URL), `FRONTEND_BASE_URL` (your Vercel URL), and the one-time
  bootstrap values `MANAGER_EMAIL` / `MANAGER_PASSWORD` for the manager account.
- After the first deploy, run `python -m scripts.seed` once from the Render Shell to create the
  manager account. Running it again is safe and leaves the existing account untouched.

Render free instances spin down when idle; the first request may take several seconds. The
frontend shows a "waking up" message on network/timeout errors, and public GETs retry once.

### Frontend — Vercel

- Root directory: `frontend`
- Build command: `npm run build`
- Output directory: `dist`
- Environment variable: `VITE_API_URL=https://<your-render-service>.onrender.com`

`frontend/vercel.json` configures SPA history fallback and security headers (HSTS,
`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, and an
enforcing `Content-Security-Policy`: `default-src 'self'`, `script-src 'self'`, Google Fonts
styles/fonts, `connect-src 'self' https:`, `object-src 'none'`, `frame-ancestors 'none'`,
`base-uri 'self'`, `form-action 'self'`). The Vite production build emits only external module
scripts and stylesheets, so it runs under the enforcing policy without inline-script allowances.

## Sprint status and next steps

**Sprint 1 deliverables are complete**: NS-01, NS-02, NS-03 (migrated and seeded), NS-05 through
NS-12, NS-13, NS-14, NS-15, NS-16 and NS-17.

**University email verification is complete**: hashed single-use tokens with expiry and cooldown,
Resend delivery from environment configuration, request/confirm endpoints, duplicate and
ownership protection, profile status/resend/confirm UI, migration
`9c2d6f4a1b8e_verified_university_email_uniqueness`, tests, and
[`docs/UNIVERSITY_EMAIL_VERIFICATION.md`](docs/UNIVERSITY_EMAIL_VERIFICATION.md). Delivery requires
`RESEND_API_KEY`, `EMAIL_FROM`, and a public `FRONTEND_BASE_URL` on the API service.

**Manager operations workspace is complete**: manager-only routes for the operations overview,
reservations, rooms, holidays, closures, and accounts; backend endpoints for holiday CRUD, closure
CRUD, reservation search/detail/cancel, extended dashboard insights, account role/activation
changes, and room-delete outcome feedback; backend unit/integration tests, frontend Vitest tests,
OpenAPI descriptions, and [`docs/MANAGER_WORKSPACE.md`](docs/MANAGER_WORKSPACE.md). The
manager workspace was extended after close-out with reservation rescheduling and
manager-triggered password reset links (`password_reset_tokens` migration
`b7d1c4e9a2f0`). **Remaining limitations** (also listed in the workspace doc): holidays can be
archived but not deleted and their dates are immutable, closures are single-day only, and there
is no audit log — recent activity is derived from timestamps.

**Customer closure calendar is complete**: the room detail page shows upcoming single-day closures
and, for rooms that observe public holidays, the next active public holidays from
`GET /api/rooms/{id}/closures` and `GET /api/holidays`, with tests on both the API and the
component.

**Release preparation is complete** (Sprint 2 close-out): the final UML set in
[`docs/uml/`](docs/uml/) (use case, class, sequence, state machine, activity, deployment), ADRs
in [`docs/ADR.md`](docs/ADR.md), the production guide in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md),
sprint reports in [`docs/SPRINT_1.md`](docs/SPRINT_1.md) and [`docs/SPRINT_2.md`](docs/SPRINT_2.md),
the audit brief in [`docs/CODE_AUDIT_PREPARATION.md`](docs/CODE_AUDIT_PREPARATION.md), UI
screenshots in [`docs/screenshots/`](docs/screenshots/) and a `backend/Dockerfile` for container
hosts. **Remaining release items are external to the repository:** verifying the live
Vercel/Render deployment against the post-deploy checklist, exporting the team kanban board, and
recording individual contributions in the sprint reports.

**Post-close hardening backlog is implemented:**

- **Reservation rescheduling** — `PATCH /api/reservations/{id}/reschedule` (owner or manager) and
  `PATCH /api/admin/reservations/{id}/reschedule`, a reschedule dialog on customer cards and the
  manager detail modal, and `can_reschedule` on admin reservation payloads.
- **Manager-triggered password resets** — `POST /api/admin/users/{id}/password-reset` emails a
  single-use link; `/reset-password` lets the account holder set a new password through
  `POST /api/auth/reset-password`, revoking existing sessions.
- **Hardening** — failed-login and registration rate limiting with `Retry-After`, an optional
  `AUTH_COOKIE_ENABLED` HttpOnly session cookie alongside bearer tokens, an enforcing production
  CSP in `frontend/vercel.json`, scheduled holiday refresh (`scripts/refresh_holidays.py` +
  `holiday-refresh.yml`), and Playwright end-to-end smoke tests in CI.

**Still external to the repository:** verifying the live Vercel/Render deployment against the
post-deploy checklist, exporting the team kanban board, and recording individual contributions in
the sprint reports.

### Security notes

- Passwords are hashed with Argon2id via `argon2-cffi`; login uses a dummy hash to equalise
  timing for unknown email addresses.
- JWTs carry the account role and a `token_version`. Logout increments `token_version`, which
  immediately invalidates previously issued tokens.
- University verification tokens are random, single-use, expire by default after 30 minutes, and
  are stored only as SHA-256 hashes. Confirmation requires the owning account's bearer token and
  matches both the account ID and current university email; resends, email changes, and successful
  confirmation invalidate older tokens. Requests are rate-limited per account. Resend credentials
  and the sender address come only from environment variables, and delivery failure returns `503`
  without creating a reusable token or claiming success.
- The frontend stores the bearer token and user summary in `localStorage` and sends it via the
  `Authorization` header; every React route that renders private data is wrapped in `RequireAuth`
  and every backend endpoint re-checks ownership/RBAC independently of the UI. Setting
  `AUTH_COOKIE_ENABLED=true` also issues the JWT as an `HttpOnly` cookie and lets the API accept
  it when no bearer header is present (set `AUTH_COOKIE_SAMESITE=none` for a cross-site frontend
  on another origin; `secure` is then forced). The frontend sends credentials with requests so
  cookie-only clients work, while bearer tokens remain supported. The cookie is opt-in and has
  no CSRF token yet, so prefer bearer mode until CSRF protection is added.
- Password reset tokens are random, single-use, expire after the configured lifetime and are
  stored only as SHA-256 hashes. Managers trigger them but never receive the token, and a
  successful reset revokes all existing sessions via `token_version`.
- Failed logins are throttled per email + client address and registrations per client address
  (`429` + `Retry-After`). Counters live in API process memory, so running multiple workers
  multiplies the effective limit; use a shared store (e.g. Redis) for strict multi-worker limits.
- Manager accounts are never creatable through public registration. In production the first
  manager is bootstrapped from `MANAGER_EMAIL` / `MANAGER_PASSWORD`, and the demo accounts with
  known passwords are never seeded; the login page demo buttons are stripped from production
  builds. The bootstrap also rejects demo email addresses, refuses to reactivate an inactive
  manager, and warns on stderr if active demo accounts remain in the database.
- If a production database was seeded before this guard existed, disable the demo accounts and
  invalidate their sessions, then bootstrap a fresh manager with unique credentials:
  ```sql
  UPDATE users
  SET is_active = false, token_version = token_version + 1
  WHERE email IN (
    'manager@nookspace.dz', 'student@nookspace.dz',
    'amina@nookspace.dz', 'karim@nookspace.dz'
  );
  ```
