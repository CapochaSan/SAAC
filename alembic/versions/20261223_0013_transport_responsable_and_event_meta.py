"""Add responsable fields to transport_vehicles and ministry/location fields to events.

Revision ID: 20261223_0013
Revises: 20261223_0012
Create Date: 2026-12-23 10:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision: str = "20261223_0013"
down_revision: Union[str, None] = "20261223_0012"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    tables = set(inspector.get_table_names())

    if "transport_vehicles" in tables:
        cols = {c["name"] for c in inspector.get_columns("transport_vehicles")}
        if "responsable_nombre" not in cols:
            op.add_column(
                "transport_vehicles",
                sa.Column("responsable_nombre", sa.String(length=120), nullable=True),
            )
        if "responsable_telefono" not in cols:
            op.add_column(
                "transport_vehicles",
                sa.Column("responsable_telefono", sa.String(length=50), nullable=True),
            )

    if "events" in tables:
        cols = {c["name"] for c in inspector.get_columns("events")}
        if "es_general_iglesia" not in cols:
            op.add_column(
                "events",
                sa.Column(
                    "es_general_iglesia",
                    sa.Boolean(),
                    nullable=False,
                    server_default=sa.true(),
                ),
            )
        if "ministerio_id" not in cols:
            op.add_column(
                "events",
                sa.Column("ministerio_id", sa.String(length=80), nullable=True),
            )
        if "ministerio_nombre" not in cols:
            op.add_column(
                "events",
                sa.Column("ministerio_nombre", sa.String(length=150), nullable=True),
            )
        if "ubicacion_url" not in cols:
            op.add_column(
                "events",
                sa.Column("ubicacion_url", sa.String(length=500), nullable=True),
            )
        if "coordenadas" not in cols:
            op.add_column(
                "events",
                sa.Column("coordenadas", sa.String(length=80), nullable=True),
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    tables = set(inspector.get_table_names())
    if "events" in tables:
        cols = {c["name"] for c in inspector.get_columns("events")}
        for col in (
            "coordenadas",
            "ubicacion_url",
            "ministerio_nombre",
            "ministerio_id",
            "es_general_iglesia",
        ):
            if col in cols:
                op.drop_column("events", col)
    if "transport_vehicles" in tables:
        cols = {c["name"] for c in inspector.get_columns("transport_vehicles")}
        for col in ("responsable_telefono", "responsable_nombre"):
            if col in cols:
                op.drop_column("transport_vehicles", col)
