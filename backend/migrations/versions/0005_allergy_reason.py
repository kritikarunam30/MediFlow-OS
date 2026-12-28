"""why a medicine was prescribed despite an allergy warning"""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("prescription_items", sa.Column("allergy_warning", sa.Text()))
    op.add_column("prescription_items", sa.Column("allergy_reason", sa.Text()))


def downgrade() -> None:
    op.drop_column("prescription_items", "allergy_reason")
    op.drop_column("prescription_items", "allergy_warning")
