"""Publish one complete catalog snapshot per authenticated shop."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "catalogs",
        sa.Column(
            "shop_domain",
            sa.Text,
            sa.ForeignKey("merchants.shop_domain", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("ticket", UUID(as_uuid=False)),
        sa.Column("published", UUID(as_uuid=False)),
        sa.Column("digest", sa.Text),
        sa.Column("snapshot", JSONB),
        sa.Column("updated_at", sa.DateTime(timezone=True)),
        sa.Column("dirty", sa.Boolean, nullable=False, server_default=sa.true()),
    )
    op.create_table(
        "catalog_events",
        sa.Column(
            "shop_domain",
            sa.Text,
            sa.ForeignKey("merchants.shop_domain", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("event_id", sa.Text, primary_key=True),
        sa.Column(
            "received_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )


def downgrade() -> None:
    op.drop_table("catalog_events")
    op.drop_table("catalogs")
