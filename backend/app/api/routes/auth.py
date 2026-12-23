from __future__ import annotations

from fastapi import APIRouter, Response, status

from app.core.dependencies import CurrentUser, DbSession
from app.models.user import User
from app.schemas.auth import (
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    UniversityVerificationConfirmRequest,
    UniversityVerificationRequestRead,
    UserRead,
)
from app.schemas.common import MessageResponse
from app.services import auth_service, verification_service

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _token_response(user: User, token: str, expires_in: int) -> TokenResponse:
    return TokenResponse(
        access_token=token,
        expires_in=expires_in,
        user=UserRead.model_validate(user),
    )


@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a customer account",
    description="Creates a CUSTOMER account, hashes the password with Argon2id, and returns a JWT.",
)
def register(payload: RegisterRequest, db: DbSession) -> TokenResponse:
    user, token, expires_in = auth_service.register_user(db, payload)
    return _token_response(user, token, expires_in)


@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Sign in",
    description="Validates email and password and returns a bearer JWT.",
)
def login(payload: LoginRequest, db: DbSession) -> TokenResponse:
    user, token, expires_in = auth_service.login_user(db, payload)
    return _token_response(user, token, expires_in)


@router.post(
    "/logout",
    response_model=MessageResponse,
    summary="Sign out",
    description="Revokes all existing tokens for the signed-in account.",
)
def logout(current_user: CurrentUser, db: DbSession) -> MessageResponse:
    auth_service.logout_user(db, current_user)
    return MessageResponse(message="Signed out successfully.")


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
