from __future__ import annotations

from fastapi import APIRouter, status

from app.core.dependencies import CurrentUser, DbSession
from app.models.user import User
from app.schemas.auth import LoginRequest, RegisterRequest, TokenResponse, UserRead
from app.schemas.common import MessageResponse
from app.services import auth_service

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
