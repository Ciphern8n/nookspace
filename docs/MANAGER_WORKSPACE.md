# NookSpace Manager Operations Workspace

The manager workspace is the operations console for `MANAGER` accounts. It covers the room
catalogue, the Algerian public holiday calendar, single-day room closures, reservation search and
cancellation, and an operations dashboard with occupancy insights.

Every operation is authorised twice:

- **Backend** — manager routes live under `/api/admin/*` and `/api/rooms` writes, and use the
  `ManagerUser` dependency (`require_roles("MANAGER")`). Anonymous calls receive `401
  NOT_AUTHENTICATED`; signed-in customers receive `403 FORBIDDEN`. Room deletion and cancellation reuse
  the existing manager-guarded routes.
- **Frontend** — `/admin`, `/admin/reservations`, `/admin/rooms`, `/admin/holidays`, and
  `/admin/closures` are wrapped in `RequireAuth roles={["MANAGER"]}` inside `ManagerLayout`.
  Anonymous visitors are redirected to `/login`; customers see the `403` page and the manager
  navigation is never rendered.

## Endpoint reference

All endpoints below require a manager bearer token unless noted. Responses use the standard
NookSpace error envelope: `{ "error": { "code", "message", "fields": [] } }`.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/admin/dashboard` | Counts, upcoming reservations, recent activity, trends and utilization |
| GET | `/api/admin/reservations` | Paginated search: `status`, `room_id`, `user_id`, `search`, `date_from`, `date_to`, `page`, `page_size` |
| GET | `/api/admin/reservations/{id}` | Full reservation detail, including `can_cancel` |
| PATCH | `/api/admin/reservations/{id}/cancel` | Cancel an eligible reservation using the customer cancellation rules |
| GET | `/api/admin/holidays` | List Algerian holidays (`year`, `include_inactive`) |
| POST | `/api/admin/holidays` | Create a holiday (`date`, `name`, `country` fixed to `DZ`) |
| PATCH | `/api/admin/holidays/{id}` | Rename, archive (`is_active: false`) or reactivate a holiday |
| GET | `/api/admin/closures` | List closures (`room_id`, `date_from`, `date_to`) with `confirmed_reservations` counts |
| POST | `/api/admin/closures` | Schedule a closure (`room_id`, `date`, optional `reason`) |
| PATCH | `/api/admin/closures/{id}` | Change a closure's date and/or reason (`reason: null` clears it) |
| DELETE | `/api/admin/closures/{id}` | Remove a closure |
| GET | `/api/admin/users` | Paginated account list with reservation counts and `search` |
| PATCH | `/api/admin/users/{id}` | Change an account's `role` (`CUSTOMER`/`MANAGER`) and/or `is_active` |
| GET/POST | `/api/rooms` | Existing room list (managers may pass `include_inactive=true`) and create |
| PATCH | `/api/rooms/{id}` | Existing room update, including `is_active` deactivation/reactivation |
| DELETE | `/api/rooms/{id}` | Existing safe delete; now returns `X-Room-Delete-Result: deleted \| deactivated` |

The room delete header is exposed through CORS (`expose_headers`) so the manager UI can tell the
manager whether the room was permanently removed or kept inactive because it has reservation
history. The `204` status is unchanged.

### Dashboard contract

`GET /api/admin/dashboard` extends the original eight counts with:

| Field | Definition |
| --- | --- |
| `upcoming_count` | `CONFIRMED` reservations whose start time is still in the future (Africa/Algiers) |
| `today_reservations` | Non-cancelled reservations dated today |
| `cancellation_rate` | `cancelled_reservations / total_reservations × 100`, one decimal |
| `occupancy_rate` | Booked hours of `CONFIRMED` reservations divided by bookable hours across active rooms over the next 14 days (today included), one decimal |
| `upcoming_reservations` | Next 8 `CONFIRMED` reservations ordered by date then start time, each with `can_cancel` |
| `recent_activity` | Latest 10 items from: reservation created, reservation cancelled, closure created, holiday created (newest first) |
| `daily_reservations` | Last 14 days (buckets by creation date in Africa/Algiers): `created`, `confirmed`, `completed`, `cancelled` |
| `upcoming_load` | Next 7 days: booked hours and reservation count of `CONFIRMED` reservations |
| `room_utilization` | Active rooms only: booked hours, bookable hours, reservation count, and utilization rate for the next 14 days |

**Operating window.** Bookable hours use a 12-hour operating day, **08:00–20:00**, per active room.
A day contributes zero bookable hours when the room has a per-room closure, is closed on weekends
(Friday/Saturday) and the day is a weekend, or is closed on public holidays and the day has an active
holiday. Booked hours are clipped to the same 08:00–20:00 window so the ratio cannot exceed 100%.
These definitions are documentation, not invented data — every number is derived from stored rooms,
closures, holidays, and reservations.

The dashboard syncs past reservations to `COMPLETED` before computing anything, exactly like the
other admin reads.

### Holidays

- Only Algerian holidays (`country = "DZ"`) are accepted; any other country returns
  `422 UNSUPPORTED_COUNTRY` with a field error on `country`.
- `(date, country)` is unique. Duplicates return `409 HOLIDAY_EXISTS` on `date`; missing ids return
  `404 HOLIDAY_NOT_FOUND`.
- The date is immutable after creation. Managers can rename, archive (`is_active: false`) and
  restore holidays; archived holidays remain visible in the manager list but stop closing rooms.
- Manager-created holidays are stored with `source = "MANAGER"`. Demo/seed data stays `BUNDLED` or
  `LOCAL`.
- Active holidays immediately affect room calendars: rooms with `closed_on_holidays = true` reject
  bookings on those dates with `409 ROOM_CLOSED` and the holiday name in the message.

### Room closures

- Closures are single-day and unique per `(room_id, date)`.
- Validation: unknown room → `404 ROOM_NOT_FOUND`; date before today (Africa/Algiers) →
  `422 CLOSURE_IN_PAST`; duplicate → `409 CLOSURE_EXISTS`.
- **Reservation integrity:** a date that still has `CONFIRMED` reservations cannot be closed or
  moved onto — `409 ROOM_HAS_RESERVATIONS`. Closure creation/update locks the room row
  (`SELECT … FOR UPDATE`), the same lock reservation creation takes before checking closures, so a
  booking and a closure cannot race past each other. The existing PostgreSQL exclusion constraint
  for overlapping reservations is never bypassed.
- Removing a closure makes the room bookable again; it never modifies reservations.
- Each closure response includes `confirmed_reservations` for its date. Legacy/imported closures
  that already overlap confirmed bookings report the count honestly so the UI can warn before
  removal.

### Reservation management

- `search` matches customer name, customer email, or room name (case-insensitive) and combines with
  status, room, customer id and date filters.
- `GET /api/admin/reservations/{id}` returns the full record with server-computed `can_cancel`
  and `can_reschedule` flags (both true only for `CONFIRMED` reservations before their start
  time).
- `PATCH /api/admin/reservations/{id}/cancel` calls the same service as customer cancellation, so
  all status, start-time and row-locking rules apply: already cancelled → `409 ALREADY_CANCELLED`,
  completed → `409 ALREADY_COMPLETED`, started → `409 CANNOT_CANCEL_STARTED`, unknown →
  `404 RESERVATION_NOT_FOUND`. Cancelling releases the customer's two-active-reservation quota.
- `PATCH /api/admin/reservations/{id}/reschedule` accepts `reservation_date`, `start_time` and
  `end_time` and reuses `reservation_service.reschedule_reservation`: future-slot validation,
  room-active and calendar checks, overlap protection that excludes the booking being moved,
  and server-side price recalculation. Ineligible bookings return the same `409` codes as
  cancellation plus `CANNOT_RESCHEDULE_STARTED`; the room stays the same. The manager detail
  modal exposes a Reschedule action when the flag is true.

### Rooms

Room management reuses the existing `/api/rooms` endpoints:

- List with `include_inactive=true` for the manager table.
- Create/edit via `POST`/`PATCH` with existing validation (name uniqueness `409 ROOM_NAME_EXISTS`,
  limits `422 VALIDATION_ERROR`).
- Deactivate/reactivate with `PATCH { "is_active": false | true }`.
- Delete via `DELETE /api/rooms/{id}`: rooms without any reservation history are deleted
  permanently; rooms with history are deactivated. The manager UI reads
  `X-Room-Delete-Result` to report which happened.

### Account management

- `PATCH /api/admin/users/{id}` accepts `role` and/or `is_active` (extra fields such as `email` or
  passwords are rejected with `422 VALIDATION_ERROR`; an empty body returns `422 EMPTY_UPDATE`).
- Promoting or demoting an account, or disabling it, increments `token_version` so every existing
  session is revoked immediately. Disabled accounts receive `403 ACCOUNT_DISABLED` on login;
  re-enabling lets them sign in again with fresh tokens.
- Managers cannot change the role of or deactivate their own account (`409 SELF_ACCOUNT_ACTION`),
  and the last active manager cannot be demoted or disabled (`409 LAST_MANAGER`, guarded by row
  locks). Unknown accounts return `404 USER_NOT_FOUND`.
- `POST /api/admin/users/{id}/password-reset` generates a single-use, time-limited reset token
  (SHA-256 hash stored in `password_reset_tokens`, default 30-minute TTL, previous unused links
  invalidated) and emails the link to the account's address through Resend. The response is
  `202` with `{ message, expires_in_minutes }`; the raw token is never returned or stored.
  Disabled accounts return `409 ACCOUNT_DISABLED`, unknown accounts `404 USER_NOT_FOUND`, and
  email delivery failure returns `503 EMAIL_DELIVERY_UNAVAILABLE` with the token rolled back.
  The account holder completes the reset at `/reset-password` (`POST /api/auth/reset-password`),
  which sets the new password and bumps `token_version` to revoke existing sessions. Managers
  still never see or set passwords directly.

## Frontend routes and states

| Route | Page | Actions |
| --- | --- | --- |
| `/admin` | Operations overview | Stat cards, bookings-created trend, upcoming 7-day load, reservation mix, room utilization, upcoming reservations, recent activity, recent accounts, refresh |
| `/admin/reservations` | Reservations | Search + status/room/date filters, pagination, detail modal, reschedule, cancel with confirmation |
| `/admin/rooms` | Rooms | Search/status filter, create/edit modal, activate/deactivate, safe delete with confirmation |
| `/admin/holidays` | Holidays | Year/status filters, create modal, edit modal, archive/restore |
| `/admin/closures` | Closures | Timeframe/room filters, schedule modal, edit modal, remove with confirmation |
| `/admin/users` | Accounts | Search + pagination, role changes, password reset email, disable with confirmation, re-enable; own account role/status controls locked |
| `/reset-password` | Reset password (public) | Completes a manager-triggered reset link with a new password |

Each page implements loading skeletons, empty states (no data vs. no filter matches), inline API
error messages, retry actions, and success toasts. Charts are token-styled SVG/CSS bars with
`role="img"` labels plus visually hidden tables for screen readers. Modals trap focus, close on
Escape/backdrop, restore focus and have sticky headers.

## Migrations

The manager workspace itself required no schema changes; holidays, room closures and reservation
records already existed in the initial migration (`e8e7b207555d_initial_schema`). The follow-up
hardening work adds `b7d1c4e9a2f0_password_reset_tokens`, which creates the
`password_reset_tokens` table (hash-only tokens, expiry, single-use timestamp, cascade on user
delete).

## Tests

Backend (108 tests total):

- `tests/integration/test_manager_operations.py` — RBAC, holiday CRUD/validation/effect on booking,
  closure CRUD/validation/reservation protection, reservation search/detail/cancel rules and quota
  release, room delete header, dashboard metrics/utilization/activity.
- `tests/integration/test_account_management.py` — manager-only access, role changes with session
  revocation, disable/re-enable with login blocking, self-account guard, validation and
  last-active-manager protection.
- `tests/integration/test_rescheduling.py` — customer/manager reschedule rules, price recalculation,
  own-slot overlap exclusion, authorization, status and past-slot guards, `can_reschedule`.
- `tests/integration/test_password_reset.py` — manager-triggered reset tokens, hashing, supersession,
  expiry, single use, disabled accounts, delivery failure, password change and session revocation.
- `tests/integration/test_auth_hardening.py` — login/register throttling, `Retry-After`, success
  counter reset, optional cookie session and secure-cookie rules.
- `tests/integration/test_holiday_refresh.py` — provider refresh create/update/skip semantics,
  manager-row protection, archive preservation, idempotency and multi-year runs.
- `tests/integration/test_public_calendar.py` — public active-holiday listing (`year` and next
  12 months), public room closures for active/manager views, past-closure exclusion and date
  filters.
- `tests/unit/test_manager_rules.py` — operating-hour clipping, rate rounding, Algiers date
  conversion, cancel eligibility, schema trimming/validation.
- `tests/integration/test_admin.py` — updated dashboard assertions for the extended payload.

Frontend (Vitest + Testing Library, 40 tests across 10 files):

- `src/__tests__/manager-routes.test.tsx` — anonymous redirect, customer 403, manager navigation.
- `src/pages/__tests__/admin-dashboard.test.tsx` — stats, charts, upcoming/activity, empty, loading,
  error + retry.
- `src/pages/__tests__/admin-reservations.test.tsx` — search/filter/clear, detail modal, eligible
  cancel confirmation, ineligible messaging, loading/empty/error.
- `src/pages/__tests__/admin-rooms.test.tsx` — list/filter, deactivate action, delete outcome toast,
  validated create form, loading/error.
- `src/pages/__tests__/admin-holidays.test.tsx` — filters, create, edit, archive, empty/loading/error.
- `src/pages/__tests__/admin-closures.test.tsx` — upcoming/past filter, conflict badge, create,
  edit, delete confirmation, loading/empty/error.
- `src/pages/__tests__/admin-users.test.tsx` — account listing, own-account lock, role change,
  password reset email trigger, disable confirmation, re-enable and search.
- `src/pages/__tests__/reset-password.test.tsx` — missing token, validation, success and expired link.
- `src/components/reservations/__tests__/RescheduleDialog.test.tsx` — customer/manager modes,
  validation, server errors and cache refresh.
- `src/components/rooms/__tests__/RoomClosureCalendar.test.tsx` — customer closure/holiday list,
  holiday-closed room toggle, loading and error states.

Playwright (2 smoke tests in `frontend/e2e/booking.spec.ts`): customer books and reschedules The
Focus Pod; manager sees account management with password reset actions. Run with
`npm run test:e2e` against a seeded development API + Vite server.

Commands:

```bash
cd backend && .venv/bin/ruff check . && .venv/bin/black --check . && .venv/bin/pytest -q
cd frontend && npm test && npm run lint && npx tsc --noEmit && npm run build
cd frontend && npm run test:e2e
```

## Remaining limitations

- Password reset links depend on Resend configuration; when email delivery is unavailable the
  request returns `503` rather than faking success.
- Holidays cannot be deleted, only archived, so historical records stay intact. Holiday dates are
  immutable; a wrong date requires archiving and creating a new entry.
- Closures are single-day only; there is no multi-day range, recurring closure or bulk editor.
- Rescheduling keeps the same room; there is no room-change or multi-booking edit.
- The dashboard's occupancy/utilization figures are fixed-window (14 days, 08:00–20:00 operating
  day) and are not configurable in the UI.
- No audit log table exists; "recent activity" is derived from reservation, closure and holiday
  timestamps and is capped at the latest 10 items.
- Frontend tests mock the data hooks and HTTP request functions; real HTTP behaviour is covered by
  backend integration tests and the Playwright smoke suite, and the manager workspace was
  additionally verified in the browser against the running API with demo data.
