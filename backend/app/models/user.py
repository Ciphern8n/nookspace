from __future__ import annotations

from datetime import datetime
from enum import StrEnum
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, DateTime, Index, Integer, String, func, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

if TYPE_CHECKING:
    from app.models.email_token import UniversityEmailToken
    from app.models.reservation import Reservation


class UserRole(StrEnum):
    CUSTOMER = "CUSTOMER"
    MANAGER = "MANAGER"


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('CUSTOMER', 'MANAGER')", name="role_valid"),
        Index(
            "uq_users_verified_university_email_lower",
            text("lower(university_email)"),
            unique=True,
            postgresql_where=text(
                "university_email_verified = true AND university_email IS NOT NULL"
            ),
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), nullable=False, unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(
        String(16), nullable=False, default=UserRole.CUSTOMER.value, server_default="CUSTOMER"
    )
    university_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    university_email_verified: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    is_active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=True, server_default=text("true")
    )
    token_version: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now()
    )

    reservations: Mapped[list[Reservation]] = relationship(back_populates="user")
    email_tokens: Mapped[list[UniversityEmailToken]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
