"""Phase 2 financial module: tariffs, payments, sales credits, offerings.

Revision ID: 20261203_0002
Revises: 20261203_0001
Create Date: 2026-12-03 12:55:00.000000

"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "20261203_0002"
down_revision: Union[str, None] = "20261203_0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Extend events with optional preferential tariff for Profe
    op.add_column(
        "events",
        sa.Column(
            "costo_profe",
            sa.Numeric(precision=12, scale=2),
            nullable=True,
        ),
    )
    op.create_check_constraint(
        "ck_events_costo_profe_non_negative",
        "events",
        "costo_profe IS NULL OR costo_profe >= 0",
    )

    # 2. Extend enrollments with assigned tariff and audited override columns
    op.add_column(
        "enrollments",
        sa.Column(
            "tarifa_asignada",
            sa.Numeric(precision=12, scale=2),
            nullable=False,
            server_default="0.00",
        ),
    )
    op.add_column(
        "enrollments",
        sa.Column("tarifa_override_motivo", sa.Text(), nullable=True),
    )
    op.add_column(
        "enrollments",
        sa.Column("tarifa_override_por_id", sa.Integer(), nullable=True),
    )
    op.add_column(
        "enrollments",
        sa.Column(
            "tarifa_override_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
    )
    op.create_foreign_key(
        "fk_enrollments_tarifa_override_por_id_users",
        "enrollments",
        "users",
        ["tarifa_override_por_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_check_constraint(
        "ck_enrollments_tarifa_non_negative",
        "enrollments",
        "tarifa_asignada >= 0",
    )

    # 3. Direct payments (Efectivo / Transferencia)
    op.create_table(
        "payments",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("inscripcion_id", sa.Integer(), nullable=False),
        sa.Column("evento_id", sa.Integer(), nullable=False),
        sa.Column("monto", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("metodo_pago", sa.String(length=30), nullable=False),
        sa.Column("fecha_pago", sa.Date(), nullable=False),
        sa.Column("comprobante", sa.String(length=255), nullable=True),
        sa.Column("observaciones", sa.Text(), nullable=True),
        sa.Column("registrado_por_id", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint("monto > 0", name="ck_payments_monto_positive"),
        sa.ForeignKeyConstraint(
            ["evento_id"], ["events.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["inscripcion_id"], ["enrollments.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["registrado_por_id"], ["users.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_payments_inscripcion_id",
        "payments",
        ["inscripcion_id"],
        unique=False,
    )
    op.create_index(
        "ix_payments_evento_id", "payments", ["evento_id"], unique=False
    )
    op.create_index(
        "ix_payments_evento_metodo",
        "payments",
        ["evento_id", "metodo_pago"],
        unique=False,
    )

    # 4. Self-financing fundraising sales credits (pizzas, locro, etc.)
    op.create_table(
        "sales_credits",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("inscripcion_id", sa.Integer(), nullable=False),
        sa.Column("evento_id", sa.Integer(), nullable=False),
        sa.Column("actividad", sa.String(length=150), nullable=False),
        sa.Column("monto", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column(
            "porcentaje_cubierto",
            sa.Numeric(precision=6, scale=2),
            nullable=False,
        ),
        sa.Column("fecha_acreditacion", sa.Date(), nullable=False),
        sa.Column("observaciones", sa.Text(), nullable=True),
        sa.Column("registrado_por_id", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "monto > 0", name="ck_sales_credits_monto_positive"
        ),
        sa.CheckConstraint(
            "porcentaje_cubierto >= 0",
            name="ck_sales_credits_porcentaje_non_negative",
        ),
        sa.ForeignKeyConstraint(
            ["evento_id"], ["events.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["inscripcion_id"], ["enrollments.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["registrado_por_id"], ["users.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_sales_credits_inscripcion_id",
        "sales_credits",
        ["inscripcion_id"],
        unique=False,
    )
    op.create_index(
        "ix_sales_credits_evento_id",
        "sales_credits",
        ["evento_id"],
        unique=False,
    )

    # 5. Offering pool funds (pozo de ofrendas)
    op.create_table(
        "offering_funds",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("evento_id", sa.Integer(), nullable=False),
        sa.Column("origen", sa.String(length=150), nullable=False),
        sa.Column(
            "monto_total", sa.Numeric(precision=12, scale=2), nullable=False
        ),
        sa.Column("fecha_ingreso", sa.Date(), nullable=False),
        sa.Column("observaciones", sa.Text(), nullable=True),
        sa.Column("registrado_por_id", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "monto_total > 0", name="ck_offering_funds_monto_positive"
        ),
        sa.ForeignKeyConstraint(
            ["evento_id"], ["events.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["registrado_por_id"], ["users.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_offering_funds_evento_id",
        "offering_funds",
        ["evento_id"],
        unique=False,
    )

    # 6. Offering scholarship assignments to participants
    op.create_table(
        "offering_assignments",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("evento_id", sa.Integer(), nullable=False),
        sa.Column("inscripcion_id", sa.Integer(), nullable=False),
        sa.Column("offering_fund_id", sa.Integer(), nullable=True),
        sa.Column("monto", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("motivo", sa.String(length=255), nullable=False),
        sa.Column("fecha_asignacion", sa.Date(), nullable=False),
        sa.Column("asignado_por_id", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "monto > 0", name="ck_offering_assignments_monto_positive"
        ),
        sa.ForeignKeyConstraint(
            ["asignado_por_id"], ["users.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["evento_id"], ["events.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["inscripcion_id"], ["enrollments.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["offering_fund_id"], ["offering_funds.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_offering_assignments_evento_id",
        "offering_assignments",
        ["evento_id"],
        unique=False,
    )
    op.create_index(
        "ix_offering_assignments_inscripcion_id",
        "offering_assignments",
        ["inscripcion_id"],
        unique=False,
    )
    op.create_index(
        "ix_offering_assignments_offering_fund_id",
        "offering_assignments",
        ["offering_fund_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_offering_assignments_offering_fund_id",
        table_name="offering_assignments",
    )
    op.drop_index(
        "ix_offering_assignments_inscripcion_id",
        table_name="offering_assignments",
    )
    op.drop_index(
        "ix_offering_assignments_evento_id", table_name="offering_assignments"
    )
    op.drop_table("offering_assignments")

    op.drop_index("ix_offering_funds_evento_id", table_name="offering_funds")
    op.drop_table("offering_funds")

    op.drop_index("ix_sales_credits_evento_id", table_name="sales_credits")
    op.drop_index("ix_sales_credits_inscripcion_id", table_name="sales_credits")
    op.drop_table("sales_credits")

    op.drop_index("ix_payments_evento_metodo", table_name="payments")
    op.drop_index("ix_payments_evento_id", table_name="payments")
    op.drop_index("ix_payments_inscripcion_id", table_name="payments")
    op.drop_table("payments")

    op.drop_constraint(
        "ck_enrollments_tarifa_non_negative", "enrollments", type_="check"
    )
    op.drop_constraint(
        "fk_enrollments_tarifa_override_por_id_users",
        "enrollments",
        type_="foreignkey",
    )
    op.drop_column("enrollments", "tarifa_override_at")
    op.drop_column("enrollments", "tarifa_override_por_id")
    op.drop_column("enrollments", "tarifa_override_motivo")
    op.drop_column("enrollments", "tarifa_asignada")

    op.drop_constraint(
        "ck_events_costo_profe_non_negative", "events", type_="check"
    )
    op.drop_column("events", "costo_profe")
