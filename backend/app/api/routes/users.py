from __future__ import annotations

from fastapi import APIRouter

from app.core.dependencies import CurrentUser, DbSession
from app.schemas.auth import UserRead, UserUpdate
from app.services import auth_service

router = APIRouter(prefix="/users", tags=["Users"])


@router.get("/me", response_model=UserRead, summary="Get the current profile")
def get_my_profile(current_user: CurrentUser) -> UserRead:
    return UserRead.model_validate(current_user)


@router.patch(
    "/me",
    response_model=UserRead,
    summary="Update the current profile",
    description=(
        "Updates the full name, email, or university email. Changing the university "
        "email resets its verification status."
    ),
)
def update_my_profile(payload: UserUpdate, current_user: CurrentUser, db: DbSession) -> UserRead:
    user = auth_service.update_profile(db, current_user, payload)
    return UserRead.model_validate(user)
