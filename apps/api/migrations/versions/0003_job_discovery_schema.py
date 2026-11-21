"""Create job_sources and job_listings tables with deduplication hashes.

Revision ID: 0003_job_discovery_schema
Revises: 0002_candidate_profile_schema
Create Date: 2026-11-22
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0003_job_discovery_schema"
down_revision = "0002_candidate_profile_schema"
branch_labels = None
depends_on = None


def upgrade():
    # 1. Job Sources
    op.create_table(
        "job_sources",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("name", sa.String(100), nullable=False, unique=True),
        sa.Column("source_type", sa.String(50), nullable=False),
        sa.Column("capabilities", JSONB(), nullable=False, server_default="{}"),
        sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index("ix_job_sources_name", "job_sources", ["name"])

    # 2. Job Listings
    op.create_table(
        "job_listings",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "source_id",
            sa.Uuid(),
            sa.ForeignKey("job_sources.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("external_id", sa.String(255), nullable=True),
        sa.Column("canonical_url", sa.String(500), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("company_name", sa.String(150), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("location", sa.String(150), nullable=True),
        sa.Column("work_mode", sa.String(50), nullable=False, server_default="Remote"),
        sa.Column("employment_type", sa.String(50), nullable=False, server_default="Full-time"),
        sa.Column("salary_min", sa.Numeric(12, 2), nullable=True),
        sa.Column("salary_max", sa.Numeric(12, 2), nullable=True),
        sa.Column("currency", sa.String(10), nullable=False, server_default="USD"),
        sa.Column("required_skills", JSONB(), nullable=False, server_default="[]"),
        sa.Column("content_hash", sa.String(64), nullable=False),
        sa.Column("raw_data", JSONB(), nullable=True),
        sa.Column("embedding", sa.NullType(), nullable=True),
        sa.Column("posted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.UniqueConstraint("source_id", "external_id", name="uq_source_external_id"),
    )
    op.execute("ALTER TABLE job_listings ALTER COLUMN embedding TYPE vector(1536)")
    op.create_index("ix_job_listings_source_id", "job_listings", ["source_id"])
    op.create_index("ix_job_listings_title", "job_listings", ["title"])
    op.create_index("ix_job_listings_company_name", "job_listings", ["company_name"])
    op.create_index("ix_job_listings_work_mode", "job_listings", ["work_mode"])
    op.create_index("ix_job_listings_content_hash", "job_listings", ["content_hash"])
    op.create_index("ix_job_listings_posted_at", "job_listings", ["posted_at"])


def downgrade():
    op.drop_table("job_listings")
    op.drop_table("job_sources")
