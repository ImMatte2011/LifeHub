"""Add encrypted TOTP setup, recovery codes, and login throttling."""
from alembic import op
import sqlalchemy as sa

revision = "004"
down_revision = "003"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("totp_secret_encrypted", sa.Text(), nullable=True), schema="core")
    op.add_column("users", sa.Column("mfa_enabled", sa.Boolean(), nullable=False, server_default=sa.false()), schema="core")
    op.add_column("users", sa.Column("totp_last_counter", sa.BigInteger(), nullable=False, server_default="-1"), schema="core")
    op.create_table(
        "user_recovery_codes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.UUID(), sa.ForeignKey("core.users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("code_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("used_at", sa.DateTime(timezone=True)),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        schema="core",
    )
    op.create_table(
        "login_attempts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("attempt_key", sa.String(64), nullable=False),
        sa.Column("attempted_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        schema="core",
    )
    op.create_index("ix_core_login_attempts_key_time", "login_attempts", ["attempt_key", "attempted_at"], schema="core")


def downgrade():
    op.drop_index("ix_core_login_attempts_key_time", table_name="login_attempts", schema="core")
    op.drop_table("login_attempts", schema="core")
    op.drop_table("user_recovery_codes", schema="core")
    op.drop_column("users", "totp_last_counter", schema="core")
    op.drop_column("users", "mfa_enabled", schema="core")
    op.drop_column("users", "totp_secret_encrypted", schema="core")
