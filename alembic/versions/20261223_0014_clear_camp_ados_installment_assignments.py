"""Clear implicit/existing installment plan assignments for Campa ADOS RDV 2026.

Revision ID: 20261223_0014
Revises: 20261223_0013
Create Date: 2026-12-23
"""

from alembic import op
import sqlalchemy as sa

revision = "20261223_0014"
down_revision = "20261223_0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    bind.execute(
        sa.text(
            """
            DELETE FROM enrollment_installments
            WHERE inscripcion_id IN (
                SELECT e.id
                FROM enrollments e
                JOIN events ev ON ev.id = e.evento_id
                WHERE LOWER(ev.nombre) LIKE '%campa ados rdv 2026%'
            )
            """
        )
    )
    bind.execute(
        sa.text(
            """
            UPDATE enrollments
            SET installment_template_id = NULL
            WHERE evento_id IN (
                SELECT id
                FROM events
                WHERE LOWER(nombre) LIKE '%campa ados rdv 2026%'
            )
            """
        )
    )


def downgrade() -> None:
    pass
