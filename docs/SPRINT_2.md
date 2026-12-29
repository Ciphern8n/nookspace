# Sprint 2 Report — Verification, Manager Workspace and Release Preparation

## 1. Sprint overview

**Goal:** turn the Sprint 1 foundation into a complete, releasable product: university email
verification, the manager operations workspace, production hardening, role-access regression
tests and the final documentation set for the code audit.

**Repository evidence (all commits 2026-12-23 unless noted):**

| Commit | Change |
| --- | --- |
| `1adce54` (2026-12-22) | Harden production seeding with env-driven manager bootstrap |
| `33bf19b` (2026-12-22) | Close seed guard edge cases |
| `11ed4d9` (2026-12-23) | Add university email verification with Resend links |
| `79431d8` (2026-12-23) | Build manager operations workspace with calendar and reservation management |
| `b6211c0` (branch) | Restrict reservation creation to customer accounts |
| `6555426` (branch) | Restrict my-reservations endpoint to customers |
| `892d357` (branch) | Add role access matrix integration tests |

As in Sprint 1, commits are authored by `v0`; human ownership is recorded in section 7.

## 2. Delivered scope

### 2.1 University email verification (`11ed4d9`)

- `POST /api/auth/request-university-verification` and `POST /api/auth/verify-university-email`.
- 256-bit random tokens stored only as SHA-256 hashes; 30-minute default expiry, single use,
  bound to the signed-in account and its currently saved university email.
- 60-second per-account resend cooldown (`429` with `Retry-After`); resend supersedes older
  tokens; missing or invalid Resend configuration returns `503` without creating a reusable
  token.
- Partial unique index `uq_users_verified_university_email_lower` prevents two accounts from
  verifying the same address; changing or removing the university email resets verification.
- Profile UI (`UniversityEmailVerification.tsx`) with status, resend and confirm flow.
- Reference: [`UNIVERSITY_EMAIL_VERIFICATION.md`](UNIVERSITY_EMAIL_VERIFICATION.md).

### 2.2 Manager operations workspace (`79431d8`)

- Manager-only frontend workspace under `/admin`, guarded by `RequireAuth roles={["MANAGER"]}`
  and rendered inside `ManagerLayout`:
  - **Overview** (`/admin`) — occupancy rate, upcoming reservations, cancellation rate, room
    counts, 14-day booking trend, 7-day load, room utilization, upcoming reservations, recent
    activity and recent accounts (`AdminDashboardPage.tsx`).
  - **Reservations** (`/admin/reservations`) — search and filter by status, room, date range and
    text; inspect detail with server-computed `can_cancel`; cancel eligible reservations through
    the shared cancellation service (`AdminReservationsPage.tsx`).
  - **Rooms** (`/admin/rooms`) — create, edit, deactivate and safe-delete with
    `X-Room-Delete-Result` (`deleted` / `deactivated`) feedback (`AdminRoomsPage.tsx`).
  - **Holidays** (`/admin/holidays`) — list, create, rename, archive and restore Algerian (`DZ`)
    holidays with immutable dates (`AdminHolidaysPage.tsx`).
  - **Closures** (`/admin/closures`) — list by date range, schedule single-day closures (past
    dates, duplicates and dates with confirmed reservations are rejected), edit and delete
    (`AdminClosuresPage.tsx`).
- Backend endpoints under `/api/admin/*` enforce `MANAGER` role, validate inputs, lock the room
  row when scheduling closures so closure creation serialises with bookings, and reuse the
  customer cancellation rules.
- Dashboard metric definitions: [`MANAGER_WORKSPACE.md`](MANAGER_WORKSPACE.md).

### 2.3 Hardening and access control

- **Production seeding guard (`1adce54`, `33bf19b`):** with `ENVIRONMENT=production`,
  `python -m scripts.seed` never creates demo accounts; it bootstraps one manager from
  `MANAGER_EMAIL` / `MANAGER_PASSWORD`, rejects demo emails and demo passwords, refuses blank
  values, will not reactivate an inactive account, and warns if demo accounts still exist.
  Demo seeding is only allowed for `development`, `dev`, `local`, `test`; blank or unknown
  environments are refused.
- **Role restrictions (`b6211c0`, `6555426`, `892d357`):** reservation creation and the
  "my reservations" views are restricted to `CUSTOMER` accounts; a role-access matrix
  integration test guards anonymous / customer / manager access to every
  `/api/admin/*` route and room mutation.
- **Security headers and CSP:** `frontend/vercel.json` sets `X-Content-Type-Options`,
  `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, HSTS and a report-only CSP.

### 2.4 Release documentation (this sprint close-out)

- UML set in [`docs/uml/`](uml/): use-case, class, sequence, state-machine, activity and
  deployment diagrams, aligned with the current code.
- Architecture decisions in [`ADR.md`](ADR.md).
- Step-by-step production guide in [`DEPLOYMENT.md`](DEPLOYMENT.md).
- Audit preparation in [`CODE_AUDIT_PREPARATION.md`](CODE_AUDIT_PREPARATION.md).
- Five real UI screenshots in [`docs/screenshots/`](screenshots/), used in the README.
- `backend/Dockerfile` + `.dockerignore` for container-based hosts.

## 3. Verification

Checks run in this workspace on 2026-12-23:

| Check | Command | Result |
| --- | --- | --- |
| Frontend tests | `cd frontend && npm test` | 25 passed in 6 files |
| Frontend type-check | `cd frontend && npx tsc --noEmit` | Passed |
| Backend unit tests | `cd backend && .venv/bin/python -m pytest tests/unit -q` | 48 passed |
| Mermaid syntax | parsed all diagrams with `mermaid.parse` | 6/6 valid |
| UI screenshots | captured with `agent-browser` against local frontend/API | 5 pages rendered with seed data |

**Not executed in this workspace:** the full backend integration suite (needs PostgreSQL 16;
the conftest refuses hosted databases) and the GitHub Actions workflow. Both are configured and
documented in the README; run them locally with the Docker Compose database or confirm the CI
jobs are green on the pull request.

## 4. Remaining work / release checklist

| Item | Status | Notes |
| --- | --- | --- |
| Deploy frontend to Vercel and backend to Render, verify live | Pending | Follow [`DEPLOYMENT.md`](DEPLOYMENT.md) §5–8 and record the result |
| Configure production environment variables (`JWT_SECRET`, `CORS_ORIGINS`, `RESEND_API_KEY`, …) | Pending | Checklist in [`DEPLOYMENT.md`](DEPLOYMENT.md) §2 |
| Bootstrap the production manager | Pending | `ENVIRONMENT=production python -m scripts.seed` |
| Kanban board / sprint backlog export | External | Must be produced from the team's project management tool; not reconstructable from the repository |
| Team member contribution mapping | Done | Recorded in §6 of this report and §7 of [`SPRINT_1.md`](SPRINT_1.md) |
| Final report / presentation and demo video | Pending | Docs in this folder provide the source material |
| Optional backlog from Sprint 1 | Completed in follow-up | Manager password reset emails, reservation rescheduling (customer + manager), optional `HttpOnly` cookie session, enforcing CSP, login + registration throttling, scheduled holiday refresh workflow, Playwright E2E job in CI. See the addendum below. |

## 5. Retrospective

**What went well**

- University verification was built as a self-contained service with explicit failure modes
  (`503` instead of silent success) and a fake-sender test strategy that never sends real email.
- The manager workspace reused existing services (cancellation, holiday rules, room deletion)
  instead of duplicating rules, which kept customer and manager behaviour consistent.
- Locking the room row when scheduling closures closed the gap between the calendar and the
  booking concurrency model.
- Reviewing the code to draw the UML diagrams caught and confirmed the implemented validation
  order and error codes; the documentation now matches the code path by path.

**What was hard**

- Keeping the dashboard metrics definitions aligned between SQL queries, documentation and UI
  labels.
- Designing verification tokens to be safe against resend races, duplicate addresses and
  account/email changes without leaking which addresses are verified elsewhere.

**Lessons for the next iteration**

- Freeze the API contract and error codes earlier so the frontend and tests can be written in
  parallel.
- Add a Playwright smoke test in CI for the booking path, since browser-driven screenshots are
  currently a manual step.

## 6. Team contributions

| Member | Contributions in this sprint | Evidence |
| --- | --- | --- |
| **Merzougui Nour El Isslem** (`n_merzougui@estin.dz`) | Manager operations workspace UI: dashboard, reservations, rooms and equipment, closures, holidays and user management pages, reschedule dialog, password reset page, and frontend tests for each screen | `frontend/src/pages/AdminDashboardPage.tsx`, `AdminReservationsPage.tsx`, `AdminRoomsPage.tsx`, `AdminClosuresPage.tsx`, `AdminHolidaysPage.tsx`, `AdminUsersPage.tsx`, `ResetPasswordPage.tsx`, `frontend/src/components/manager/`, `reservations/RescheduleDialog.tsx`, `frontend/src/pages/__tests__/` |
| **Mokhtar Abderrahim** (`a_mokhtar@estin.dz`) | Backend for verification and manager operations: university email verification service and Resend adapter, admin routes and services, closure scheduling, holiday refresh, password reset and rescheduling services, rate limiting, cookie sessions, migrations and backend tests | `backend/app/services/verification_service.py`, `email_service.py`, `admin_service.py`, `calendar_service.py`, `holiday_refresh_service.py`, `password_reset_service.py`, `reservation_service.py`, `backend/app/api/routes/admin.py`, `auth.py`, `holidays.py`, `backend/app/core/rate_limit.py`, `backend/migrations/versions/9c2d6f4a1b8e_*.py`, `b7d1c4e9a2f0_*.py`, `backend/tests/` |
| **Merzougui Abdellah El Ghazali** (`a_merzougui@estin.dz`) | Release documentation and verification: refined UML set, ADRs, manager workspace and email verification guides, deployment guide, audit brief, CSP configuration, Playwright E2E job, holiday refresh workflow and UI screenshots | `docs/uml/`, `docs/ADR.md`, `docs/MANAGER_WORKSPACE.md`, `docs/UNIVERSITY_EMAIL_VERIFICATION.md`, `docs/DEPLOYMENT.md`, `docs/CODE_AUDIT_PREPARATION.md`, `docs/SPRINT_2.md`, `docs/screenshots/`, `frontend/vercel.json`, `frontend/playwright.config.ts`, `frontend/e2e/booking.spec.ts`, `.github/workflows/ci.yml`, `.github/workflows/holiday-refresh.yml` |

## 7. Post-close hardening addendum

After the release freeze, the remaining optional backlog was implemented in the repository:

| Item | Evidence |
| --- | --- |
| Manager-triggered password resets | `password_reset_service.py`, migration `b7d1c4e9a2f0`, `POST /api/admin/users/{id}/password-reset`, `POST /api/auth/reset-password`, `/reset-password` page, `test_password_reset.py`, `reset-password.test.tsx` |
| Reservation rescheduling | `reservation_service.reschedule_reservation`, customer + admin routes, `RescheduleDialog`, `test_rescheduling.py`, `RescheduleDialog.test.tsx` |
| `HttpOnly` cookie session option | `AUTH_COOKIE_ENABLED` settings, cookie set/clear in `api/routes/auth.py`, cookie fallback in `core/dependencies.py`, `test_auth_hardening.py` |
| Enforcing CSP | `frontend/vercel.json` (`Content-Security-Policy`, no report-only) |
| Auth rate limiting | `core/rate_limit.py`, login/register throttles in `api/routes/auth.py`, `test_auth_hardening.py` |
| Scheduled holiday refresh | `scripts/refresh_holidays.py`, `holiday_refresh_service.py`, `.github/workflows/holiday-refresh.yml`, `test_holiday_refresh.py` |
| Playwright E2E in CI | `frontend/playwright.config.ts`, `frontend/e2e/booking.spec.ts`, `e2e` job in `.github/workflows/ci.yml` |

Validation after the addendum: 108 backend tests pass (ruff + black clean), 40 frontend tests
pass, Prettier/ESLint/TypeScript/Vite build pass, and 2 Playwright smoke tests pass against a
seeded local API + frontend. The live Vercel/Render deployment checklist and the team kanban
export remain external to the repository; the team contribution mapping is recorded in §6 and
§7 of [`SPRINT_1.md`](SPRINT_1.md).
