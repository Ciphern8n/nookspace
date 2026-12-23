from __future__ import annotations

import hashlib
import secrets
from dataclasses import dataclass
from datetime import timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dates import now_utc
from app.core.security import hash_password
from app.exceptions.domain import (
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
    ServiceUnavailableError,
)
from app.integrations.resend_client import EmailDeliveryError
from app.models.password_reset_token import PasswordResetToken
from app.models.user import User
from app.services import email_service

PASSWORD_RESET_TOKEN_BYTES = 32


@dataclass(frozen=True)
class PasswordResetRequestResult:
    expires_in_minutes: int


def generate_reset_token() -> str:
    return secrets.token_urlsafe(PASSWORD_RESET_TOKEN_BYTES)


def hash_reset_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _invalidate_unused_tokens(db: Session, user_id: int, used_at) -> None:
    db.execute(
        update(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user_id,
            PasswordResetToken.used_at.is_(None),
        )
        .values(used_at=used_at)
    )


def request_password_reset(db: Session, user_id: int) -> PasswordResetRequestResult:
    """Create a single-use reset link for an account and email it.

    Managers only trigger the email; the raw token is never returned, stored, or
    shown to the manager, so they never see or set the account's password.
    """
    now = now_utc()
    try:
        target = db.scalar(select(User).where(User.id == user_id).with_for_update())
        if target is None:
            raise NotFoundError("Account not found.", code="USER_NOT_FOUND")
        if not target.is_active:
            raise ConflictError(
                "This account is disabled. Re-enable it before sending a password reset.",
                code="ACCOUNT_DISABLED",
            )

        ttl_minutes = settings.password_reset_token_ttl_minutes
        raw_token = generate_reset_token()
        _invalidate_unused_tokens(db, target.id, now)
        db.add(
            PasswordResetToken(
                user_id=target.id,
                token_hash=hash_reset_token(raw_token),
                expires_at=now + timedelta(minutes=ttl_minutes),
                created_at=now,
            )
        )
        email_service.send_password_reset_email(
            to_email=target.email,
            full_name=target.full_name,
            raw_token=raw_token,
            expires_minutes=ttl_minutes,
        )
        db.commit()
    except EmailDeliveryError as exc:
        db.rollback()
        raise ServiceUnavailableError(
            "We couldn't send the password reset email right now. Please try again shortly.",
            code="EMAIL_DELIVERY_UNAVAILABLE",
        ) from exc
    except Exception:
        db.rollback()
        raise

    return PasswordResetRequestResult(expires_in_minutes=ttl_minutes)


def confirm_password_reset(db: Session, raw_token: str, new_password: str) -> None:
    now = now_utc()
    try:
        token = db.scalar(
            select(PasswordResetToken)
            .where(PasswordResetToken.token_hash == hash_reset_token(raw_token))
            .with_for_update()
        )
        if token is None:
            raise BadRequestError(
                "This password reset link is invalid.", code="INVALID_RESET_TOKEN"
            )
        if token.used_at is not None:
            raise ConflictError(
                "This password reset link has already been used.", code="RESET_TOKEN_USED"
            )
        if token.expires_at <= now:
            raise BadRequestError(
                "This password reset link has expired. Ask a manager for a new one.",
                code="RESET_TOKEN_EXPIRED",
            )

        user = db.scalar(select(User).where(User.id == token.user_id).with_for_update())
        if user is None:
            raise BadRequestError(
                "This password reset link is invalid.", code="INVALID_RESET_TOKEN"
            )
        if not user.is_active:
            raise ForbiddenError("This account has been disabled.", code="ACCOUNT_DISABLED")

        _invalidate_unused_tokens(db, user.id, now)
        user.password_hash = hash_password(new_password)
        # Revoke every existing session so a stolen token or old session cannot
        # keep using the account after its password changed.
        user.token_version += 1
        db.commit()
    except Exception:
        db.rollback()
        raise
