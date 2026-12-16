"""Constellation utile : galaxies suivies et annuaire des partenaires

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-16 05:00:00.000000
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = '0008'
down_revision: str | None = '0007'
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column('profiles', sa.Column('partner_visible', sa.Boolean(), server_default='false', nullable=False))
    op.add_column('profiles', sa.Column('partner_pitch', sa.String(length=400), server_default='', nullable=False))
    op.create_table(
        'galaxy_watches',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('name', sa.String(length=160), nullable=False),
        sa.Column('example_ids', postgresql.ARRAY(sa.UUID()), nullable=False),
        sa.Column('hits', sa.Integer(), server_default='0', nullable=False),
        sa.Column('last_checked_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_galaxy_watches_user_id'), 'galaxy_watches', ['user_id'], unique=False)
    op.create_table(
        'partner_contacts',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('sender_id', sa.UUID(), nullable=False),
        sa.Column('recipient_id', sa.UUID(), nullable=False),
        sa.Column('opportunity_id', sa.UUID(), nullable=True),
        sa.Column('message', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['opportunity_id'], ['opportunities.id'], ondelete='SET NULL'),
        sa.ForeignKeyConstraint(['recipient_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['sender_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_partner_contacts_recipient_id'), 'partner_contacts', ['recipient_id'], unique=False)
    op.create_index(op.f('ix_partner_contacts_sender_id'), 'partner_contacts', ['sender_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_partner_contacts_sender_id'), table_name='partner_contacts')
    op.drop_index(op.f('ix_partner_contacts_recipient_id'), table_name='partner_contacts')
    op.drop_table('partner_contacts')
    op.drop_index(op.f('ix_galaxy_watches_user_id'), table_name='galaxy_watches')
    op.drop_table('galaxy_watches')
    op.drop_column('profiles', 'partner_pitch')
    op.drop_column('profiles', 'partner_visible')
