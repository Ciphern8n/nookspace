from __future__ import annotations

from fastapi import APIRouter, Request, Response, status

from app.core.config import settings
from app.core.dependencies import CurrentUser, DbSession
from app.core.rate_limit import auth_rate_limiter, client_ip
from app.exceptions.domain import RateLimitError, UnauthorizedError
from app.models.user import User
from app.schemas.auth import (
    LoginRequest,
    PasswordResetConfirmRequest,
    RegisterRequest,
    TokenResponse,
    UniversityVerificationConfirmRequest,
    UniversityVerificationRequestRead,
    UserRead,
)
from app.schemas.common import MessageResponse
from app.services import auth_service, password_reset_service, verification_service

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _token_response(user: User, token: str, expires_in: int) -> TokenResponse:
    return TokenResponse(
        access_token=token,
        expires_in=expires_in,
        user=UserRead.model_validate(user),
    )


def _set_session_cookie(response: Response, token: str, expires_in: int) -> None:
    if not settings.auth_cookie_enabled:
        return
    response.set_cookie(
        key=settings.auth_cookie_name,
        value=token,
        max_age=expires_in,
        httponly=True,
        secure=settings.cookie_secure_effective,
        samesite=settings.auth_cookie_samesite,  # type: ignore[arg-type]
        path="/",
    )


def _clear_session_cookie(response: Response) -> None:
    if not settings.auth_cookie_enabled:
        return
    response.delete_cookie(key=settings.auth_cookie_name, path="/")


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a customer account",
    description="Creates a CUSTOMER account, hashes the password with Argon2id, and returns a JWT.",
    responses={429: {"description": "Too many registration attempts from this address."}},
)
def register(
    payload: RegisterRequest, request: Request, response: Response, db: DbSession
) -> TokenResponse:
    rate_key = f"register:{client_ip(request)}"
    retry_after = auth_rate_limiter.retry_after(
        rate_key,
        limit=settings.auth_register_max_attempts,
        window_seconds=settings.auth_register_window_seconds,
    )
    if retry_after is not None:
        message = f"Too many registration attempts. Try again in {retry_after} seconds."
        raise RateLimitError(message, code="REGISTER_RATE_LIMITED", retry_after=retry_after)
    auth_rate_limiter.record(rate_key, window_seconds=settings.auth_register_window_seconds)

    user, token, expires_in = auth_service.register_user(db, payload)
    _set_session_cookie(response, token, expires_in)
    return _token_response(user, token, expires_in)


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Sign in",
    description=(
        "Validates email and password and returns a bearer JWT. Repeated failed attempts "
        "for the same email and client address are throttled with 429 and Retry-After. "
        "When AUTH_COOKIE_ENABLED is set, the JWT is also issued as an HttpOnly cookie."
    ),
    responses={429: {"description": "Too many failed sign-in attempts."}},
)
def login(
    payload: LoginRequest, request: Request, response: Response, db: DbSession
) -> TokenResponse:
    email = auth_service.normalize_email(str(payload.email))
    rate_key = f"login:{client_ip(request)}:{email}"
    retry_after = auth_rate_limiter.retry_after(
        rate_key,
        limit=settings.auth_login_max_failures,
        window_seconds=settings.auth_login_window_seconds,
    )
    if retry_after is not None:
        message = f"Too many failed sign-in attempts. Try again in {retry_after} seconds."
        raise RateLimitError(
            message,
            code="LOGIN_RATE_LIMITED",
            retry_after=retry_after,
            fields=[{"field": "password", "message": message}],
        )
    try:
        user, token, expires_in = auth_service.login_user(db, payload)
    except UnauthorizedError:
        auth_rate_limiter.record(rate_key, window_seconds=settings.auth_login_window_seconds)
        raise
    auth_rate_limiter.reset(rate_key)
    _set_session_cookie(response, token, expires_in)
    return _token_response(user, token, expires_in)


@router.post(
    "/logout",
    response_model=MessageResponse,
    summary="Sign out",
    description=(
        "Revokes all existing tokens for the signed-in account and clears the session cookie."
    ),
)
def logout(current_user: CurrentUser, response: Response, db: DbSession) -> MessageResponse:
    auth_service.logout_user(db, current_user)
    _clear_session_cookie(response)
    return MessageResponse(message="Signed out successfully.")


@router.post(
    "/reset-password",
    response_model=MessageResponse,
    summary="Complete a password reset",
    description=(
        "Consumes a single-use password reset token issued by a manager and sets the new "
        "password. The token must be unexpired and unused; a successful reset revokes all "
        "existing sessions for the account."
    ),
    responses={
        400: {"description": "The reset token is invalid or expired."},
        403: {"description": "The account is disabled."},
        409: {"description": "The reset token was already used."},
    },
)
def reset_password(
    payload: PasswordResetConfirmRequest, response: Response, db: DbSession
) -> MessageResponse:
    password_reset_service.confirm_password_reset(db, payload.token, payload.new_password)
    _clear_session_cookie(response)
    return MessageResponse(message="Password updated. Sign in with your new password.")


@router.get(
    "/me",
    response_model=UserRead,
    summary="Get the current account",
)
def me(current_user: CurrentUser) -> UserRead:
    return UserRead.model_validate(current_user)


@router.post(
    "/request-university-verification",
    response_model=UniversityVerificationRequestRead,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Request a university email verification link",
    description=(
        "Sends a single-use verification link to the signed-in account's saved university "
        "email through Resend. The raw token is never returned or stored; only its SHA-256 "
        "hash is persisted. Returns 409 when no university email is saved, the email is "
        "already verified, or it belongs to another account. Requests are limited by a "
        "per-account cooldown and return 429 with a Retry-After header while it is active. "
        "Returns 503 instead of a false success when Resend is not configured or delivery fails."
    ),
    responses={
        401: {"description": "Authentication is required."},
        409: {"description": "Verification cannot be requested for this account."},
        429: {"description": "A verification email was requested too recently."},
        503: {"description": "Email delivery is unavailable."},
    },
)
def request_university_verification(
    current_user: CurrentUser, db: DbSession, response: Response
) -> UniversityVerificationRequestRead:
    result = verification_service.request_university_verification(db, current_user)
    response.headers["Cache-Control"] = "no-store"
    return UniversityVerificationRequestRead(
        message="Verification email sent. Check your university inbox.",
        resend_after_seconds=result.resend_after_seconds,
        expires_in_minutes=result.expires_in_minutes,
    )


@router.post(
    "/verify-university-email",
    response_model=UserRead,
    summary="Confirm a university email verification link",
    description=(
        "Confirms the single-use token sent to the signed-in account's saved university "
        "email. Tokens are bound to both the account and the saved address, expire after the "
        "configured lifetime, and are rejected when invalid, expired, already used, or issued "
        "for another account or a previous university email. On success the account's "
        "university email becomes verified and the backend applies the 30% student discount "
        "to eligible quotes and reservations."
    ),
    responses={
        400: {"description": "The verification token is invalid or expired."},
        401: {"description": "Authentication is required."},
        409: {"description": "The token was already used or the email belongs to another account."},
    },
)
def verify_university_email(
    payload: UniversityVerificationConfirmRequest,
    current_user: CurrentUser,
    db: DbSession,
    response: Response,
) -> UserRead:
    user = verification_service.confirm_university_email(db, current_user, payload.token)
    response.headers["Cache-Control"] = "no-store"
    return UserRead.model_validate(user)
