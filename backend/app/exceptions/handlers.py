from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.exceptions.domain import AppError

logger = logging.getLogger("nookspace.errors")

_STATUS_CODES = {
    400: "BAD_REQUEST",
    401: "NOT_AUTHENTICATED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    409: "CONFLICT",
    422: "VALIDATION_ERROR",
    429: "TOO_MANY_REQUESTS",
    503: "SERVICE_UNAVAILABLE",
}


def error_response(
    status_code: int,
    code: str,
    message: str,
    fields: list[dict] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error": {"code": code, "message": message, "fields": fields or []}},
        headers=headers,
    )


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def handle_app_error(_: Request, exc: AppError) -> JSONResponse:
        return error_response(exc.status_code, exc.code, exc.message, exc.fields, exc.headers)

    @app.exception_handler(RequestValidationError)
    async def handle_validation_error(_: Request, exc: RequestValidationError) -> JSONResponse:
        fields = []
        for error in exc.errors():
            location = [
                str(part) for part in error.get("loc", []) if part not in ("body", "query", "path")
            ]
            fields.append(
                {
                    "field": ".".join(location) if location else "request",
                    "message": error.get("msg", "Invalid value"),
                }
            )
        return error_response(422, "VALIDATION_ERROR", "The request contains invalid data.", fields)

    @app.exception_handler(StarletteHTTPException)
    async def handle_http_exception(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        if isinstance(exc.detail, dict):
            code = str(exc.detail.get("code", _STATUS_CODES.get(exc.status_code, "HTTP_ERROR")))
            message = str(exc.detail.get("message", "Request failed."))
            fields = exc.detail.get("fields")
        else:
            code = _STATUS_CODES.get(exc.status_code, "HTTP_ERROR")
            message = str(exc.detail) if exc.detail else "Request failed."
            fields = None
        return error_response(exc.status_code, code, message, fields)

    @app.exception_handler(Exception)
    async def handle_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled error while processing %s %s", request.method, request.url.path)
        return error_response(
            500, "INTERNAL_SERVER_ERROR", "An unexpected error occurred. Please try again."
        )
