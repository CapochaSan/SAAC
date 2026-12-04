"""Phase 7 multi-camp access control, invitations, event location, and Google OAuth fields.

Revision ID: 20261204_0005
Revises: 20261203_0004
Create Date: 2026-12-04 09:50:00.000000

"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "20261204_0005"
down_revision: Union[str, None] = "20261203_0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Google OAuth columns on users
    op.add_column(
        "users",
        sa.Column("avatar_url", sa.String(length=500), nullable=True),
    )
    op.add_column(
        "users",
        sa.Column("google_sub", sa.String(length=128), nullable=True),
    )
    op.create_index(
        "ix_users_google_sub", "users", ["google_sub"], unique=True
    )

    # 2. Location & creator columns on events
    op.add_column(
        "events",
        sa.Column("ubicacion", sa.String(length=255), nullable=True),
    )
    op.add_column(
        "events",
        sa.Column("creado_por_id", sa.Integer(), nullable=True),
    )
    op.create_foreign_key(
        "fk_events_creado_por_id_users",
        "events",
        "users",
        ["creado_por_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_events_creado_por_id", "events", ["creado_por_id"], unique=False
    )

    # 3. Multitenant User <-> Event role mapping
    op.create_table(
        "user_event_roles",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("evento_id", sa.Integer(), nullable=False),
        sa.Column(
            "rol_evento_acceso",
            sa.String(length=50),
            nullable=False,
            server_default="Profe",
        ),
        sa.Column(
            "es_creador",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column("invitado_por_id", sa.Integer(), nullable=True),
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
            ["invitado_por_id"], ["users.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "user_id", "evento_id", name="uq_user_event_roles_user_evento"
        ),
    )
    op.create_index(
        "ix_user_event_roles_user_id",
        "user_event_roles",
        ["user_id"],
        unique=False,
    )
    op.create_index(
        "ix_user_event_roles_evento_id",
        "user_event_roles",
        ["evento_id"],
        unique=False,
    )

    # 4. Email invitations for camp collaborators
    op.create_table(
        "event_invitations",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("evento_id", sa.Integer(), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column(
            "rol_evento_acceso",
            sa.String(length=50),
            nullable=False,
            server_default="Profe",
        ),
        sa.Column(
            "estado",
            sa.String(length=30),
            nullable=False,
            server_default="PENDING",
        ),
        sa.Column("invitado_por_id", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["evento_id"], ["events.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["invitado_por_id"], ["users.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "evento_id", "email", name="uq_event_invitations_evento_email"
        ),
    )
    op.create_index(
        "ix_event_invitations_evento_id",
        "event_invitations",
        ["evento_id"],
        unique=False,
    )
    op.create_index(
        "ix_event_invitations_email",
        "event_invitations",
        ["email"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_event_invitations_email", table_name="event_invitations")
    op.drop_index(
        "ix_event_invitations_evento_id", table_name="event_invitations"
    )
    op.drop_table("event_invitations")

    op.drop_index("ix_user_event_roles_evento_id", table_name="user_event_roles")
    op.drop_index("ix_user_event_roles_user_id", table_name="user_event_roles")
    op.drop_table("user_event_roles")

    op.drop_index("ix_events_creado_por_id", table_name="events")
    op.drop_constraint(
        "fk_events_creado_por_id_users", "events", type_="foreignkey"
    )
    op.drop_column("events", "creado_por_id")
    op.drop_column("events", "ubicacion")

    op.drop_index("ix_users_google_sub", table_name="users")
    op.drop_column("users", "google_sub")
    op.drop_column("users", "avatar_url")
