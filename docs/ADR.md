# Architecture Decision Records — NookSpace

Each record captures a decision that shapes the system, the alternatives that were weighed,
and the consequences the team accepts. Decisions are dated by sprint; statuses reflect the
current repository.

## ADR-001 — Separate React SPA and FastAPI REST API

- **Status:** Accepted (Sprint 1)
- **Context:** NookSpace needs a public catalogue, authenticated booking and a manager
  workspace. The team works in JavaScript/TypeScript and Python, and the backend has to own
  every business rule and security check.
- **Decision:** Build `frontend/` as a React 19 + Vite single-page application and `backend/`
  as a FastAPI service exposing JSON under `/api`, with OpenAPI documentation generated at
  `/docs`. The browser never holds business logic that the API does not re-validate.
- **Alternatives considered:** Next.js full-stack (single codebase, but couples UI deploys to
  API compute and hides the Python service boundary); server-rendered Django templates (fast
  CRUD, weaker fit for an interactive booking widget and typed client contracts).
- **Consequences:** Two deployables and a CORS allow-list to maintain, but each side scales,
  builds and is tested independently. Typed API contracts live in `frontend/src/types` and
  mirror Pydantic schemas.

## ADR-002 — PostgreSQL exclusion constraint plus explicit row locks

- **Status:** Accepted (Sprint 1)
- **Context:** Two customers must never hold overlapping `CONFIRMED` reservations for the same
  room, including under concurrent requests, and one customer must not exceed two active
  reservations.
- **Decision:** Store reservations in PostgreSQL with a GiST exclusion constraint
  (`no_overlapping_confirmed_reservations`) over `(room_id =, tsrange(...) &&)` filtered to
  `status = 'CONFIRMED'`, enabled by `btree_gist`. Services add belt-and-braces locking:
  `SELECT … FOR UPDATE` on the user row before counting the quota, then on the room row before
  the overlap pre-check. An `IntegrityError` from the constraint is mapped to the same
  `409 ROOM_ALREADY_BOOKED` response as the pre-check.
- **Alternatives considered:** Application-only checks (race-prone); optimistic version columns
  (retry loops, more client complexity); `SERIALIZABLE` isolation (serialization failures
  surface as opaque errors and require retries everywhere).
- **Consequences:** Correctness is enforced by the database, not just by code. Lock ordering
  (user → room) is fixed to avoid deadlocks. The migration requires the `btree_gist` extension,
  which is available on Neon and the bundled `docker-compose` PostgreSQL 16 image.

## ADR-003 — Stateless JWT authentication with token-version revocation

- **Status:** Accepted (Sprint 1)
- **Context:** The SPA calls the API from a different origin and needs logout and credential
  changes to invalidate previously issued tokens immediately.
- **Decision:** Issue HS256 bearer tokens carrying the user id and `token_version`. Passwords
  are hashed with Argon2id. Logout, password changes and email changes increment
  `token_version`, so existing tokens fail verification on the next request. Role and active
  status are re-read from the database on every authenticated request.
- **Alternatives considered:** Stateful server sessions (sticky sessions or shared Redis);
  OAuth/OIDC provider (adds setup and external dependency without a current requirement);
  long-lived tokens without revocation (simpler, but violates the logout requirement).
- **Consequences:** Horizontal scaling stays trivial. Token theft is bounded by the 60-minute
  expiry and the revocation check. The signing secret (`JWT_SECRET`, at least 32 characters)
  is mandatory configuration.

## ADR-004 — Server-side Decimal pricing with a non-stacking discount

- **Status:** Accepted (Sprint 1)
- **Context:** Prices are in Algerian dinar, and the business rules include a 30% discount for
  off-peak sessions (08:00–11:00) and for verified university emails.
- **Decision:** `pricing_service.calculate_quote` computes `base_price = hourly_price × minutes
  / 60` using `Decimal`, rounds half-up to two places, and applies a single 30% discount when
  either condition holds. Both reasons are reported in `discount_reasons` but never stacked.
  The database stores `NUMERIC(10,2)` columns and a check constraint caps
  `discount_percentage` at 30. The client shows a preview from `POST
  /api/reservations/quote`; creation always recomputes on the server.
- **Alternatives considered:** Floating point (rounding drift); percentage discounts computed
  in the browser (trivially tampered); stacked discounts (rejected by the business rule).
- **Consequences:** Pricing is reproducible and testable with unit tests. Any future discount
  change is a single service edit.

## ADR-005 — Holiday data from Nager.Date with a bundled fallback

- **Status:** Accepted (Sprint 2)
- **Context:** Rooms can be closed on Algerian public holidays, and the app must still enforce
  that policy when the external holiday API is slow or unavailable.
- **Decision:** `HolidayProvider` queries Nager.Date for `DZ` with a configurable timeout and
  in-memory cache. On any failure it falls back to the bundled dataset
  `backend/app/integrations/data/jours_feries_dz.json`. Managers store and curate holidays in
  the `holidays` table (country fixed to `DZ`, unique per date, archivable but date-immutable),
  and booking checks read the active rows in the database.
- **Alternatives considered:** Always calling the external API during booking (availability
  risk); shipping a static list with no manager control (cannot correct or add days).
- **Consequences:** Booking never depends on a third-party uptime. The bundled dataset may lag
  official announcements until a manager adds the date.

## ADR-006 — University email verification via hashed single-use tokens

- **Status:** Accepted (Sprint 2)
- **Context:** The 30% university discount must be trustworthy without collecting student
  documents, and the email provider must not be required for the rest of the product to work.
- **Decision:** Generate a 256-bit random token, store only its SHA-256 hash, expire it after
  30 minutes, bind it to the signed-in account and its currently saved university email, and
  mark it single-use. Resends invalidate older tokens and respect a 60-second cooldown. Resend
  delivery is configured only through environment variables; missing configuration returns
  `503` instead of pretending success. A partial unique index on `lower(university_email)`
  prevents two accounts from verifying the same address.
- **Alternatives considered:** Email domain allow-list without verification (no proof of
  ownership); storing raw tokens (leaks on database read); magic-link login (not requested;
  verification is a discount eligibility step, not an authentication method).
- **Consequences:** Verification needs `RESEND_API_KEY` and `EMAIL_FROM` in production.
  Without them the remaining features work and the verification endpoint fails closed.

## ADR-007 — Vercel + Render + Neon for first production deployment

- **Status:** Accepted (Sprint 2), deployment verification pending
- **Context:** The project needs a low-cost, low-ops deployment with managed PostgreSQL,
  migrations and health checks, and a CI pipeline that gates merges.
- **Decision:** Host the SPA on Vercel (`frontend/vercel.json` adds SPA rewrites, security
  headers and an enforcing CSP), the API on Render via `render.yaml` (build runs
  `pip install` then `alembic upgrade head`, health check `/health`), and PostgreSQL on Neon.
  GitHub Actions runs Ruff, Black, pytest, ESLint, `tsc` and the Vite build. A `Dockerfile`
  is kept for container-based hosts.
- **Alternatives considered:** Single container host for both apps (more server maintenance);
  serverless functions for the API (cold starts and connection pooling constraints for
  long-lived SQLAlchemy sessions).
- **Consequences:** Production requires `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGINS`,
  `FRONTEND_BASE_URL`, `RESEND_API_KEY`, `EMAIL_FROM` and `VITE_API_URL`. Live end-to-end
  verification and the team's kanban board remain external checklist items (see
  [`DEPLOYMENT.md`](DEPLOYMENT.md) and [`CODE_AUDIT_PREPARATION.md`](CODE_AUDIT_PREPARATION.md)).

## ADR-008 — Hardening backlog: rescheduling, reset emails, throttling, cookie opt-in, CSP, E2E

- **Status:** Accepted (post-close hardening)
- **Context:** The Sprint 2 backlog listed manager-triggered password resets, reservation
  rescheduling, an HttpOnly cookie option, enforcing CSP, auth rate limiting, scheduled holiday
  refresh and Playwright E2E in CI.
- **Decision:**
  - **Rescheduling** reuses one service (`reservation_service.reschedule_reservation`) for
    customer and manager routes, keeping row locks, calendar/overlap checks and price
    recalculation identical. The room does not change.
  - **Password resets** follow the verification-token pattern (`password_reset_tokens`,
    SHA-256 hash only, single-use, TTL, supersession). Managers only trigger the email; the
    account holder sets the password, which bumps `token_version`. Email failure returns `503`
    and rolls back uncommitted token changes.
  - **Rate limiting** is an in-process sliding window keyed by email + client address for failed
    logins and by client address for registrations, returning `429` with `Retry-After`. This is
    honest for the single-worker Render setup; a shared store is required to enforce strict
    limits across multiple workers.
  - **Cookie session** is opt-in (`AUTH_COOKIE_ENABLED`): login/register also set the JWT as an
    HttpOnly cookie, dependencies accept it when no bearer header exists, and logout clears it.
    It remains off by default because no CSRF token exists yet; `SameSite=None` forces `Secure`.
  - **CSP** is promoted from report-only to enforcing because the Vite bundle contains no inline
    scripts; styles still allow `'unsafe-inline'` for React inline styles and Google Fonts.
  - **Holiday refresh** is a CLI script (`scripts/refresh_holidays.py`) run by a scheduled
    GitHub Actions workflow, upserting provider rows without touching manager rows or
    reactivating archived dates.
  - **Playwright** smoke tests run in CI against a freshly migrated/seeded Postgres service,
    local API and Vite server.
- **Alternatives considered:** Manager-visible temporary passwords (violates “managers never set
  passwords” and leaks credentials); cookie-only auth (CSRF complexity and cross-site setup);
  Redis-backed counters (extra infrastructure for a single-worker free tier).
- **Consequences:** The optional backlog is implemented and tested. Remaining operational notes:
  rate-limit counters reset on restart and are per worker; cookie mode needs CSRF before it is
  recommended; the holiday workflow requires `PRODUCTION_DATABASE_URL`; Playwright expects a
  fresh seed.
