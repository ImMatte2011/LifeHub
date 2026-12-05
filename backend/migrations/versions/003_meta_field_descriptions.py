"""Add descriptions to dynamic meta fields."""
from alembic import op
import sqlalchemy as sa

revision = "003"
down_revision = "002"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("property_definitions", sa.Column("description", sa.Text(), nullable=True), schema="meta")


def downgrade():
    op.drop_column("property_definitions", "description", schema="meta")
