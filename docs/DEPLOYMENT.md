# Deployment Guide

NookSpace deploys as three managed pieces: a Vite SPA on **Vercel**, a FastAPI service on
**Render**, and PostgreSQL on **Neon**. The repository already contains the configuration
(`frontend/vercel.json`, `render.yaml`, `backend/Dockerfile`); this guide lists what a
release still has to do outside the repository.

> **Current status:** the deployment configuration is committed and tested locally, but no
> live URL has been verified yet. Treat the checklist in [Post-deploy verification](#post-deploy-verification)
> as required work before calling the deployment complete.

## 1. Prerequisites

| Resource | Purpose | Notes |
| --- | --- | --- |
| Neon project (PostgreSQL 16+) | Primary database | The first migration runs `CREATE EXTENSION IF NOT EXISTS btree_gist`; the database role needs permission to install it (Neon's default role has it) |
| Render account | API hosting | The blueprint uses the free plan in the Frankfurt region |
| Vercel account | SPA hosting | Root directory must be `frontend` |
| Resend account and verified sender | University verification emails | Optional for non-verification features; verification fails closed with `503` when missing |
| GitHub repository access | CI and auto-deploys | Workflow at `.github/workflows/ci.yml` |

## 2. Environment variables

### Backend (Render, `backend/`)

| Variable | Required | Example / notes |
| --- | --- | --- |
| `ENVIRONMENT` | yes | `production` — disables demo seeding and enables manager bootstrap |
| `DATABASE_URL` | yes | `postgresql://…` from Neon (pooled connection string is fine; the app converts it to the psycopg driver) |
| `JWT_SECRET` | yes | At least 32 characters. `render.yaml` can generate it; generate locally with `openssl rand -hex 32` |
| `JWT_ALGORITHM` | yes | `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | yes | `60` |
| `CORS_ORIGINS` | yes | Comma-separated frontend origins, e.g. `https://nookspace.vercel.app` |
| `FRONTEND_BASE_URL` | yes | Used to build university verification links, e.g. `https://nookspace.vercel.app` |
| `RESEND_API_KEY` | for verification | Missing → `503` on request-verification |
| `EMAIL_FROM` | for verification | Verified sender address |
| `UNIVERSITY_VERIFICATION_TOKEN_TTL_MINUTES` | no | Default `30` |
| `UNIVERSITY_VERIFICATION_COOLDOWN_SECONDS` | no | Default `60` |
| `PASSWORD_RESET_TOKEN_TTL_MINUTES` | no | Default `30` (5–1440) |
| `AUTH_LOGIN_MAX_FAILURES` / `AUTH_LOGIN_WINDOW_SECONDS` | no | Defaults `5` / `900`; per-worker failed-login throttle |
| `AUTH_REGISTER_MAX_ATTEMPTS` / `AUTH_REGISTER_WINDOW_SECONDS` | no | Defaults `20` / `3600`; per-worker registration limit |
| `AUTH_COOKIE_ENABLED` / `AUTH_COOKIE_NAME` / `AUTH_COOKIE_SAMESITE` / `AUTH_COOKIE_SECURE` | no | Optional HttpOnly cookie session alongside bearer tokens; disabled by default, `secure` forced in production or with `samesite=none` |
| `HOLIDAY_PROVIDER_URL` | no | Default Nager.Date base URL |
| `HOLIDAY_PROVIDER_TIMEOUT_SECONDS` | no | Default `2.5` |
| `HOLIDAY_CACHE_TTL_SECONDS` | no | Provider cache lifetime |
| `MANAGER_EMAIL` | production bootstrap | Non-demo email; refused if it collides with a demo address |
| `MANAGER_PASSWORD` | production bootstrap | 8–128 characters; refused if it matches a demo password |
| `MANAGER_FULL_NAME` | no | Default `NookSpace Manager` |

Never commit real values. `render.yaml` marks secrets as `sync: false` so Render prompts for
them in the dashboard.

### Frontend (Vercel, `frontend/`)

| Variable | Required | Notes |
| --- | --- | --- |
| `VITE_API_URL` | yes in production | Deployed API origin, e.g. `https://nookspace-api.onrender.com` (no trailing slash, no `/api` suffix). Leave empty locally to use the Vite proxy |

## 3. Local run (repeatable baseline)

```bash
# PostgreSQL 16 with btree_gist (user/password/db: nookspace)
docker compose up -d postgres
# DATABASE_URL=postgresql://nookspace:nookspace@localhost:5432/nookspace

# Backend
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env            # set DATABASE_URL, JWT_SECRET, ENVIRONMENT=development
alembic upgrade head
python -m scripts.seed          # demo data for development only
uvicorn app.main:app --reload --port 8000

# Frontend (second terminal)
cd frontend
npm install
npm run dev                     # http://localhost:5173
```

Alternatively, build the backend image (migrations run on container start):

```bash
docker build -t nookspace-api ./backend
docker run --rm -p 8000:8000 --env-file backend/.env nookspace-api
```

## 4. Deploy the database (Neon)

1. Create the project and database; copy the pooled connection string into `DATABASE_URL` on
   Render.
2. Run migrations as part of the Render build (`alembic upgrade head` is already in
   `render.yaml`) or once from a machine with `DATABASE_URL` set:
   ```bash
   cd backend && alembic upgrade head
   ```
3. Bootstrap the first manager in production (never use demo accounts):
   ```bash
   cd backend
   ENVIRONMENT=production MANAGER_EMAIL=… MANAGER_PASSWORD=… MANAGER_FULL_NAME="…" \
     python -m scripts.seed
   ```
   The production seed creates only this manager and refuses demo emails, demo passwords,
   blank values, and existing disabled accounts (it will not silently reactivate them).

## 5. Deploy the backend (Render)

1. In Render, choose **New → Blueprint** and select the repository; Render reads
   `render.yaml`.
2. Fill the `sync: false` variables (`DATABASE_URL`, `CORS_ORIGINS`, `FRONTEND_BASE_URL`,
   `RESEND_API_KEY`, `EMAIL_FROM`, `MANAGER_EMAIL`, `MANAGER_PASSWORD`).
3. Deploy. The build runs `pip install -r requirements.txt && alembic upgrade head`; the
   start command is `uvicorn app.main:app --host 0.0.0.0 --port $PORT`; health check path is
   `/health`.
4. Confirm `GET https://<api-host>/health` returns a healthy JSON body and that
   `https://<api-host>/docs` loads.

## 6. Deploy the frontend (Vercel)

1. Import the repository in Vercel and set **Root Directory** to `frontend`.
2. Build command `npm run build`, output directory `dist` (Vite defaults).
3. Add `VITE_API_URL=https://<api-host>` to the Production environment and redeploy so the
   value is baked into the bundle.
4. `frontend/vercel.json` provides SPA rewrites to `/index.html` and the security headers:
   `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY`,
   `Permissions-Policy`, `Strict-Transport-Security` and an enforcing `Content-Security-Policy`
   (`default-src 'self'; script-src 'self'; … connect-src 'self' https:`). The Vite build emits
   only external module scripts, so no inline-script allowance is needed. If you later add a
   third-party origin (analytics, another API host), extend `connect-src`/`img-src` for that
   origin. The v0 preview strips CSP headers so the app can render in its iframe; verify the
   header with `curl -I` on the deployed URL.
5. Add the Vercel domain(s) to the backend `CORS_ORIGINS` and set `FRONTEND_BASE_URL` to the
   same origin, then redeploy the API so email links point at the right host.
6. Optional: set `AUTH_COOKIE_ENABLED=true` (with `AUTH_COOKIE_SAMESITE=none` for the
   cross-origin Vercel/Render pair) to also issue the JWT as an `HttpOnly` cookie; leave it
   disabled while the frontend uses bearer tokens and there is no CSRF token.

## 7. CI gates

`.github/workflows/ci.yml` runs on every push and pull request:

- **Backend:** Ruff lint and format check, Black check, pytest against a PostgreSQL 16 service
  container (including concurrency tests for the quota and overlap rules).
- **Frontend:** ESLint, `tsc` type-check, Vitest + Testing Library, Vite production build.
- **E2E:** PostgreSQL 16 service container, migrations + demo seed, local API and Vite dev
  server, Playwright Chromium smoke tests (`frontend/e2e/booking.spec.ts`), report uploaded on
  failure.

`.github/workflows/holiday-refresh.yml` runs daily at 03:20 UTC (and on manual dispatch) to
refresh the next two years of Algerian public holidays from the configured provider. Add the
`PRODUCTION_DATABASE_URL` repository secret (the Neon connection string) to enable it; without
the secret the workflow logs a notice and exits successfully.

A branch should only be merged when all jobs are green.

## 8. Post-deploy verification

Complete this checklist and record the result (date, URL, person) in the sprint report:

- [ ] `GET /health` returns 200 on the API host
- [ ] Manager sign-in works with the bootstrapped account and `/admin` loads the dashboard
- [ ] Customer registration, sign-in and profile update work against the deployed API
- [ ] Room list and availability search load from the public catalogue
- [ ] A booking can be created, appears in the dashboard, can be rescheduled, and can be cancelled
- [ ] A second overlapping booking receives `409 ROOM_ALREADY_BOOKED`
- [ ] A third active reservation receives `409 ACTIVE_RESERVATION_LIMIT`
- [ ] University verification email arrives via Resend and the link confirms the address
      (or the endpoint returns `503` if Resend is intentionally not configured)
- [ ] Manager "Send password reset" emails a link that opens `/reset-password`, sets a new
      password and signs out old sessions (or returns `503` if Resend is not configured)
- [ ] Repeated failed logins return `429` with `Retry-After`; a valid login clears the counter
- [ ] Logout invalidates the token (subsequent `/api/auth/me` returns `401`)
- [ ] Browser console shows no Content Security Policy violations on the deployed build
- [ ] `curl -I <frontend-url>` shows the enforcing `Content-Security-Policy` and other security
      headers
- [ ] The holiday-refresh workflow has `PRODUCTION_DATABASE_URL` set (or has logged its skip
      notice) and a manual run completes

## 9. Rollback and operations

- **Application rollback:** Render keeps previous deploys (redeploy an earlier commit from
  the dashboard); Vercel supports instant rollback to a previous production deployment.
- **Database rollback:** Alembic downgrade scripts exist for the migrations, but prefer a
  forward fix or restore from a Neon branch/backup. Take a Neon branch before risky
  migrations.
- **Migrating schema:** add a migration under `backend/migrations/versions/`, run
  `alembic upgrade head` locally against a fresh database, then deploy. The build step applies
  it automatically on Render.
- **Rotating secrets:** rotate `JWT_SECRET` to invalidate all sessions; rotate
  `RESEND_API_KEY` in Render and Resend together. `MANAGER_PASSWORD` is only read when running
  the seed script and can be removed from the service environment after bootstrap.
- **Logs:** Render service logs and Vercel build logs are the first stop for failures; the
  holiday provider logs a warning and falls back to bundled data instead of failing requests.

## 10. Known gaps before production is complete

- Live deployment has not been verified end to end; the checklist above is the release gate.
- No automated database backup policy is configured beyond Neon's default history.
- Auth throttling (failed logins and registrations) and the optional HttpOnly cookie session are
  implemented in the FastAPI app; rate-limit counters are in-memory per worker, so run a single
  API worker or add a shared store (e.g. Redis) for strict multi-worker limits. Booking creation
  relies on row locks and the database exclusion constraint rather than a rate limiter.
- Cookie mode (`AUTH_COOKIE_ENABLED`) has no CSRF token yet; keep it disabled unless the
  frontend and API share a same-site setup or you add CSRF protection.
- Playwright E2E runs against a freshly seeded database; point it at a disposable environment,
  not production data.
- Demo accounts are blocked in production by `scripts.seed`, but any development database
  promoted to production should still be checked for demo users.
