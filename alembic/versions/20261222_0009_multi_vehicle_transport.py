"""Add transport_vehicles and transport_vehicle_passengers tables.

Revision ID: 20261222_0009
Revises: 20261204_0008
Create Date: 2026-12-22 19:15:00
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20261222_0009"
down_revision: Union[str, None] = "20261204_0008"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing = set(inspector.get_table_names())

    if "transport_vehicles" not in existing:
        op.create_table(
            "transport_vehicles",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("evento_id", sa.Integer(), nullable=False),
            sa.Column("nombre", sa.String(length=120), nullable=False),
            sa.Column(
                "tipo",
                sa.String(length=30),
                nullable=False,
                server_default="COLECTIVO",
            ),
            sa.Column("capacidad_asientos", sa.Integer(), nullable=False),
            sa.Column("patente_opcional", sa.String(length=30), nullable=True),
            sa.Column("observaciones", sa.Text(), nullable=True),
            sa.Column(
                "tramo",
                sa.String(length=20),
                nullable=False,
                server_default="AMBOS",
            ),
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
                "capacidad_asientos >= 1",
                name="ck_transport_vehicles_capacidad_pos",
            ),
            sa.ForeignKeyConstraint(
                ["evento_id"], ["events.id"], ondelete="CASCADE"
            ),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index(
            "ix_transport_vehicles_evento_id",
            "transport_vehicles",
            ["evento_id"],
        )

    if "transport_vehicle_passengers" not in existing:
        op.create_table(
            "transport_vehicle_passengers",
            sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
            sa.Column("vehicle_id", sa.Integer(), nullable=False),
            sa.Column("evento_id", sa.Integer(), nullable=False),
            sa.Column("inscripcion_id", sa.Integer(), nullable=False),
            sa.Column("tramo", sa.String(length=10), nullable=False),
            sa.Column(
                "subio",
                sa.Boolean(),
                nullable=False,
                server_default=sa.text("false"),
            ),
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
                ["vehicle_id"], ["transport_vehicles.id"], ondelete="CASCADE"
            ),
            sa.ForeignKeyConstraint(
                ["evento_id"], ["events.id"], ondelete="CASCADE"
            ),
            sa.ForeignKeyConstraint(
                ["inscripcion_id"], ["enrollments.id"], ondelete="CASCADE"
            ),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint(
                "evento_id",
                "inscripcion_id",
                "tramo",
                name="uq_transport_event_insc_tramo",
            ),
        )
        op.create_index(
            "ix_transport_vehicle_passengers_vehicle_id",
            "transport_vehicle_passengers",
            ["vehicle_id"],
        )
        op.create_index(
            "ix_transport_vehicle_passengers_evento_id",
            "transport_vehicle_passengers",
            ["evento_id"],
        )
        op.create_index(
            "ix_transport_vehicle_passengers_inscripcion_id",
            "transport_vehicle_passengers",
            ["inscripcion_id"],
        )


def downgrade() -> None:
    op.drop_table("transport_vehicle_passengers")
    op.drop_table("transport_vehicles")
