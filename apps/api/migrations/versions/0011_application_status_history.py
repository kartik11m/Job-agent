"""Record application status transitions.

Revision ID: 0011
Revises: 0010
"""

from alembic import op
import sqlalchemy as sa


revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "application_status_events",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column(
            "application_id", sa.Uuid(),
            sa.ForeignKey("applications.id", ondelete="CASCADE"), nullable=False,
        ),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_application_status_events_application_date",
        "application_status_events", ["application_id", "occurred_at"],
    )
    # Keep the original submission date even when an application has advanced.
    # Serialize the backfill with writes until the trigger is installed.
    op.execute("LOCK TABLE applications IN SHARE ROW EXCLUSIVE MODE")
    op.execute("""
        INSERT INTO application_status_events (application_id, status, occurred_at)
        SELECT id, 'submitted', submitted_at
        FROM applications WHERE submitted_at IS NOT NULL
    """)
    op.execute("""
        CREATE FUNCTION record_application_status_event() RETURNS trigger
        LANGUAGE plpgsql AS $$
        DECLARE
            event_time timestamptz := statement_timestamp();
        BEGIN
            IF TG_OP = 'UPDATE' THEN
                IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
                    RETURN NEW;
                END IF;
            ELSIF NEW.status = 'submitted' THEN
                -- Imports can supply the actual date or have no known date.
                IF NEW.submitted_at IS NULL THEN
                    RETURN NEW;
                END IF;
                event_time := NEW.submitted_at;
            END IF;
            INSERT INTO application_status_events (application_id, status, occurred_at)
            VALUES (NEW.id, NEW.status, event_time);
            RETURN NEW;
        END;
        $$
    """)
    op.execute("""
        CREATE TRIGGER applications_status_history
        AFTER INSERT OR UPDATE OF status ON applications
        FOR EACH ROW EXECUTE FUNCTION record_application_status_event()
    """)


def downgrade() -> None:
    op.execute("DROP TRIGGER applications_status_history ON applications")
    op.execute("DROP FUNCTION record_application_status_event()")
    op.drop_table("application_status_events")
