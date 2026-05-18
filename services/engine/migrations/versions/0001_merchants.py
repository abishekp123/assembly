"""Establish the shop identity namespace for engine catalog records."""

import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table("merchants", sa.Column("shop_domain", sa.Text(), primary_key=True))


def downgrade() -> None:
    op.drop_table("merchants")
