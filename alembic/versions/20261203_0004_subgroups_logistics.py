"""Phase 4 multidimensional subgroups and bus transport logistics tables.

Revision ID: 20261203_0004
Revises: 20261203_0003
Create Date: 2026-12-03 17:50:00.000000

"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "20261203_0004"
down_revision: Union[str, None] = "20261203_0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Multidimensional subgroup assignments (Equipos, Habitaciones, Devocionales, Servicio)
    op.create_table(
        "group_assignments",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("evento_id", sa.Integer(), nullable=False),
        sa.Column("inscripcion_id", sa.Integer(), nullable=False),
        sa.Column("tipo_grupo", sa.String(length=40), nullable=False),
        sa.Column("nombre_grupo", sa.String(length=150), nullable=False),
        sa.Column(
            "es_capitan",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column("cupo_maximo", sa.Integer(), nullable=True),
        sa.Column("sexo_permitido", sa.String(length=20), nullable=True),
        sa.Column("profe_responsable_id", sa.Integer(), nullable=True),
        sa.Column("notas", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.CheckConstraint(
            "cupo_maximo IS NULL OR cupo_maximo > 0",
            name="ck_group_assignments_cupo_positive",
        ),
        sa.ForeignKeyConstraint(
            ["evento_id"], ["events.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["inscripcion_id"], ["enrollments.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["profe_responsable_id"], ["persons.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "inscripcion_id",
            "tipo_grupo",
            name="uq_group_assignments_inscripcion_tipo",
        ),
    )
    op.create_index(
        "ix_group_assignments_evento_id",
        "group_assignments",
        ["evento_id"],
        unique=False,
    )
    op.create_index(
        "ix_group_assignments_inscripcion_id",
        "group_assignments",
        ["inscripcion_id"],
        unique=False,
    )
    op.create_index(
        "ix_group_assignments_evento_tipo_nombre",
        "group_assignments",
        ["evento_id", "tipo_grupo", "nombre_grupo"],
        unique=False,
    )

    # 2. Bus transport logistics (Ida / Vuelta + Check-in)
    op.create_table(
        "transport_logistics",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("inscripcion_id", sa.Integer(), nullable=False),
        sa.Column("evento_id", sa.Integer(), nullable=False),
        sa.Column(
            "viaja_ida",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
        sa.Column(
            "viaja_vuelta",
            sa.Boolean(),
            nullable=False,
            server_default=sa.true(),
        ),
        sa.Column(
            "check_in_ida",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column(
            "check_in_vuelta",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column("observaciones", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.ForeignKeyConstraint(
            ["evento_id"], ["events.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["inscripcion_id"], ["enrollments.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("inscripcion_id"),
    )
    op.create_index(
        "ix_transport_logistics_inscripcion_id",
        "transport_logistics",
        ["inscripcion_id"],
        unique=True,
    )
    op.create_index(
        "ix_transport_logistics_evento_id",
        "transport_logistics",
        ["evento_id"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_transport_logistics_evento_id", table_name="transport_logistics"
    )
    op.drop_index(
        "ix_transport_logistics_inscripcion_id",
        table_name="transport_logistics",
    )
    op.drop_table("transport_logistics")

    op.drop_index(
        "ix_group_assignments_evento_tipo_nombre",
        table_name="group_assignments",
    )
    op.drop_index(
        "ix_group_assignments_inscripcion_id", table_name="group_assignments"
    )
    op.drop_index(
        "ix_group_assignments_evento_id", table_name="group_assignments"
    )
    op.drop_table("group_assignments")
