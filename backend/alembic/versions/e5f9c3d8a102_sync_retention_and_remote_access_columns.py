"""sync_retention_and_remote_access_columns

Revision ID: e5f9c3d8a102
Revises: d4e8b19a3c20
Create Date: 2026-11-25 10:05:00.000000

"""
from typing import Sequence, Union

from alembic import op
from sqlalchemy import text


# revision identifiers, used by Alembic.
revision: str = 'e5f9c3d8a102'
down_revision: Union[str, Sequence[str], None] = 'd4e8b19a3c20'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

SCHEMA_SYNC_SQLS = [
    "ALTER TABLE departments ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS archived_at VARCHAR(50);",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS archived_by VARCHAR(100);",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS archive_reason TEXT;",
    "ALTER TABLE device_assets ADD COLUMN IF NOT EXISTS device_name VARCHAR(100);",
    "ALTER TABLE device_assets ADD COLUMN IF NOT EXISTS anydesk_id VARCHAR(50);",
    "ALTER TABLE device_assets ADD COLUMN IF NOT EXISTS remote_provider VARCHAR(50) DEFAULT 'anydesk';",
    "ALTER TABLE department_staff ADD COLUMN IF NOT EXISTS anydesk_id VARCHAR(50);",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS anydesk_id VARCHAR(50);",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS remote_provider VARCHAR(50) DEFAULT 'anydesk';",
    "ALTER TABLE user_accounts ADD COLUMN IF NOT EXISTS anydesk_id VARCHAR(50);",
    "ALTER TABLE user_accounts ADD COLUMN IF NOT EXISTS device_name VARCHAR(100);",
    "CREATE INDEX IF NOT EXISTS idx_tasks_is_archived ON tasks(is_archived);",
    "CREATE INDEX IF NOT EXISTS idx_departments_is_active ON departments(is_active);",
    "CREATE INDEX IF NOT EXISTS idx_device_assets_anydesk_id ON device_assets(anydesk_id);",
    "CREATE INDEX IF NOT EXISTS idx_tasks_anydesk_id ON tasks(anydesk_id);",
    "CREATE INDEX IF NOT EXISTS idx_user_accounts_anydesk_id ON user_accounts(anydesk_id);",
]


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == 'postgresql':
        for sql in SCHEMA_SYNC_SQLS:
            bind.execute(text(sql))


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == 'postgresql':
        for sql in [
            "DROP INDEX IF EXISTS idx_user_accounts_anydesk_id;",
            "DROP INDEX IF EXISTS idx_tasks_anydesk_id;",
            "DROP INDEX IF EXISTS idx_device_assets_anydesk_id;",
            "DROP INDEX IF EXISTS idx_departments_is_active;",
            "DROP INDEX IF EXISTS idx_tasks_is_archived;",
            "ALTER TABLE user_accounts DROP COLUMN IF EXISTS device_name;",
            "ALTER TABLE user_accounts DROP COLUMN IF EXISTS anydesk_id;",
            "ALTER TABLE tasks DROP COLUMN IF EXISTS remote_provider;",
            "ALTER TABLE tasks DROP COLUMN IF EXISTS anydesk_id;",
            "ALTER TABLE department_staff DROP COLUMN IF EXISTS anydesk_id;",
            "ALTER TABLE device_assets DROP COLUMN IF EXISTS remote_provider;",
            "ALTER TABLE device_assets DROP COLUMN IF EXISTS anydesk_id;",
            "ALTER TABLE device_assets DROP COLUMN IF EXISTS device_name;",
            "ALTER TABLE tasks DROP COLUMN IF EXISTS archive_reason;",
            "ALTER TABLE tasks DROP COLUMN IF EXISTS archived_by;",
            "ALTER TABLE tasks DROP COLUMN IF EXISTS archived_at;",
            "ALTER TABLE tasks DROP COLUMN IF EXISTS is_archived;",
            "ALTER TABLE departments DROP COLUMN IF EXISTS is_active;",
        ]:
            bind.execute(text(sql))
