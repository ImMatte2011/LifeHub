"""Add regex validation, family trees, place groups, event countdowns/alarms, and person-place links."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "006"
down_revision = "005"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "property_definitions",
        sa.Column("validation_regex", sa.String(length=500), nullable=True),
        schema="meta",
    )

    op.add_column(
        "persons",
        sa.Column("home_place_id", postgresql.UUID(as_uuid=True), nullable=True),
        schema="people",
    )
    op.add_column(
        "persons",
        sa.Column("work_place_id", postgresql.UUID(as_uuid=True), nullable=True),
        schema="people",
    )
    op.create_foreign_key(
        "fk_persons_home_place",
        "persons",
        "places",
        ["home_place_id"],
        ["id"],
        source_schema="people",
        referent_schema="places",
        ondelete="SET NULL",
    )
    op.create_foreign_key(
        "fk_persons_work_place",
        "persons",
        "places",
        ["work_place_id"],
        ["id"],
        source_schema="people",
        referent_schema="places",
        ondelete="SET NULL",
    )

    op.create_table(
        "family_trees",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("mode", sa.String(length=30), nullable=False, server_default="tree"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        schema="people",
    )
    op.create_table(
        "family_tree_members",
        sa.Column("tree_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("people.family_trees.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("person_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("people.persons.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("role", sa.String(length=100), nullable=True),
        sa.Column("generation", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("parent_person_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("people.persons.id", ondelete="SET NULL"), nullable=True),
        schema="people",
    )

    op.add_column(
        "places",
        sa.Column("group_name", sa.String(length=100), nullable=True),
        schema="places",
    )

    op.add_column(
        "events",
        sa.Column("location_text", sa.Text(), nullable=True),
        schema="events",
    )
    op.add_column(
        "events",
        sa.Column("countdown_enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        schema="events",
    )
    op.add_column(
        "events",
        sa.Column("alarm_at", sa.DateTime(timezone=True), nullable=True),
        schema="events",
    )


def downgrade():
    op.drop_column("events", "alarm_at", schema="events")
    op.drop_column("events", "countdown_enabled", schema="events")
    op.drop_column("events", "location_text", schema="events")
    op.drop_column("places", "group_name", schema="places")
    op.drop_table("family_tree_members", schema="people")
    op.drop_table("family_trees", schema="people")
    op.drop_constraint("fk_persons_work_place", "persons", schema="people", type_="foreignkey")
    op.drop_constraint("fk_persons_home_place", "persons", schema="people", type_="foreignkey")
    op.drop_column("persons", "work_place_id", schema="people")
    op.drop_column("persons", "home_place_id", schema="people")
    op.drop_column("property_definitions", "validation_regex", schema="meta")
