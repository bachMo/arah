"""« En bref » structuré : étapes pour postuler et traductions des conditions

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-16 01:30:00.000000
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0007'
down_revision: str | None = '0006'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        'opportunities',
        sa.Column('apply_steps', postgresql.ARRAY(sa.Text()), server_default='{}', nullable=False),
    )
    op.add_column(
        'opportunities',
        sa.Column('brief_i18n', postgresql.JSONB(astext_type=sa.Text()), server_default='{}', nullable=False),
    )


def downgrade() -> None:
    op.drop_column('opportunities', 'brief_i18n')
    op.drop_column('opportunities', 'apply_steps')
