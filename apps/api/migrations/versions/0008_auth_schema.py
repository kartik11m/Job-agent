"""0008_auth_schema.py — Add authentication columns to users table.

Adds:
  - password_hash       : bcrypt hash for email/password auth
  - is_email_verified   : flag for email verification flow
  - last_login_at       : timestamp of most recent successful login
  - refresh_token_hash  : rotated refresh token (hashed)

Revision ID: 0008
Revises: 0007
"""

from alembic import op
import sqlalchemy as sa


revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("password_hash", sa.String(255), nullable=True),
    )
    op.add_column(
        "users",
        sa.Column(
            "is_email_verified",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )
    op.add_column(
        "users",
        sa.Column(
            "last_login_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
    )
    op.add_column(
        "users",
        sa.Column("refresh_token_hash", sa.String(255), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("users", "refresh_token_hash")
    op.drop_column("users", "last_login_at")
    op.drop_column("users", "is_email_verified")
    op.drop_column("users", "password_hash")
