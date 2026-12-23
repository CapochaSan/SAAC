"""Add installment_templates, enrollment_installments, and event_emergency_info.

Revision ID: 20261223_0012
Revises: 20261223_0011
Create Date: 2026-12-23 09:30:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision: str = "20261223_0012"
down_revision: Union[str, None] = "20261223_0011"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    tables = set(inspector.get_table_names())

    if "installment_templates" not in tables:
        op.create_table(
            "installment_templates",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("evento_id", sa.Integer(), nullable=False),
            sa.Column("nombre", sa.String(length=100), nullable=False),
            sa.Column("descripcion", sa.String(length=255), nullable=True),
            sa.Column("es_default", sa.Boolean(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["evento_id"], ["events.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index(
            "ix_installment_templates_evento_id",
            "installment_templates",
            ["evento_id"],
            unique=False,
        )

    if "event_installment_plans" in tables:
        cols = {c["name"] for c in inspector.get_columns("event_installment_plans")}
        if "template_id" not in cols:
            op.add_column(
                "event_installment_plans",
                sa.Column("template_id", sa.Integer(), nullable=True),
            )

    if "enrollments" in tables:
        cols = {c["name"] for c in inspector.get_columns("enrollments")}
        if "installment_template_id" not in cols:
            op.add_column(
                "enrollments",
                sa.Column("installment_template_id", sa.Integer(), nullable=True),
            )

    if "enrollment_installments" not in tables:
        op.create_table(
            "enrollment_installments",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("inscripcion_id", sa.Integer(), nullable=False),
            sa.Column("nombre", sa.String(length=100), nullable=False),
            sa.Column("monto", sa.Numeric(precision=12, scale=2), nullable=False),
            sa.Column("fecha_vencimiento", sa.Date(), nullable=False),
            sa.Column("orden", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.CheckConstraint(
                "monto > 0", name="ck_enrollment_installments_monto_positive"
            ),
            sa.ForeignKeyConstraint(
                ["inscripcion_id"], ["enrollments.id"], ondelete="CASCADE"
            ),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index(
            "ix_enrollment_installments_inscripcion_id",
            "enrollment_installments",
            ["inscripcion_id"],
            unique=False,
        )

    if "event_emergency_info" not in tables:
        op.create_table(
            "event_emergency_info",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("evento_id", sa.Integer(), nullable=False),
            sa.Column("contactos_json", sa.Text(), nullable=False, server_default="[]"),
            sa.Column("hospitales_json", sa.Text(), nullable=False, server_default="[]"),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["evento_id"], ["events.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("evento_id"),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    tables = set(inspector.get_table_names())
    if "event_emergency_info" in tables:
        op.drop_table("event_emergency_info")
    if "enrollment_installments" in tables:
        op.drop_table("enrollment_installments")
    if "installment_templates" in tables:
        op.drop_table("installment_templates")
