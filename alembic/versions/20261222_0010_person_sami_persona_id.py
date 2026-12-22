"""Add sami_persona_id column to persons table for bidirectional SAMI sync.

Revision ID: 20261222_0010
Revises: 20261222_0009
Create Date: 2026-12-22 20:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision: str = "20261222_0010"
down_revision: Union[str, None] = "20261222_0009"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    if "persons" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("persons")}
    if "sami_persona_id" not in cols:
        op.add_column(
            "persons",
            sa.Column("sami_persona_id", sa.String(length=64), nullable=True),
        )
    indexes = {idx["name"] for idx in inspector.get_indexes("persons")}
    if "ix_persons_sami_persona_id" not in indexes:
        op.create_index(
            "ix_persons_sami_persona_id",
            "persons",
            ["sami_persona_id"],
            unique=False,
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    if "persons" not in inspector.get_table_names():
        return
    indexes = {idx["name"] for idx in inspector.get_indexes("persons")}
    if "ix_persons_sami_persona_id" in indexes:
        op.drop_index("ix_persons_sami_persona_id", table_name="persons")
    cols = {c["name"] for c in inspector.get_columns("persons")}
    if "sami_persona_id" in cols:
        op.drop_column("persons", "sami_persona_id")
