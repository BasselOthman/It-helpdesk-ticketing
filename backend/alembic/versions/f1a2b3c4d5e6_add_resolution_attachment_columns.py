"""add_resolution_attachment_columns

Revision ID: f1a2b3c4d5e6
Revises: e5f9c3d8a102
Create Date: 2026-12-02 10:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
from sqlalchemy import text


# revision identifiers, used by Alembic.
revision: str = 'f1a2b3c4d5e6'
down_revision: Union[str, Sequence[str], None] = 'e5f9c3d8a102'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == 'postgresql':
        bind.execute(text("ALTER TABLE tasks ADD COLUMN IF NOT EXISTS resolution_attachment_filename VARCHAR(255);"))
        bind.execute(text("ALTER TABLE tasks ADD COLUMN IF NOT EXISTS resolution_attachment_path VARCHAR(255);"))


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == 'postgresql':
        bind.execute(text("ALTER TABLE tasks DROP COLUMN IF EXISTS resolution_attachment_path;"))
        bind.execute(text("ALTER TABLE tasks DROP COLUMN IF EXISTS resolution_attachment_filename;"))
