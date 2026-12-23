"""verified university email uniqueness

Revision ID: 9c2d6f4a1b8e
Revises: e8e7b207555d
Create Date: 2026-12-23 00:30:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "9c2d6f4a1b8e"
down_revision: str | None = "e8e7b207555d"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # The partial functional index makes verified ownership of an address unique
    # even when two accounts race through confirmation at the same time.
    op.execute("""
        CREATE UNIQUE INDEX uq_users_verified_university_email_lower
        ON users (lower(university_email))
        WHERE university_email_verified = true AND university_email IS NOT NULL
        """)


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS uq_users_verified_university_email_lower")
