# Deployment Diagram

The topology below is the target production deployment defined by `frontend/vercel.json`,
`render.yaml` and the Neon database. The configuration is committed and tested locally; the
live deployment still has to be verified end to end (see [`../DEPLOYMENT.md`](../DEPLOYMENT.md)).

```mermaid
flowchart TB
    User(["User browser"])

    subgraph Vercel["Vercel — frontend hosting"]
        direction TB
        CDN["Static CDN<br/>React 19 + Vite build"]
        SPA["SPA bundle<br/>React Router, SWR, Zustand<br/>Tailwind CSS design tokens"]
        CFG["vercel.json<br/>SPA rewrite to /index.html<br/>security headers + CSP report-only"]
        CDN --> CFG --> SPA
    end

    subgraph Render["Render — backend hosting (free plan, Frankfurt)"]
        direction TB
        Build["Build command<br/>pip install -r requirements.txt<br/>alembic upgrade head"]
        API["FastAPI + Uvicorn<br/>/api/* and /health<br/>SQLAlchemy 2.x + psycopg 3"]
        Build --> API
    end

    subgraph Neon["Neon — managed PostgreSQL"]
        PG[("PostgreSQL database<br/>public schema, btree_gist<br/>exclusion constraint on reservations")]
    end

    subgraph OpenAI["External services"]
        Resend["Resend API<br/>university verification email"]
        Nager["Nager.Date API<br/>Algerian public holidays<br/>(bundled fallback dataset)"]
    end

    subgraph GitHub["GitHub Actions — CI"]
        CI["backend: ruff, black --check, pytest<br/>frontend: eslint, tsc, vite build"]
    end

    User -->|"HTTPS"| CDN
    SPA -->|"HTTPS JSON<br/>Bearer JWT via VITE_API_URL"| API
    API -->|"psycopg 3, TLS, pooled<br/>DATABASE_URL"| PG
    API -.->|"HTTPS, 2.5 s timeout<br/>RESEND_API_KEY"| Resend
    API -.->|"HTTPS, optional<br/>HOLIDAY_PROVIDER_URL"| Nager
    Build -->|"alembic upgrade head"| PG
    CI -.->|"deploy checks"| Vercel
    CI -.->|"deploy checks"| Render
```

## Node responsibilities

| Node | Responsibility | Configuration |
| --- | --- | --- |
| Vercel | Serves the Vite SPA, rewrites client routes to `index.html`, sets security headers and a report-only CSP | `frontend/vercel.json`, root directory `frontend`, build `npm run build`, output `dist` |
| Render | Runs migrations during build, then serves FastAPI with Uvicorn on `$PORT`; health check at `/health` | `render.yaml` (`rootDir: backend`, plan `free`, region `frankfurt`) |
| Neon PostgreSQL | Stores all domain data and enforces constraints, including the overlap exclusion constraint | `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` for migrations |
| Resend | Delivers university verification links; missing configuration returns `503` rather than a false success | `RESEND_API_KEY`, `EMAIL_FROM` |
| Nager.Date | Supplies holiday dates for manager calendar refresh; failures fall back to `backend/app/integrations/data/jours_feries_dz.json` | `HOLIDAY_PROVIDER_URL`, timeout and cache settings |
| GitHub Actions | Runs backend and frontend checks against a PostgreSQL 16 service container before merge | `.github/workflows/ci.yml` |

## Runtime communication

- The browser never talks to PostgreSQL or Resend directly; it only calls the API base URL
  configured at build time through `VITE_API_URL`.
- The API requires CORS origins to include the deployed frontend URL (`CORS_ORIGINS`) and uses
  `FRONTEND_BASE_URL` when composing verification links.
- JWT access tokens are signed with `JWT_SECRET`; `token_version` invalidation happens in the
  database on logout, password change and email change.
- Database migrations run with `alembic upgrade head` during the Render build step; the
  application never creates tables at import time.
