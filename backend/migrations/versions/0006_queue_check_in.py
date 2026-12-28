"""queue entries belong to a visit

The columns with made-up waiting times and department numbers stay, unused, because a
migration here only adds things: the version before this one must still run (docs/DEPLOY.md).
"""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("queue_entries") as batch_op:
        batch_op.add_column(sa.Column("appointment_id", sa.Integer()))
        batch_op.create_foreign_key(
            "fk_queue_entries_appointment_id", "appointments", ["appointment_id"], ["id"], ondelete="CASCADE"
        )
        batch_op.create_index("ix_queue_entries_appointment_id", ["appointment_id"], unique=True)


def downgrade() -> None:
    with op.batch_alter_table("queue_entries") as batch_op:
        batch_op.drop_index("ix_queue_entries_appointment_id")
        batch_op.drop_constraint("fk_queue_entries_appointment_id", type_="foreignkey")
        batch_op.drop_column("appointment_id")
