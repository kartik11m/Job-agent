"""0004 - Application State Machine

Creates:
  - applications
  - application_answers
  - action_required_items

Revision ID: 0004
Revises: 0003
Create Date: 2025-01-01 00:00:00
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID, JSONB

revision = "0004"
down_revision = "0003_job_discovery_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # ── applications ─────────────────────────────────────────────────────────
    op.create_table(
        "applications",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("job_listing_id", UUID(as_uuid=True), sa.ForeignKey("job_listings.id", ondelete="CASCADE"), nullable=False),
        sa.Column("resume_id", UUID(as_uuid=True), sa.ForeignKey("resumes.id", ondelete="SET NULL"), nullable=True),
        # Status lifecycle:
        # prepared → pending_approval → submitting → submitted
        #                             ↘ failed
        #                             ↘ cancelled
        # manual_required: platform needs user to apply via browser
        sa.Column(
            "status",
            sa.String(32),
            nullable=False,
            server_default="prepared",
        ),
        # How this application is/will be submitted
        # automated | manual_link | api_submit | unsupported
        sa.Column("application_mode", sa.String(32), nullable=False, server_default="manual_link"),
        # Prevents duplicate submissions across retries
        sa.Column("idempotency_key", sa.String(128), nullable=True, unique=True),
        sa.Column("match_score", sa.Integer(), nullable=True),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("failure_reason", sa.Text(), nullable=True),
        sa.Column("platform_application_id", sa.String(256), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), onupdate=sa.text("NOW()"), nullable=False),
    )
    op.create_index("ix_applications_user_id", "applications", ["user_id"])
    op.create_index("ix_applications_job_listing_id", "applications", ["job_listing_id"])
    op.create_index("ix_applications_status", "applications", ["status"])

    # ── application_answers ───────────────────────────────────────────────────
    op.create_table(
        "application_answers",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("application_id", UUID(as_uuid=True), sa.ForeignKey("applications.id", ondelete="CASCADE"), nullable=False),
        sa.Column("question_text", sa.Text(), nullable=False),
        # SHA-256 of lowercased, stripped question for deduplication
        sa.Column("question_hash", sa.String(64), nullable=False),
        sa.Column("answer_text", sa.Text(), nullable=True),
        # ai_draft | user_provided | profile_field | pre_approved
        sa.Column("answer_source", sa.String(32), nullable=False, server_default="ai_draft"),
        # Whether this answer must be reviewed by the user before submission
        sa.Column("requires_confirmation", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("approved", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
    )
    op.create_index("ix_app_answers_application_id", "application_answers", ["application_id"])
    op.create_index("ix_app_answers_question_hash", "application_answers", ["question_hash"])

    # ── action_required_items ─────────────────────────────────────────────────
    op.create_table(
        "action_required_items",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("application_id", UUID(as_uuid=True), sa.ForeignKey("applications.id", ondelete="CASCADE"), nullable=True),
        # Type of required action:
        # missing_profile_field | unanswered_question | manual_apply | document_required
        sa.Column("type", sa.String(64), nullable=False),
        sa.Column("title", sa.String(512), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        # JSON schema for what input the user needs to supply
        sa.Column("required_input_schema", JSONB(), nullable=True),
        # resolved | pending | dismissed
        sa.Column("status", sa.String(32), nullable=False, server_default="pending"),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("resolved_input", JSONB(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
    )
    op.create_index("ix_action_required_user_id", "action_required_items", ["user_id"])
    op.create_index("ix_action_required_status", "action_required_items", ["status"])


def downgrade() -> None:
    op.drop_table("action_required_items")
    op.drop_table("application_answers")
    op.drop_table("applications")
