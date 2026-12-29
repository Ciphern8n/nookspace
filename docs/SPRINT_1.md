# Sprint 1 Report — Analysis, Design and Foundation

## 1. Sprint overview

**Goal:** turn the project brief into a working, tested foundation: architecture, database
schema, authentication, public room discovery, server-side pricing, the customer booking flow,
CI and the baseline UML set.

**Repository evidence:** the foundation is recorded in commit `9ee2872` — *Build NookSpace space
reservation platform* (2026-12-22, 129 files, 14,750 insertions). All commits in this
repository were authored by `v0` inside the shared workspace; each story is mapped to its human
owner in section 7.

## 2. Objectives and deliverables

| Ticket | Deliverable | Evidence | Status |
| --- | --- | --- | --- |
| NS-01 | Repository foundation | `frontend/`, `backend/`, `.github/workflows/ci.yml`, `.gitignore`, `.editorconfig`, `docker-compose.yml` | Done |
| NS-02 | Backend foundation and PostgreSQL | `backend/app/main.py`, `app/core/config.py`, `app/db/`, SQLAlchemy models, Alembic environment | Done |
| NS-03 | Migrations, seed and constraints | `migrations/versions/e8e7b207555d_initial_schema.py`, `scripts/seed.py` | Done |
| NS-05 – NS-09 | Authentication and accounts | `services/auth_service.py`, `api/routes/auth.py`, `api/routes/users.py`, Argon2id hashing, JWT with `token_version` revocation, profile UI | Done |
| NS-10 | Availability service | `services/availability_service.py`, `services/holiday_service.py`, `integrations/data/jours_feries_dz.json` | Done |
| NS-11 | Pricing calculation | `services/pricing_service.py`, `tests/unit/test_pricing.py` | Done |
| NS-12 | Public catalogue API | `api/routes/rooms.py` (list, detail, equipment, availability) | Done |
| NS-13 | Public discovery UI | `pages/HomePage.tsx`, `RoomsPage.tsx`, `components/rooms/RoomCard.tsx` | Done |
| NS-14 | Frontend auth and booking UI | `LoginPage.tsx`, `RegisterPage.tsx`, `BookingWidget.tsx`, `DashboardPage.tsx`, `ReservationsPage.tsx` | Done |
| NS-15 | Backend and integration tests | `backend/tests/` (unit + integration, including concurrency and ownership tests) | Done |
| NS-16 | CI workflow | `.github/workflows/ci.yml` (PostgreSQL 16 service container, lint, tests, build) | Done |
| NS-17 | UML baseline | [`UML_BASELINE.md`](UML_BASELINE.md); refined in [`uml/`](uml/) during Sprint 2 | Done |

## 3. Architecture baseline

- **Frontend:** React 19 + TypeScript + Vite SPA with Tailwind CSS design tokens, React Router,
  SWR for server state and Zustand for session state.
- **Backend:** FastAPI + SQLAlchemy 2.x + Alembic + psycopg 3, with services owning every
  business rule and Pydantic schemas defining the API contract.
- **Database:** PostgreSQL with check constraints, unique constraints, indexes and a GiST
  exclusion constraint (`no_overlapping_confirmed_reservations`) that prevents overlapping
  `CONFIRMED` bookings at the database level.
- **Concurrency:** explicit `SELECT … FOR UPDATE` locks (user row → room row) around quota and
  overlap checks, with the exclusion constraint as the final race guard.
- **Decisions:** recorded in [`ADR.md`](ADR.md).

## 4. Verification

Checks run in this workspace on 2026-12-23:

| Check | Command | Result |
| --- | --- | --- |
| Frontend tests | `cd frontend && npm test` | 25 passed in 6 files |
| Frontend type-check | `cd frontend && npx tsc --noEmit` | Passed (no diagnostics) |
| Backend unit tests | `cd backend && .venv/bin/python -m pytest tests/unit -q` | 48 passed |
| Mermaid syntax | parsed every diagram in `docs/uml/` | 6/6 valid |

The repository documents 85 backend tests (unit + integration) and 25 frontend tests, all wired
into GitHub Actions. The integration suite needs a local PostgreSQL 16 database; it was not run
in this workspace because no local server was available, and the suite deliberately refuses
hosted databases (`neon.tech`, `render.com`). Run it with the commands in the README or rely on
the CI job.

## 5. Risks and limitations at the end of Sprint 1

- Library manager could only view accounts and reservations; the full manager operations
  workspace was scheduled for Sprint 2.
- University email verification was modelled by tokens but the request/confirm flow was not yet
  exposed.
- No live production deployment existed yet.

## 6. Retrospective

**What went well**

- The initial schema encoded business rules (overlap exclusion, discount cap, unique emails) in
  the database, which simplified later features.
- Separating services from routes kept the booking flow testable, including two real
  thread-level concurrency tests.
- Putting CI in place early made formatting, typing and tests a routine gate.

**What was hard**

- Balancing price previews in the UI with authoritative server-side calculation.
- Handling calendar rules (weekends, holidays, closures) consistently across catalogue,
  availability and booking.

**Carried into Sprint 2**

- Complete university email verification with delivery through Resend.
- Build the manager operations workspace.
- Harden production seeding and role restrictions.
- Finalise documentation and prepare the code audit.

## 7. Team contributions

The git history records commits authored by `v0`, the AI assistant used to build the project in
this workspace. The team defined the requirements, reviewed the generated modules against the
brief, ran the verification commands and owns the delivered behavior. Work is attributed below
by area of ownership:

| Member | Contributions in this sprint | Evidence |
| --- | --- | --- |
| **Merzougui Nour El Isslem** (`n_merzougui@estin.dz`) | Frontend foundation: design tokens and layout, public discovery pages, sign-in and sign-up, booking widget and customer dashboard | `frontend/src/index.css`, `frontend/src/pages/HomePage.tsx`, `RoomsPage.tsx`, `RoomDetailPage.tsx`, `LoginPage.tsx`, `RegisterPage.tsx`, `DashboardPage.tsx`, `ReservationsPage.tsx`, `frontend/src/components/booking/`, `rooms/`, `layout/` |
| **Mokhtar Abderrahim** (`a_mokhtar@estin.dz`) | Backend foundation: FastAPI app and settings, SQLAlchemy models and migrations, Argon2id/JWT authentication, availability, holiday and pricing services, seed data and backend tests | `backend/app/main.py`, `app/core/config.py`, `app/models/`, `app/services/auth_service.py`, `availability_service.py`, `holiday_service.py`, `pricing_service.py`, `app/api/routes/`, `backend/migrations/versions/e8e7b207555d_initial_schema.py`, `backend/scripts/seed.py`, `backend/tests/` |
| **Merzougui Abdellah El Ghazali** (`a_merzougui@estin.dz`) | Requirements and scope, database constraint review (overlap exclusion, discount cap), CI pipeline, architecture decisions, UML baseline and repository setup | `.github/workflows/ci.yml`, `docker-compose.yml`, `render.yaml`, `frontend/vercel.json`, `docs/UML_BASELINE.md`, `docs/ADR.md`, `docs/uml/`, `docs/screenshots/` |
