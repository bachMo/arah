"""Dons vérifiés automatiquement : numéro du donateur, référence prestataire et notifications reçues

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-15 22:40:00.000000
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0005'
down_revision: str | None = '0004'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('donations', sa.Column('payer_phone', sa.String(length=20), server_default='', nullable=False))
    op.add_column('donations', sa.Column('provider_ref', sa.String(length=120), nullable=True))
    op.create_unique_constraint('uq_donations_provider_ref', 'donations', ['provider_ref'])
    op.create_table(
        'payment_notices',
        sa.Column('id', postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column('method', sa.String(length=20), nullable=False, server_default=''),
        sa.Column('amount_xof', sa.BigInteger(), nullable=True),
        sa.Column('payer_phone', sa.String(length=20), nullable=False, server_default=''),
        sa.Column('payer_name', sa.String(length=120), nullable=False, server_default=''),
        sa.Column('reference', sa.String(length=120), nullable=False, server_default=''),
        sa.Column('sender', sa.String(length=120), nullable=False, server_default=''),
        sa.Column('raw_text', sa.Text(), nullable=False, server_default=''),
        sa.Column('fingerprint', sa.String(length=64), nullable=False, unique=True),
        sa.Column('status', sa.String(length=24), nullable=False, server_default='unmatched'),
        sa.Column(
            'donation_id', postgresql.UUID(as_uuid=True), sa.ForeignKey('donations.id', ondelete='SET NULL'),
            nullable=True,
        ),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
    )
    op.create_index('ix_payment_notices_status', 'payment_notices', ['status'])
    op.create_index('ix_payment_notices_donation_id', 'payment_notices', ['donation_id'])


def downgrade() -> None:
    op.drop_index('ix_payment_notices_donation_id', table_name='payment_notices')
    op.drop_index('ix_payment_notices_status', table_name='payment_notices')
    op.drop_table('payment_notices')
    op.drop_constraint('uq_donations_provider_ref', 'donations', type_='unique')
    op.drop_column('donations', 'provider_ref')
    op.drop_column('donations', 'payer_phone')
