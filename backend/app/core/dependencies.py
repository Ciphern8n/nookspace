from __future__ import annotations

from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.session import SessionLocal
from app.exceptions.domain import ForbiddenError, UnauthorizedError
from app.models.user import User, UserRole

bearer_scheme = HTTPBearer(auto_error=False, description="JWT access token")


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


DbSession = Annotated[Session, Depends(get_db)]
BearerCredentials = Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)]


def _resolve_user(db: Session, token: str) -> User:
    payload = decode_access_token(token)
    try:
        user_id = int(payload["sub"])
    except (KeyError, TypeError, ValueError) as exc:
        raise UnauthorizedError(
            "Invalid authentication credentials.", code="INVALID_TOKEN"
        ) from exc

    user = db.get(User, user_id)
    if user is None:
        raise UnauthorizedError("Invalid authentication credentials.", code="INVALID_TOKEN")
    if payload.get("ver") != user.token_version:
        raise UnauthorizedError(
            "Your session is no longer valid. Please sign in again.", code="TOKEN_REVOKED"
        )
    if not user.is_active:
        raise ForbiddenError("This account has been disabled.", code="ACCOUNT_DISABLED")
    return user


def get_current_user(credentials: BearerCredentials, db: DbSession) -> User:
    if credentials is None or not credentials.credentials:
        raise UnauthorizedError("Authentication is required.", code="NOT_AUTHENTICATED")
    return _resolve_user(db, credentials.credentials)


def get_current_user_optional(credentials: BearerCredentials, db: DbSession) -> User | None:
    if credentials is None or not credentials.credentials:
        return None
    try:
        return _resolve_user(db, credentials.credentials)
    except (UnauthorizedError, ForbiddenError):
        return None


CurrentUser = Annotated[User, Depends(get_current_user)]
OptionalUser = Annotated[User | None, Depends(get_current_user_optional)]


def require_roles(*roles: str):
    def dependency(current_user: CurrentUser) -> User:
        if current_user.role not in roles:
            raise ForbiddenError(
                "You do not have permission to perform this action.", code="FORBIDDEN"
            )
        return current_user

    return dependency


ManagerUser = Annotated[User, Depends(require_roles(UserRole.MANAGER.value))]
