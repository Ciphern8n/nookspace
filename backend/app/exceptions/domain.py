from __future__ import annotations

from typing import Any


class AppError(Exception):
    """Base class for expected application errors that map to HTTP responses."""

    status_code = 400
    default_code = "BAD_REQUEST"

    def __init__(
        self,
        message: str,
        *,
        code: str | None = None,
        fields: list[dict[str, Any]] | None = None,
        status_code: int | None = None,
        headers: dict[str, str] | None = None,
    ) -> None:
        self.message = message
        self.code = code or self.default_code
        self.fields = fields or []
        self.headers = headers or {}
        if status_code is not None:
            self.status_code = status_code
        super().__init__(message)


class BadRequestError(AppError):
    status_code = 400
    default_code = "BAD_REQUEST"


class UnauthorizedError(AppError):
    status_code = 401
    default_code = "NOT_AUTHENTICATED"


class ForbiddenError(AppError):
    status_code = 403
    default_code = "FORBIDDEN"


class NotFoundError(AppError):
    status_code = 404
    default_code = "NOT_FOUND"


class ConflictError(AppError):
    status_code = 409
    default_code = "CONFLICT"


class ValidationAppError(AppError):
    status_code = 422
    default_code = "VALIDATION_ERROR"


class RateLimitError(AppError):
    status_code = 429
    default_code = "TOO_MANY_REQUESTS"

    def __init__(
        self,
        message: str,
        *,
        retry_after: int,
        code: str | None = None,
        fields: list[dict[str, Any]] | None = None,
    ) -> None:
        super().__init__(
            message,
            code=code,
            fields=fields,
            headers={"Retry-After": str(max(1, retry_after))},
        )


class ServiceUnavailableError(AppError):
    status_code = 503
    default_code = "SERVICE_UNAVAILABLE"
