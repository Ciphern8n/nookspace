# Code Audit Preparation

This document prepares the team for the project code audit: what to show, where the evidence
lives, which questions are likely, and which limitations to state honestly.

## 1. 60-second pitch

NookSpace is a room reservation platform for students, freelancers and professionals in
Algeria. Visitors browse rooms and live availability; customers register, verify a university
email for a 30% discount, and reserve up to two active sessions priced by the server; managers
run the catalogue, calendar (holidays and closures), reservations and an operations dashboard.
The stack is React + Vite, FastAPI, PostgreSQL (Neon) and GitHub Actions, deployed to Vercel and
Render.

## 2. Where things live

| Layer | Path | Start reading at |
| --- | --- | --- |
| API entry point | `backend/app/main.py` | router registration, exception handlers, CORS |
| Routes | `backend/app/api/routes/` | `auth.py`, `users.py`, `rooms.py`, `reservations.py`, `admin.py` |
| Business rules | `backend/app/services/` | `reservation_service.py`, `pricing_service.py`, `holiday_service.py`, `verification_service.py`, `calendar_service.py`, `admin_service.py` |
| Data model | `backend/app/models/` | `user.py`, `room.py`, `reservation.py`, `holiday.py`, `room_closure.py`, `email_token.py` |
| Schema history | `backend/migrations/versions/` | initial schema (constraints, exclusion constraint), verification uniqueness |
| Frontend routes | `frontend/src/App.tsx` | public, customer (`RequireAuth`) and manager (`roles={["MANAGER"]}`, `/admin/*`) guards |
| Frontend pages | `frontend/src/pages/` | `HomePage`, `RoomsPage`, `RoomDetailPage`, `ReservationsPage`, `AdminDashboardPage`, `AdminReservationsPage`, `AdminRoomsPage`, `AdminHolidaysPage`, `AdminClosuresPage` |
| Frontend tests | `frontend/src/**/*.test.tsx` | 25 tests in 6 files |
| Backend tests | `backend/tests/` | `unit/` (48 cases) and `integration/` (needs PostgreSQL 16) |
| CI | `.github/workflows/ci.yml` | backend + frontend jobs |
| Docs | `docs/` | `uml/`, `ADR.md`, `DEPLOYMENT.md`, `MANAGER_WORKSPACE.md`, `UNIVERSITY_EMAIL_VERIFICATION.md`, `SPRINT_1.md`, `SPRINT_2.md` |

## 3. Rubric evidence map

| Criterion | Evidence to open |
| --- | --- |
| Requirements & scope | `README.md` (What is included), `docs/uml/use-case.md` |
| Architecture & design | `docs/ADR.md`, `docs/uml/class-diagram.md`, `docs/uml/deployment-diagram.md` |
| Database design & integrity | `docs/uml/class-diagram.md` invariants table, `migrations/versions/e8e7b207555d_initial_schema.py` |
| Core algorithm correctness | `docs/uml/sequence-diagram.md`, `docs/uml/activity-diagram.md`, `docs/uml/state-machine.md`, `tests/integration/test_reservations.py` |
| Security | `app/core/security.py`, `app/core/dependencies.py`, `app/services/auth_service.py`, `app/services/verification_service.py`, README “Security notes” |
| Testing & CI | `backend/tests/`, `frontend/src/**/*.test.tsx`, `.github/workflows/ci.yml` |
| Frontend quality | `frontend/src/components/`, `frontend/src/hooks/`, `docs/screenshots/` |
| Deployment readiness | `render.yaml`, `frontend/vercel.json`, `backend/Dockerfile`, `docs/DEPLOYMENT.md` |
| Process & documentation | `docs/SPRINT_1.md`, `docs/SPRINT_2.md`, git history |

## 4. Security controls at a glance

| Risk | Control | Where |
| --- | --- | --- |
| Password theft from DB | Argon2id hashing (`argon2-cffi`), dummy-hash login to equalise timing | `app/core/security.py`, `auth_service.login_user` |
| Stolen or stale tokens | Short-lived HS256 JWT (60 min default) carrying `token_version`; logout / email change / password change increments it | `auth_service`, `core/dependencies.py` |
| Privilege escalation | Role checked server-side from the database on every request; `/api/admin/*` and room writes require `MANAGER`; registration always creates `CUSTOMER` | `core/dependencies.py`, routes |
| Horizontal data access | Ownership filter on reservation reads/cancels; non-owners get `404` to avoid confirming existence | `reservation_service._get_visible_reservation` |
| Double booking under concurrency | `SELECT … FOR UPDATE` on room row, pre-check, plus GiST exclusion constraint; `IntegrityError` mapped to `409` | `reservation_service.create_reservation`, initial migration |
| Quota bypass under concurrency | `SELECT … FOR UPDATE` on user row before counting `CONFIRMED` reservations | `reservation_service.create_reservation` |
| SQL injection | SQLAlchemy ORM / parameterised expressions only, no string-built SQL | `backend/app` |
| XSS | React escaping by default; no `dangerouslySetInnerHTML`; enforcing `Content-Security-Policy` on Vercel (`script-src 'self'`, external Vite bundle only) | `frontend/src`, `frontend/vercel.json` |
| Clickjacking / sniffing | `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS | `frontend/vercel.json` |
| Verification token abuse | 256-bit token, SHA-256 hash stored, 30-min expiry, single use, account + email binding, 60 s resend cooldown, `503` fail-closed when Resend is not configured | `verification_service.py` |
| Password reset abuse | Manager-only trigger, 256-bit token stored as SHA-256 hash, 30-min expiry, single use, supersession, disabled accounts rejected, reset bumps `token_version` to revoke sessions, `503` fail-closed without email delivery | `password_reset_service.py`, migration `b7d1c4e9a2f0` |
| Credential stuffing / brute force | Failed-login throttle per email + client address and registration limit per address, `429` with `Retry-After`; successful login clears the counter | `core/rate_limit.py`, `api/routes/auth.py` |
| Session theft | Short-lived revocable JWT bearer tokens by default; optional `AUTH_COOKIE_ENABLED` HttpOnly cookie (no CSRF token yet, opt-in) | `api/routes/auth.py`, `core/dependencies.py` |
| University email sharing | Partial unique index on `lower(university_email)` where verified | user model / migration |
| Production demo accounts | Demo seed refused when `ENVIRONMENT=production`; bootstrap rejects demo emails/passwords; demo login buttons stripped in production builds | `scripts/seed.py`, login page |
| CORS | Explicit allow-list from `CORS_ORIGINS`, no wildcard with credentials | `app/main.py`, `app/core/config.py` |
| Error leakage | Domain errors return a stable envelope `{ "error": { "code", "message", "fields" } }`; unexpected errors are generic | `app/exceptions/` |

## 5. Likely audit questions and answers

**Why compute prices on the server when the UI already shows a quote?**
The browser quote is a convenience preview from `POST /api/reservations/quote`. Creation
recomputes with `pricing_service.calculate_quote` using the database hourly price and the
user's stored `university_email_verified` flag, so tampering with the request cannot change the
price. `Decimal` with half-up rounding avoids floating-point drift.

**What happens if two customers book the same slot at the same time?**
Both transactions lock the same room row (`SELECT … FOR UPDATE`), so they serialise; the
second sees the committed booking and gets `409 ROOM_ALREADY_BOOKED`. If they somehow reach
the insert together, the GiST exclusion constraint rejects the second and the handler maps the
`IntegrityError` to the same `409`. This is covered by thread-level integration tests.

**How is the two-reservation quota enforced?**
The user row is locked before counting `CONFIRMED` reservations. Expired reservations are
first transitioned to `COMPLETED` by `complete_past_reservations`, so a past session does not
consume quota.

**Why does another customer's reservation return 404 instead of 403?**
Returning `403` would reveal that the reservation ID exists. Non-owners receive
`404 RESERVATION_NOT_FOUND`, which is the same response as a missing row.

**Can a manager cancel or reschedule a reservation that a customer cannot?**
No. Both endpoints call the same service functions as the customer paths
(`cancel_reservation`, `reschedule_reservation`), so the same rules apply: only before the
start time, never when already cancelled or completed, and reschedules re-check the calendar,
overlap and price. Managers simply bypass the ownership restriction.

**How does the university discount prevent sharing one student's email?**
Only one account can hold a verified university address: the partial unique index on
`lower(university_email)` where verified is combined with service checks. A verification token
is bound to the account and the email saved at request time, single use, expires in 30
minutes, and is invalidated on resend or email change.

**What happens if the holiday API is down?**
`HolidayProvider` has a 2.5-second timeout, caches results and falls back to the bundled
Algerian dataset in `app/integrations/data/jours_feries_dz.json`. Booking decisions read active
holidays from the database, so a third-party outage does not block reservations.

**Why store JWTs in `localStorage`?**
The frontend keeps the bearer token in `localStorage` by default, and all routes are guarded
server-side with short-lived, revocable tokens. Because the Vercel SPA and Render API are on
different origins, cookie mode needs `SameSite=None; Secure`. The backend now supports an opt-in
`HttpOnly` cookie (`AUTH_COOKIE_ENABLED`, accepted alongside bearer tokens) with `secure`
forced when needed; it is disabled by default because CSRF tokens are not implemented yet.
Enabling it is a deployment choice once CSRF protection is added.

**How is the deployment production-safe?**
`render.yaml` pins the Python runtime and build/start commands, runs migrations in the build
step and enables a health check. Vercel serves the SPA with rewrites and security headers.
Production seeding refuses demo data and requires an explicit manager bootstrap. The live
deployment is still pending verification — the checklist in `DEPLOYMENT.md` is the gate.

**What is not covered by automated tests?**
The integration suite (which exercises PostgreSQL constraints) needs a local PostgreSQL 16
service; it runs in CI. The Playwright smoke suite in CI covers the customer booking +
reschedule path and manager account management against a seeded development database; exhaustive
browser coverage of every manager form remains a manual/browser-verification step. Email
delivery is never exercised against Resend — tests inject fake senders and verify the
`503`/rollback path when delivery fails. Rescheduling keeps the same room and there is no CSRF
token for cookie mode yet.

## 6. Suggested demo script (10–12 minutes)

1. **Public discovery** — open `/`, then `/rooms`; show live availability for a date/time with
   the off-peak note, filter by equipment, open a room detail with the live price breakdown
   (30% off-peak).
2. **Customer flow** — sign in as the demo customer (or register a new account):
   - book the room; show it in the dashboard with the server price;
   - try a second overlapping booking → `409 ROOM_ALREADY_BOOKED`;
   - show the two-active-reservation quota → `409 ACTIVE_RESERVATION_LIMIT`;
   - cancel a reservation; show quota released;
   - open Profile and show the university email status card (request/confirm flow; explain
     `503` fail-closed when Resend is not configured);
   - sign out and show the token is revoked.
3. **Manager workspace** — sign in as the manager (demo button in development, or bootstrapped
   account); the workspace opens at `/admin`:
   - overview metrics and charts;
   - reservations search, detail, cancel eligibility (`can_cancel`);
   - rooms create/edit/deactivate; show safe-delete outcome;
   - holidays list/create/archive; closures list with conflict visibility and create;
   - show a closure blocking a booking and a holiday closing a room;
   - reschedule an eligible reservation from the detail modal;
   - trigger a password reset email from Accounts (explain the `503` fail-closed response when
     Resend is not configured).
4. **Code walkthrough** — `reservation_service.create_reservation` (locks, checks, quote,
   insert), the migration’s `no_overlapping_confirmed_reservations` constraint, the auth
   dependency, `core/rate_limit.py`, password reset token hashing, and the role-access matrix
   test.
5. **Quality gates** — open `.github/workflows/ci.yml`, run `npm test` and the backend unit
   tests on the spot, and show the Mermaid diagrams in `docs/uml/`.

## 7. Known limitations to state honestly

- Live Vercel/Render deployment has not been verified end to end yet; the configuration and
  checklist are complete.
- Password resets are manager-triggered only (no public “forgot password” form), and links
  depend on Resend; delivery failure returns `503` without creating a usable token.
- Holidays can be archived but not deleted; holiday dates and room names are editable, closures
  are single-day only, and rescheduling keeps the same room (no room change or multi-booking edit).
- There is no audit log; “recent activity” is derived from existing timestamps and does not
  include password reset events.
- Auth throttling is in-memory per API worker (no shared store yet); booking creation relies on
  database locks rather than a rate limiter.
- Cookie session mode has no CSRF token yet and is disabled by default.
- The enforcing CSP allows `connect-src https:` and `style-src 'unsafe-inline'` (React inline
  styles/Google Fonts); tighten these if third-party origins are not needed.
- Scheduled holiday refresh only runs when the `PRODUCTION_DATABASE_URL` secret is configured
  for the GitHub Actions workflow; the bundled dataset remains the offline fallback.
- No automated production backups beyond Neon’s default history.

## 8. Pre-audit checklist

- [ ] Run `npm test`, `npx tsc --noEmit`, `npm run lint` in `frontend/`
- [ ] Run `ruff check .`, `black --check .`, `pytest -q` in `backend/` against PostgreSQL 16
- [ ] Confirm CI is green on the branch to be audited
- [ ] Seed a fresh demo database and confirm demo accounts work locally
- [ ] Open all six Mermaid diagrams in a renderer (GitHub or mermaid.live)
- [ ] Rehearse the demo script once, including the two `409` cases and the cancellation
- [ ] Prepare to explain the concurrency design and the deployment checklist
- [ ] Fill team contributions in `SPRINT_1.md` and `SPRINT_2.md`
