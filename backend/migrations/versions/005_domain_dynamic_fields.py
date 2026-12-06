"""Add JSONB properties to domain entities for Meta-defined custom fields."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "005"
down_revision = "004"
branch_labels = None
depends_on = None


def upgrade():
    for table, schema in (("persons", "people"), ("places", "places"), ("events", "events"), ("buildings", "buildings")):
        op.add_column(table, sa.Column("properties", postgresql.JSONB(astext_type=sa.Text()), nullable=False, server_default=sa.text("'{}'::jsonb")), schema=schema)


def downgrade():
    for table, schema in (("buildings", "buildings"), ("events", "events"), ("places", "places"), ("persons", "people")):
        op.drop_column(table, "properties", schema=schema)
