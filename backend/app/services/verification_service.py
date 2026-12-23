from __future__ import annotations

import hashlib
import math
import secrets
from dataclasses import dataclass
from datetime import timedelta

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dates import now_utc
from app.exceptions.domain import (
    BadRequestError,
    ConflictError,
    ForbiddenError,
    RateLimitError,
    ServiceUnavailableError,
    UnauthorizedError,
)
from app.integrations.resend_client import EmailDeliveryError
from app.models.email_token import UniversityEmailToken
from app.models.user import User
from app.services import auth_service, email_service

VERIFICATION_TOKEN_BYTES = 32
UNIVERSITY_EMAIL_FIELD = "university_email"


@dataclass(frozen=True)
class VerificationRequestResult:
    resend_after_seconds: int
    expires_in_minutes: int


def generate_verification_token() -> str:
    return secrets.token_urlsafe(VERIFICATION_TOKEN_BYTES)


def hash_verification_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _lock_user(db: Session, user_id: int) -> User:
    user = db.scalar(select(User).where(User.id == user_id).with_for_update())
    if user is None:
        raise UnauthorizedError("Invalid authentication credentials.", code="INVALID_TOKEN")
    if not user.is_active:
        raise ForbiddenError("This account has been disabled.", code="ACCOUNT_DISABLED")
    return user


def _university_email_in_use(db: Session, email: str, user_id: int) -> bool:
    return (
        db.scalar(
            select(User.id)
            .where(func.lower(User.university_email) == email, User.id != user_id)
            .limit(1)
        )
        is not None
    )


def _invalidate_unused_tokens(db: Session, user_id: int, used_at) -> None:
    db.execute(
        update(UniversityEmailToken)
        .where(
            UniversityEmailToken.user_id == user_id,
            UniversityEmailToken.used_at.is_(None),
        )
        .values(used_at=used_at)
    )


def _university_email_conflict() -> ConflictError:
    message = "This university email is already linked to another account."
    return ConflictError(
        message,
        code="UNIVERSITY_EMAIL_IN_USE",
        fields=[{"field": UNIVERSITY_EMAIL_FIELD, "message": message}],
    )


def _latest_token(db: Session, user_id: int) -> UniversityEmailToken | None:
    return db.scalar(
        select(UniversityEmailToken)
        .where(UniversityEmailToken.user_id == user_id)
        .order_by(UniversityEmailToken.created_at.desc(), UniversityEmailToken.id.desc())
        .limit(1)
    )


def request_university_verification(db: Session, user: User) -> VerificationRequestResult:
    now = now_utc()
    locked_user = _lock_user(db, user.id)
    email = (
        auth_service.normalize_email(locked_user.university_email)
        if locked_user.university_email
        else ""
    )
    if not email:
        message = "Add a university email address before requesting verification."
        raise ConflictError(
            message,
            code="UNIVERSITY_EMAIL_REQUIRED",
            fields=[{"field": UNIVERSITY_EMAIL_FIELD, "message": message}],
        )
    if locked_user.university_email_verified:
        raise ConflictError(
            "Your university email is already verified.",
            code="UNIVERSITY_EMAIL_ALREADY_VERIFIED",
        )
    if _university_email_in_use(db, email, locked_user.id):
        raise _university_email_conflict()

    cooldown_seconds = settings.university_verification_cooldown_seconds
    latest = _latest_token(db, locked_user.id)
    if latest is not None:
        elapsed = (now - latest.created_at).total_seconds()
        if elapsed < cooldown_seconds:
            retry_after = max(1, math.ceil(cooldown_seconds - elapsed))
            message = (
                f"Please wait {retry_after} seconds before requesting another verification email."
            )
            raise RateLimitError(
                message,
                code="VERIFICATION_RATE_LIMITED",
                retry_after=retry_after,
                fields=[{"field": "cooldown", "message": message}],
            )

    ttl_minutes = settings.university_verification_token_ttl_minutes
    raw_token = generate_verification_token()
    token = UniversityEmailToken(
        user_id=locked_user.id,
        email=email,
        token_hash=hash_verification_token(raw_token),
        expires_at=now + timedelta(minutes=ttl_minutes),
        created_at=now,
    )
    _invalidate_unused_tokens(db, locked_user.id, now)
    db.add(token)
    try:
        email_service.send_university_verification_email(
            to_email=email,
            full_name=locked_user.full_name,
            raw_token=raw_token,
            expires_minutes=ttl_minutes,
        )
        db.commit()
    except EmailDeliveryError as exc:
        db.rollback()
        raise ServiceUnavailableError(
            "We couldn't send the verification email right now. Please try again shortly.",
            code="EMAIL_DELIVERY_UNAVAILABLE",
        ) from exc
    except Exception:
        db.rollback()
        raise

    return VerificationRequestResult(
        resend_after_seconds=cooldown_seconds,
        expires_in_minutes=ttl_minutes,
    )


def confirm_university_email(db: Session, user: User, raw_token: str) -> User:
    now = now_utc()
    locked_user = _lock_user(db, user.id)
    token_hash = hash_verification_token(raw_token)
    token = db.scalar(
        select(UniversityEmailToken)
        .where(
            UniversityEmailToken.token_hash == token_hash,
            UniversityEmailToken.user_id == locked_user.id,
        )
        .with_for_update()
    )
    if token is None:
        raise BadRequestError(
            "This verification link is invalid.", code="INVALID_VERIFICATION_TOKEN"
        )
    if token.used_at is not None:
        raise ConflictError(
            "This verification link has already been used.",
            code="VERIFICATION_TOKEN_USED",
        )

    email = (
        auth_service.normalize_email(locked_user.university_email)
        if locked_user.university_email
        else ""
    )
    if not email or auth_service.normalize_email(token.email) != email:
        raise BadRequestError(
            "This verification link is no longer valid. Request a new one.",
            code="INVALID_VERIFICATION_TOKEN",
        )
    if token.expires_at <= now:
        raise BadRequestError(
            "This verification link has expired. Request a new one.",
            code="VERIFICATION_TOKEN_EXPIRED",
        )
    if _university_email_in_use(db, email, locked_user.id):
        raise _university_email_conflict()

    try:
        token.used_at = now
        _invalidate_unused_tokens(db, locked_user.id, now)
        locked_user.university_email = email
        locked_user.university_email_verified = True
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        constraint_name = getattr(getattr(exc.orig, "diag", None), "constraint_name", "") or ""
        if "verified_university_email" in constraint_name:
            raise _university_email_conflict() from exc
        raise

    db.refresh(locked_user)
    return locked_user
