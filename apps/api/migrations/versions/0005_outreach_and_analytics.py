"""0005 - Recruiter Outreach & Analytics Schema

Creates:
  - recruiter_contacts
  - outreach_messages

Revision ID: 0005
Revises: 0004
Create Date: 2025-01-01 00:00:00
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID, JSONB

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # ── recruiter_contacts ──────────────────────────────────────────────────
    op.create_table(
        "recruiter_contacts",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("job_listing_id", UUID(as_uuid=True), sa.ForeignKey("job_listings.id", ondelete="SET NULL"), nullable=True),
        sa.Column("company_name", sa.String(256), nullable=False),
        sa.Column("name", sa.String(256), nullable=False),
        sa.Column("role_title", sa.String(256), nullable=True),
        sa.Column("email", sa.String(256), nullable=True),
        sa.Column("linkedin_url", sa.String(512), nullable=True),
        # status: discovered | drafted | contacted | replied | no_reply
        sa.Column("status", sa.String(32), nullable=False, server_default="discovered"),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
    )
    op.create_index("ix_recruiter_contacts_user_id", "recruiter_contacts", ["user_id"])
    op.create_index("ix_recruiter_contacts_company", "recruiter_contacts", ["company_name"])

    # ── outreach_messages ────────────────────────────────────────────────────
    op.create_table(
        "outreach_messages",
        sa.Column("id", UUID(as_uuid=True), primary_key=True, server_default=sa.text("gen_random_uuid()")),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("contact_id", UUID(as_uuid=True), sa.ForeignKey("recruiter_contacts.id", ondelete="CASCADE"), nullable=True),
        sa.Column("application_id", UUID(as_uuid=True), sa.ForeignKey("applications.id", ondelete="SET NULL"), nullable=True),
        sa.Column("job_listing_id", UUID(as_uuid=True), sa.ForeignKey("job_listings.id", ondelete="SET NULL"), nullable=True),
        # type: cover_letter | cold_email | linkedin_note | follow_up
        sa.Column("type", sa.String(32), nullable=False, server_default="cold_email"),
        sa.Column("subject", sa.String(512), nullable=True),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("model_used", sa.String(128), nullable=True),
        # status: draft | sent | archived
        sa.Column("status", sa.String(32), nullable=False, server_default="draft"),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("NOW()"), nullable=False),
    )
    op.create_index("ix_outreach_messages_user_id", "outreach_messages", ["user_id"])
    op.create_index("ix_outreach_messages_contact_id", "outreach_messages", ["contact_id"])


def downgrade() -> None:
    op.drop_table("outreach_messages")
    op.drop_table("recruiter_contacts")
