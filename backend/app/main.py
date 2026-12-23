from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import admin, auth, health, holidays, reservations, rooms, users
from app.core.config import settings
from app.exceptions.handlers import register_exception_handlers

OPENAPI_TAGS = [
    {"name": "Health", "description": "Service and database health."},
    {
        "name": "Authentication",
        "description": ("Customer registration, login, logout, and university email verification."),
    },
    {"name": "Users", "description": "Profile management."},
    {"name": "Rooms", "description": "Workspace catalogue and availability search."},
    {"name": "Holidays", "description": "Public holiday calendar for customers."},
    {"name": "Reservations", "description": "Quotes, booking, and cancellation."},
    {"name": "Administration", "description": "Manager-only management endpoints."},
]

app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description=(
        "REST API for NookSpace, a coworking and study-room reservation platform. "
        "Conventions: JSON request and response bodies, ISO-8601 dates and times, "
        "JWT bearer authentication, and a consistent error envelope."
    ),
    openapi_tags=OPENAPI_TAGS,
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-Room-Delete-Result"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if not request.url.path.startswith(("/docs", "/redoc", "/openapi.json")):
        response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
    if settings.is_production:
        response.headers["Strict-Transport-Security"] = "max-age=63072000"
    return response


register_exception_handlers(app)


@app.get("/", tags=["Health"], include_in_schema=False)
def service_info() -> dict[str, str]:
    return {
        "service": settings.app_name,
        "version": "0.1.0",
        "docs": "/docs",
        "health": "/health",
    }


app.include_router(health.router)
app.include_router(auth.router, prefix="/api")
app.include_router(users.router, prefix="/api")
app.include_router(rooms.router, prefix="/api")
app.include_router(holidays.router, prefix="/api")
app.include_router(reservations.router, prefix="/api")
app.include_router(admin.router, prefix="/api")
