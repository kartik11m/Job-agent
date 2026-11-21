"""0007 - User Settings and AI Engine Configuration Schema

Creates:
  - user_settings

Revision ID: 0007
Revises: 0006
Create Date: 2025-01-01 00:00:00
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "user_settings",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("ai_provider", sa.String(50), nullable=False, server_default="mock"),
        sa.Column("ollama_base_url", sa.String(255), nullable=False, server_default="http://localhost:11434"),
        sa.Column("ollama_model", sa.String(100), nullable=False, server_default="llama3.2"),
        sa.Column("gemini_api_key", sa.String(255), nullable=True),
        sa.Column("gemini_model", sa.String(100), nullable=False, server_default="gemini-1.5-flash"),
        sa.Column("auto_apply", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("max_daily_applications", sa.Integer(), nullable=False, server_default="10"),
        sa.Column("minimum_match_score", sa.Integer(), nullable=False, server_default="75"),
        sa.Column("notify_email", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("notify_in_app", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("webhook_url", sa.String(500), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
    )
    op.create_index("ix_user_settings_user_id", "user_settings", ["user_id"])


def downgrade() -> None:
    op.drop_table("user_settings")
