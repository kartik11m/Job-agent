"""Create candidate profiles, educations, experiences, skills, job preferences, resumes, and audit logs tables.

Revision ID: 0002_candidate_profile_schema
Revises: 0001_database_foundation
Create Date: 2026-11-21
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

# revision identifiers, used by Alembic.
revision = "0002_candidate_profile_schema"
down_revision = "0001_database_foundation"
branch_labels = None
depends_on = None


def upgrade():
    # 1. Candidate Profiles
    op.create_table(
        "candidate_profiles",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("full_name", sa.String(150), nullable=True),
        sa.Column("phone", sa.String(50), nullable=True),
        sa.Column("current_location", sa.String(150), nullable=True),
        sa.Column("preferred_locations", JSONB(), nullable=True),
        sa.Column("linkedin_url", sa.String(255), nullable=True),
        sa.Column("github_url", sa.String(255), nullable=True),
        sa.Column("portfolio_url", sa.String(255), nullable=True),
        sa.Column("employment_status", sa.String(50), nullable=True),
        sa.Column("notice_period_days", sa.Integer(), nullable=True),
        sa.Column("joining_availability", sa.String(50), nullable=True),
        sa.Column("profile_completeness", sa.Float(), nullable=False, server_default="0.0"),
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
    op.create_index("ix_candidate_profiles_user_id", "candidate_profiles", ["user_id"])

    # 2. Educations
    op.create_table(
        "educations",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "profile_id",
            sa.Uuid(),
            sa.ForeignKey("candidate_profiles.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("institution", sa.String(200), nullable=False),
        sa.Column("degree", sa.String(100), nullable=False),
        sa.Column("field_of_study", sa.String(150), nullable=False),
        sa.Column("graduation_year", sa.Integer(), nullable=False),
        sa.Column("grade_value", sa.String(50), nullable=True),
        sa.Column("coursework", JSONB(), nullable=True),
        sa.Column("is_verified", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("source", sa.String(50), nullable=False, server_default="user_entered"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index("ix_educations_profile_id", "educations", ["profile_id"])

    # 3. Experiences
    op.create_table(
        "experiences",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "profile_id",
            sa.Uuid(),
            sa.ForeignKey("candidate_profiles.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("company_name", sa.String(150), nullable=False),
        sa.Column("title", sa.String(150), nullable=False),
        sa.Column("employment_type", sa.String(50), nullable=False, server_default="Full-time"),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("end_date", sa.Date(), nullable=True),
        sa.Column("is_current", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("technologies", JSONB(), nullable=True),
        sa.Column("is_verified", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("source", sa.String(50), nullable=False, server_default="user_entered"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index("ix_experiences_profile_id", "experiences", ["profile_id"])

    # 4. Skills
    op.create_table(
        "skills",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "profile_id",
            sa.Uuid(),
            sa.ForeignKey("candidate_profiles.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("category", sa.String(50), nullable=False, server_default="Technical"),
        sa.Column("proficiency", sa.String(50), nullable=True),
        sa.Column("years_experience", sa.Float(), nullable=True),
        sa.Column("is_verified", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("source", sa.String(50), nullable=False, server_default="user_entered"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index("ix_skills_profile_id", "skills", ["profile_id"])
    op.create_index("ix_skills_name", "skills", ["name"])

    # 5. Job Preferences
    op.create_table(
        "job_preferences",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("job_titles", JSONB(), nullable=False, server_default="[]"),
        sa.Column("industries", JSONB(), nullable=False, server_default="[]"),
        sa.Column("locations", JSONB(), nullable=False, server_default="[]"),
        sa.Column("work_modes", JSONB(), nullable=False, server_default='["Remote", "Hybrid"]'),
        sa.Column("employment_types", JSONB(), nullable=False, server_default='["Full-time"]'),
        sa.Column("minimum_salary", sa.Numeric(12, 2), nullable=True),
        sa.Column("expected_salary", sa.Numeric(12, 2), nullable=True),
        sa.Column("currency", sa.String(10), nullable=False, server_default="USD"),
        sa.Column("minimum_match_score", sa.Integer(), nullable=False, server_default="75"),
        sa.Column("max_applications_per_day", sa.Integer(), nullable=False, server_default="5"),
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
    op.create_index("ix_job_preferences_user_id", "job_preferences", ["user_id"])

    # 6. Resumes
    op.create_table(
        "resumes",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("storage_key", sa.String(500), nullable=False),
        sa.Column("original_filename", sa.String(255), nullable=False),
        sa.Column("mime_type", sa.String(100), nullable=False),
        sa.Column("file_size_bytes", sa.Integer(), nullable=True),
        sa.Column("version_label", sa.String(100), nullable=False, server_default="Primary"),
        sa.Column("extracted_text", sa.Text(), nullable=True),
        sa.Column("parsed_data", JSONB(), nullable=True),
        sa.Column("embedding", sa.NullType(), nullable=True),  # vector(1536) handled via raw SQL
        sa.Column("status", sa.String(50), nullable=False, server_default="uploaded"),
        sa.Column("is_primary", sa.Boolean(), nullable=False, server_default=sa.text("false")),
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
    op.execute("ALTER TABLE resumes ALTER COLUMN embedding TYPE vector(1536)")
    op.create_index("ix_resumes_user_id", "resumes", ["user_id"])

    # 7. Audit Logs
    op.create_table(
        "audit_logs",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("actor_type", sa.String(50), nullable=False, server_default="user"),
        sa.Column("action", sa.String(100), nullable=False),
        sa.Column("entity_type", sa.String(50), nullable=False),
        sa.Column("entity_id", sa.Uuid(), nullable=True),
        sa.Column("metadata", JSONB(), nullable=True),
        sa.Column("ip_address", sa.String(50), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index("ix_audit_logs_user_id", "audit_logs", ["user_id"])
    op.create_index("ix_audit_logs_created_at", "audit_logs", ["created_at"])


def downgrade():
    op.drop_table("audit_logs")
    op.drop_table("resumes")
    op.drop_table("job_preferences")
    op.drop_table("skills")
    op.drop_table("experiences")
    op.drop_table("educations")
    op.drop_table("candidate_profiles")
