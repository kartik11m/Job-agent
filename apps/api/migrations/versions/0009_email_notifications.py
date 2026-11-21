"""0009_email_notifications.py — Add email notification settings.

Adds:
  - notify_email_address : optional override recipient email address
  - email_backend        : "mock" (default, free/offline), "smtp", or "resend"

Revision ID: 0009
Revises: 0008
"""

from alembic import op
import sqlalchemy as sa


revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "user_settings",
        sa.Column("notify_email_address", sa.String(255), nullable=True),
    )
    op.add_column(
        "user_settings",
        sa.Column(
            "email_backend",
            sa.String(50),
            nullable=False,
            server_default=sa.text("'mock'"),
        ),
    )


def downgrade() -> None:
    op.drop_column("user_settings", "email_backend")
    op.drop_column("user_settings", "notify_email_address")
