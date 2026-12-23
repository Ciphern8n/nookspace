from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_password, verify_password
from app.exceptions.domain import ConflictError, ForbiddenError, UnauthorizedError
from app.models.user import User, UserRole
from app.schemas.auth import LoginRequest, RegisterRequest, UserUpdate

_DUMMY_PASSWORD_HASH = hash_password("nookspace-dummy-password-used-for-timing")


def normalize_email(email: str) -> str:
    return email.strip().lower()


def _token_for(user: User) -> tuple[str, int]:
    return create_access_token(user_id=user.id, role=user.role, token_version=user.token_version)


def register_user(db: Session, payload: RegisterRequest) -> tuple[User, str, int]:
    email = normalize_email(str(payload.email))
    existing = db.scalar(select(User.id).where(func.lower(User.email) == email))
    if existing is not None:
        raise ConflictError(
            "An account with this email already exists.",
            code="EMAIL_ALREADY_REGISTERED",
            fields=[{"field": "email", "message": "An account with this email already exists."}],
        )

    user = User(
        full_name=payload.full_name,
        email=email,
        password_hash=hash_password(payload.password),
        role=UserRole.CUSTOMER.value,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError(
            "An account with this email already exists.",
            code="EMAIL_ALREADY_REGISTERED",
            fields=[{"field": "email", "message": "An account with this email already exists."}],
        ) from exc
    db.refresh(user)
    token, expires_in = _token_for(user)
    return user, token, expires_in


def login_user(db: Session, payload: LoginRequest) -> tuple[User, str, int]:
    email = normalize_email(str(payload.email))
    user = db.scalar(select(User).where(func.lower(User.email) == email))
    if user is None:
        verify_password(payload.password, _DUMMY_PASSWORD_HASH)
        raise UnauthorizedError("Invalid email or password.", code="INVALID_CREDENTIALS")
    if not verify_password(payload.password, user.password_hash):
        raise UnauthorizedError("Invalid email or password.", code="INVALID_CREDENTIALS")
    if not user.is_active:
        raise ForbiddenError("This account has been disabled.", code="ACCOUNT_DISABLED")
    token, expires_in = _token_for(user)
    return user, token, expires_in


def logout_user(db: Session, user: User) -> None:
    user.token_version += 1
    db.commit()


def update_profile(db: Session, user: User, payload: UserUpdate) -> User:
    fields_set = payload.model_fields_set

    if payload.full_name is not None:
        user.full_name = payload.full_name

    if payload.email is not None:
        email = normalize_email(str(payload.email))
        if email != user.email:
            existing = db.scalar(
                select(User.id).where(func.lower(User.email) == email, User.id != user.id)
            )
            if existing is not None:
                raise ConflictError(
                    "An account with this email already exists.",
                    code="EMAIL_ALREADY_REGISTERED",
                    fields=[
                        {"field": "email", "message": "An account with this email already exists."}
                    ],
                )
            user.email = email

    if "university_email" in fields_set:
        new_university_email = (
            normalize_email(str(payload.university_email))
            if payload.university_email is not None
            else None
        )
        if new_university_email != user.university_email:
            if new_university_email is not None:
                existing_university = db.scalar(
                    select(User.id).where(
                        func.lower(User.university_email) == new_university_email,
                        User.id != user.id,
                    )
                )
                if existing_university is not None:
                    raise ConflictError(
                        "This university email is already linked to another account.",
                        code="UNIVERSITY_EMAIL_IN_USE",
                        fields=[
                            {
                                "field": "university_email",
                                "message": (
                                    "This university email is already linked to another account."
                                ),
                            }
                        ],
                    )
            user.university_email = new_university_email
            user.university_email_verified = False
            user.email_tokens.clear()

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        constraint_name = getattr(getattr(exc.orig, "diag", None), "constraint_name", "") or ""
        if "verified_university_email" in constraint_name:
            raise ConflictError(
                "This university email is already linked to another account.",
                code="UNIVERSITY_EMAIL_IN_USE",
                fields=[
                    {
                        "field": "university_email",
                        "message": "This university email is already linked to another account.",
                    }
                ],
            ) from exc
        raise ConflictError(
            "An account with this email already exists.",
            code="EMAIL_ALREADY_REGISTERED",
            fields=[{"field": "email", "message": "An account with this email already exists."}],
        ) from exc
    db.refresh(user)
    return user
