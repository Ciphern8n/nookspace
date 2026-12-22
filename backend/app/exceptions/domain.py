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
    ) -> None:
        self.message = message
        self.code = code or self.default_code
        self.fields = fields or []
        if status_code is not None:
            self.status_code = status_code
        super().__init__(message)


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
