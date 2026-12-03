"""Phase 3 medical records, enrollment completion status, and Medico RBAC role.

Revision ID: 20261203_0003
Revises: 20261203_0002
Create Date: 2026-12-03 13:20:00.000000

"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "20261203_0003"
down_revision: Union[str, None] = "20261203_0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Track operational inscription completion status on enrollments
    op.add_column(
        "enrollments",
        sa.Column(
            "estado_inscripcion",
            sa.String(length=50),
            nullable=False,
            server_default="Pendiente",
        ),
    )

    # 2. Create medical_records table (1-to-1 with persons)
    op.create_table(
        "medical_records",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("persona_id", sa.Integer(), nullable=False),
        sa.Column("obra_social", sa.String(length=150), nullable=True),
        sa.Column("numero_afiliado", sa.String(length=100), nullable=True),
        sa.Column("grupo_sanguineo", sa.String(length=20), nullable=True),
        sa.Column("alergias", sa.Text(), nullable=True),
        sa.Column("afecciones_cardiacas", sa.Text(), nullable=True),
        sa.Column("afecciones_asmaticas", sa.Text(), nullable=True),
        sa.Column("condiciones_aire_libre", sa.Text(), nullable=True),
        sa.Column("restricciones_alimentarias", sa.Text(), nullable=True),
        sa.Column("menu_especial", sa.String(length=200), nullable=True),
        sa.Column("tutor_nombre", sa.String(length=200), nullable=True),
        sa.Column(
            "tutor_telefono_emergencia", sa.String(length=50), nullable=True
        ),
        sa.Column("dni_dorso_url", sa.String(length=500), nullable=True),
        sa.Column("dni_reverso_url", sa.String(length=500), nullable=True),
        sa.Column("observaciones_medicas", sa.Text(), nullable=True),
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
            ["persona_id"], ["persons.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("persona_id"),
    )
    op.create_index(
        "ix_medical_records_persona_id",
        "medical_records",
        ["persona_id"],
        unique=True,
    )
    op.create_index(
        "ix_medical_records_grupo_sanguineo",
        "medical_records",
        ["grupo_sanguineo"],
        unique=False,
    )

    # 3. Ensure Medico RBAC role exists
    op.execute(
        sa.text(
            "INSERT INTO roles (nombre, descripcion) "
            "VALUES ('Medico', 'Consulta y actualización de fichas médicas y alertas de salud') "
            "ON CONFLICT (nombre) DO NOTHING"
        )
    )


def downgrade() -> None:
    op.execute(sa.text("DELETE FROM roles WHERE nombre = 'Medico'"))

    op.drop_index(
        "ix_medical_records_grupo_sanguineo", table_name="medical_records"
    )
    op.drop_index(
        "ix_medical_records_persona_id", table_name="medical_records"
    )
    op.drop_table("medical_records")

    op.drop_column("enrollments", "estado_inscripcion")
