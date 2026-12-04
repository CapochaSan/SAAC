"""Phase 9: Add team/subgroup color customization column to group_assignments.

Revision ID: 20261204_0007
Revises: 20261204_0006
Create Date: 2026-12-04 11:20:00
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "20261204_0007"
down_revision: Union[str, None] = "20261204_0006"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "group_assignments",
        sa.Column("color", sa.String(length=30), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("group_assignments", "color")
