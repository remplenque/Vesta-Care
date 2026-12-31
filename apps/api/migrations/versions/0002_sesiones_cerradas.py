"""sesiones cerradas

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-31 16:00:00
"""
from __future__ import annotations

import sqlalchemy as sa
import vesta.core.db
from alembic import op

revision = '0002'
down_revision = '0001'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table('sesiones_cerradas',
    sa.Column('jti', sa.String(length=32), nullable=False),
    sa.Column('vence_en', vesta.core.db.UTCDateTime(timezone=True), nullable=False),
    sa.PrimaryKeyConstraint('jti')
    )
    with op.batch_alter_table('sesiones_cerradas', schema=None) as batch_op:
        batch_op.create_index(batch_op.f('ix_sesiones_cerradas_vence_en'), ['vence_en'], unique=False)


def downgrade() -> None:
    with op.batch_alter_table('sesiones_cerradas', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_sesiones_cerradas_vence_en'))
    op.drop_table('sesiones_cerradas')
