"""Add event_installment_plans table and cuota_id/concepto columns to payments.

Revision ID: 20261223_0011
Revises: 20261222_0010
Create Date: 2026-12-23 09:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision: str = "20261223_0011"
down_revision: Union[str, None] = "20261222_0010"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    tables = set(inspector.get_table_names())

    if "event_installment_plans" not in tables:
        op.create_table(
            "event_installment_plans",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("evento_id", sa.Integer(), nullable=False),
            sa.Column("nombre", sa.String(length=100), nullable=False),
            sa.Column("monto", sa.Numeric(precision=12, scale=2), nullable=False),
            sa.Column("fecha_vencimiento", sa.Date(), nullable=False),
            sa.Column("orden", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.CheckConstraint(
                "monto > 0", name="ck_installment_plans_monto_positive"
            ),
            sa.ForeignKeyConstraint(["evento_id"], ["events.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index(
            "ix_event_installment_plans_evento_id",
            "event_installment_plans",
            ["evento_id"],
            unique=False,
        )
        op.create_index(
            "ix_installment_plans_event_orden",
            "event_installment_plans",
            ["evento_id", "orden"],
            unique=False,
        )

    if "payments" in tables:
        cols = {c["name"] for c in inspector.get_columns("payments")}
        if "cuota_id" not in cols:
            op.add_column(
                "payments",
                sa.Column("cuota_id", sa.Integer(), nullable=True),
            )
        if "concepto" not in cols:
            op.add_column(
                "payments",
                sa.Column("concepto", sa.String(length=120), nullable=True),
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    tables = set(inspector.get_table_names())

    if "payments" in tables:
        cols = {c["name"] for c in inspector.get_columns("payments")}
        if "concepto" in cols:
            op.drop_column("payments", "concepto")
        if "cuota_id" in cols:
            op.drop_column("payments", "cuota_id")

    if "event_installment_plans" in tables:
        op.drop_table("event_installment_plans")
