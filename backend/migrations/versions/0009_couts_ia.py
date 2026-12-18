"""Coûts de l'IA : coût estimé ou réel, identifiant de génération

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-18 04:00:00.000000
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = '0009'
down_revision: str | None = '0008'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('llm_calls', sa.Column('cost_estimated', sa.Boolean(), server_default='false', nullable=False))
    op.add_column('llm_calls', sa.Column('generation_id', sa.String(length=120), server_default='', nullable=False))
    op.create_index('ix_llm_calls_purpose_created', 'llm_calls', ['purpose', 'created_at'])


def downgrade() -> None:
    op.drop_index('ix_llm_calls_purpose_created', table_name='llm_calls')
    op.drop_column('llm_calls', 'generation_id')
    op.drop_column('llm_calls', 'cost_estimated')
