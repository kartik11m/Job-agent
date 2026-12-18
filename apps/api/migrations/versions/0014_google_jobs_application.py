"""Link saved Google Jobs to tracked applications."""
from alembic import op
import sqlalchemy as sa

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("saved_google_jobs", sa.Column("application_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        "fk_saved_google_jobs_application", "saved_google_jobs", "applications",
        ["application_id"], ["id"], ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint("fk_saved_google_jobs_application", "saved_google_jobs", type_="foreignkey")
    op.drop_column("saved_google_jobs", "application_id")
