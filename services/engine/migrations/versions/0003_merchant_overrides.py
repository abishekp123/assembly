"""Store snapshot observation timestamps, event ordering metadata, and merchant overrides."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("catalogs", sa.Column("observed_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("catalog_events", sa.Column("topic", sa.Text(), nullable=True))
    op.add_column(
        "catalog_events", sa.Column("triggered_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.create_table(
        "merchant_overrides",
        sa.Column(
            "shop_domain",
            sa.Text(),
            sa.ForeignKey("merchants.shop_domain", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("variant_gid", sa.Text(), primary_key=True),
        sa.Column("excluded", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("installed_bios", sa.Text(), nullable=True),
        sa.Column("attestation_note", sa.Text(), nullable=True),
        sa.Column("attested_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )


def downgrade() -> None:
    op.drop_table("merchant_overrides")
    op.drop_column("catalog_events", "triggered_at")
    op.drop_column("catalog_events", "topic")
    op.drop_column("catalogs", "observed_at")
