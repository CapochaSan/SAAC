"""Initial SAAC core schema: users, roles, events, persons, enrollments.

Revision ID: 20261203_0001
Revises:
Create Date: 2026-12-03 11:15:00.000000

"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "20261203_0001"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    roles_table = op.create_table(
        "roles",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("nombre", sa.String(length=50), nullable=False),
        sa.Column("descripcion", sa.String(length=255), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("nombre"),
    )
    op.create_index("ix_roles_nombre", "roles", ["nombre"], unique=True)

    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("username", sa.String(length=64), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("nombre_completo", sa.String(length=200), nullable=False),
        sa.Column("hashed_password", sa.String(length=255), nullable=False),
        sa.Column("activo", sa.Boolean(), nullable=False, server_default=sa.true()),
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
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("username"),
        sa.UniqueConstraint("email"),
    )
    op.create_index("ix_users_username", "users", ["username"], unique=True)
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "user_roles",
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("role_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["role_id"], ["roles.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "role_id"),
    )

    op.create_table(
        "events",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("nombre", sa.String(length=150), nullable=False),
        sa.Column("anio", sa.Integer(), nullable=False),
        sa.Column("costo_base", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("fecha_inicio", sa.Date(), nullable=False),
        sa.Column("fecha_fin", sa.Date(), nullable=False),
        sa.Column("activo", sa.Boolean(), nullable=False, server_default=sa.true()),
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
        sa.CheckConstraint("fecha_fin >= fecha_inicio", name="ck_events_fecha_rango"),
        sa.CheckConstraint("costo_base >= 0", name="ck_events_costo_base_non_negative"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("nombre", "anio", name="uq_events_nombre_anio"),
    )
    op.create_index("ix_events_anio", "events", ["anio"], unique=False)
    op.create_index("ix_events_anio_activo", "events", ["anio", "activo"], unique=False)

    op.create_table(
        "persons",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("dni", sa.String(length=20), nullable=False),
        sa.Column("nombre_completo", sa.String(length=200), nullable=False),
        sa.Column("fecha_nacimiento", sa.Date(), nullable=False),
        sa.Column("sexo", sa.String(length=20), nullable=False),
        sa.Column("direccion", sa.String(length=255), nullable=True),
        sa.Column("tutor_nombre", sa.String(length=200), nullable=True),
        sa.Column("tutor_telefono", sa.String(length=50), nullable=True),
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
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("dni"),
    )
    op.create_index("ix_persons_dni", "persons", ["dni"], unique=True)
    op.create_index(
        "ix_persons_nombre_completo", "persons", ["nombre_completo"], unique=False
    )

    op.create_table(
        "enrollments",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("evento_id", sa.Integer(), nullable=False),
        sa.Column("persona_id", sa.Integer(), nullable=False),
        sa.Column(
            "rol_evento",
            sa.String(length=50),
            nullable=False,
            server_default="Acampante",
        ),
        sa.Column(
            "estado_pago",
            sa.String(length=30),
            nullable=False,
            server_default="Pendiente",
        ),
        sa.Column(
            "va_colectivo_ida",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column(
            "va_colectivo_vuelta",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column("obra_social", sa.String(length=150), nullable=True),
        sa.Column("grupo_sanguineo", sa.String(length=20), nullable=True),
        sa.Column("alergias_condiciones", sa.Text(), nullable=True),
        sa.Column("restriccion_alimentaria", sa.Text(), nullable=True),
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
        sa.ForeignKeyConstraint(["evento_id"], ["events.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["persona_id"], ["persons.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "evento_id", "persona_id", name="uq_enrollments_evento_persona"
        ),
    )
    op.create_index("ix_enrollments_evento_id", "enrollments", ["evento_id"], unique=False)
    op.create_index(
        "ix_enrollments_persona_id", "enrollments", ["persona_id"], unique=False
    )
    op.create_index(
        "ix_enrollments_evento_rol",
        "enrollments",
        ["evento_id", "rol_evento"],
        unique=False,
    )
    op.create_index(
        "ix_enrollments_evento_pago",
        "enrollments",
        ["evento_id", "estado_pago"],
        unique=False,
    )

    # Seed the 5 core SAAC RBAC roles
    op.bulk_insert(
        roles_table,
        [
            {
                "nombre": "Admin",
                "descripcion": "Administrador general del sistema SAAC",
            },
            {
                "nombre": "Tesorero",
                "descripcion": "Gestión de pagos, becas y tesorería del campamento",
            },
            {
                "nombre": "Cocina",
                "descripcion": "Consulta de restricciones alimentarias y logística de comedor",
            },
            {
                "nombre": "Profe",
                "descripcion": "Gestión de acampantes, grupos y seguimiento médico",
            },
            {
                "nombre": "EncargadoPieza",
                "descripcion": "Organización y control de habitaciones/piezas",
            },
        ],
    )


def downgrade() -> None:
    op.drop_index("ix_enrollments_evento_pago", table_name="enrollments")
    op.drop_index("ix_enrollments_evento_rol", table_name="enrollments")
    op.drop_index("ix_enrollments_persona_id", table_name="enrollments")
    op.drop_index("ix_enrollments_evento_id", table_name="enrollments")
    op.drop_table("enrollments")

    op.drop_index("ix_persons_nombre_completo", table_name="persons")
    op.drop_index("ix_persons_dni", table_name="persons")
    op.drop_table("persons")

    op.drop_index("ix_events_anio_activo", table_name="events")
    op.drop_index("ix_events_anio", table_name="events")
    op.drop_table("events")

    op.drop_table("user_roles")

    op.drop_index("ix_users_email", table_name="users")
    op.drop_index("ix_users_username", table_name="users")
    op.drop_table("users")

    op.drop_index("ix_roles_nombre", table_name="roles")
    op.drop_table("roles")
