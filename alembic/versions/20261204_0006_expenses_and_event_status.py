"""Phase 8: Expense transactions (egresos) and Event status (ACTIVE / ARCHIVED).

Revision ID: 20261204_0006
Revises: 20261204_0005
Create Date: 2026-12-04 10:42:00
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20261204_0006"
down_revision: Union[str, None] = "20261204_0005"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Event lifecycle status (ACTIVE | ARCHIVED)
    op.add_column(
        "events",
        sa.Column(
            "status",
            sa.String(length=20),
            nullable=False,
            server_default="ACTIVE",
        ),
    )
    op.execute("UPDATE events SET status = 'ARCHIVED' WHERE activo = false")
    op.create_index("ix_events_status", "events", ["status"], unique=False)

    # 2. Operational Expense Transactions (Egresos)
    op.create_table(
        "expense_transactions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("event_id", sa.Integer(), nullable=False),
        sa.Column("amount", sa.Numeric(precision=12, scale=2), nullable=False),
        sa.Column("concept", sa.String(length=255), nullable=False),
        sa.Column("category", sa.String(length=40), nullable=False),
        sa.Column("payment_method", sa.String(length=30), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("receipt_url", sa.String(length=500), nullable=True),
        sa.Column("created_by_id", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "amount > 0", name="ck_expense_transactions_amount_positive"
        ),
        sa.ForeignKeyConstraint(
            ["event_id"], ["events.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["created_by_id"], ["users.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_expense_transactions_event_id",
        "expense_transactions",
        ["event_id"],
        unique=False,
    )
    op.create_index(
        "ix_expense_transactions_category",
        "expense_transactions",
        ["category"],
        unique=False,
    )
    op.create_index(
        "ix_expense_transactions_event_category",
        "expense_transactions",
        ["event_id", "category"],
        unique=False,
    )
    op.create_index(
        "ix_expense_transactions_event_date",
        "expense_transactions",
        ["event_id", "date"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_expense_transactions_event_date", table_name="expense_transactions"
    )
    op.drop_index(
        "ix_expense_transactions_event_category",
        table_name="expense_transactions",
    )
    op.drop_index(
        "ix_expense_transactions_category", table_name="expense_transactions"
    )
    op.drop_index(
        "ix_expense_transactions_event_id", table_name="expense_transactions"
    )
    op.drop_table("expense_transactions")

    op.drop_index("ix_events_status", table_name="events")
    op.drop_column("events", "status")
