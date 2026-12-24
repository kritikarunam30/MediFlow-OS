"""sign-ups wait for an admin"""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "accounts", sa.Column("awaiting_approval", sa.Boolean(), nullable=False, server_default=sa.false())
    )


def downgrade() -> None:
    # Waiting accounts are also inactive, so they stay locked out without this column.
    op.drop_column("accounts", "awaiting_approval")
