import sqlite3
import os
import logging
from sqlalchemy import text
from .database import engine, Base, SessionLocal, is_sqlite

logger = logging.getLogger("it_desk.migrate")

POSTGRES_RETENTION_AND_REMOTE_SQLS = [
    "ALTER TABLE departments ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT FALSE;",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS archived_at VARCHAR(50);",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS archived_by VARCHAR(100);",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS archive_reason TEXT;",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS resolution_attachment_filename VARCHAR(255);",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS resolution_attachment_path VARCHAR(255);",
    "ALTER TABLE device_assets ADD COLUMN IF NOT EXISTS device_name VARCHAR(100);",
    "ALTER TABLE device_assets ADD COLUMN IF NOT EXISTS ip_address VARCHAR(50);",
    "ALTER TABLE device_assets ADD COLUMN IF NOT EXISTS anydesk_id VARCHAR(50);",
    "ALTER TABLE device_assets ADD COLUMN IF NOT EXISTS remote_provider VARCHAR(50) DEFAULT 'anydesk';",
    "ALTER TABLE department_staff ADD COLUMN IF NOT EXISTS anydesk_id VARCHAR(50);",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS ip_address VARCHAR(50);",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS anydesk_id VARCHAR(50);",
    "ALTER TABLE tasks ADD COLUMN IF NOT EXISTS remote_provider VARCHAR(50) DEFAULT 'anydesk';",
    "ALTER TABLE user_accounts ADD COLUMN IF NOT EXISTS ip_address VARCHAR(50);",
    "ALTER TABLE user_accounts ADD COLUMN IF NOT EXISTS anydesk_id VARCHAR(50);",
    "ALTER TABLE user_accounts ADD COLUMN IF NOT EXISTS device_name VARCHAR(100);",
    "CREATE INDEX IF NOT EXISTS idx_tasks_is_archived ON tasks(is_archived);",
    "CREATE INDEX IF NOT EXISTS idx_departments_is_active ON departments(is_active);",
    "CREATE INDEX IF NOT EXISTS idx_device_assets_anydesk_id ON device_assets(anydesk_id);",
    "CREATE INDEX IF NOT EXISTS idx_tasks_anydesk_id ON tasks(anydesk_id);",
    "CREATE INDEX IF NOT EXISTS idx_user_accounts_anydesk_id ON user_accounts(anydesk_id);",
    # Upgrade Foreign Keys to RESTRICT (Historical references never nullified)
    "ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_assigned_tech_id_fkey;",
    "ALTER TABLE tasks ADD CONSTRAINT tasks_assigned_tech_id_fkey FOREIGN KEY (assigned_tech_id) REFERENCES employees(id) ON DELETE RESTRICT;",
    "ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_resolving_tech_id_fkey;",
    "ALTER TABLE tasks ADD CONSTRAINT tasks_resolving_tech_id_fkey FOREIGN KEY (resolving_tech_id) REFERENCES employees(id) ON DELETE RESTRICT;",
    "ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_reporter_staff_id_fkey;",
    "ALTER TABLE tasks ADD CONSTRAINT tasks_reporter_staff_id_fkey FOREIGN KEY (reporter_staff_id) REFERENCES department_staff(id) ON DELETE RESTRICT;",
    "ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_department_id_fkey;",
    "ALTER TABLE tasks ADD CONSTRAINT tasks_department_id_fkey FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE RESTRICT;",
    "ALTER TABLE work_sessions DROP CONSTRAINT IF EXISTS work_sessions_technician_id_fkey;",
    "ALTER TABLE work_sessions ADD CONSTRAINT work_sessions_technician_id_fkey FOREIGN KEY (technician_id) REFERENCES employees(id) ON DELETE RESTRICT;",
    "ALTER TABLE department_staff DROP CONSTRAINT IF EXISTS department_staff_department_id_fkey;",
    "ALTER TABLE department_staff ADD CONSTRAINT department_staff_department_id_fkey FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE RESTRICT;",
    "ALTER TABLE device_assets DROP CONSTRAINT IF EXISTS device_assets_department_id_fkey;",
    "ALTER TABLE device_assets ADD CONSTRAINT device_assets_department_id_fkey FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE RESTRICT;",
    "ALTER TABLE user_accounts DROP CONSTRAINT IF EXISTS user_accounts_department_id_fkey;",
    "ALTER TABLE user_accounts ADD CONSTRAINT user_accounts_department_id_fkey FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE RESTRICT;",
]


def sync_postgres_retention_schema(db):
    """Idempotently add retention, remote-access, resolution attachment, and FK RESTRICT constraints."""
    if is_sqlite:
        try:
            existing_cols = {
                row[1] for row in db.execute(text("PRAGMA table_info(tasks)")).fetchall()
            }
            for col_name, col_type in [
                ("resolution_attachment_filename", "TEXT"),
                ("resolution_attachment_path", "TEXT"),
            ]:
                if col_name not in existing_cols:
                    db.execute(text(f"ALTER TABLE tasks ADD COLUMN {col_name} {col_type}"))
            db.commit()
        except Exception as e:
            db.rollback()
            logger.info(f"SQLite schema sync notice: {e}")
        return
    try:
        for r_sql in POSTGRES_RETENTION_AND_REMOTE_SQLS:
            db.execute(text(r_sql))
        db.commit()
        logger.info("Successfully verified & applied retention constraints to PostgreSQL.")
    except Exception as e:
        db.rollback()
        logger.info(f"Retention migration notice: {e}")


def run_migration():
    print("Creating all tables via SQLAlchemy metadata...")
    Base.metadata.create_all(bind=engine)

    if not is_sqlite:
        db = SessionLocal()
        try:
            sync_postgres_retention_schema(db)
            print("PostgreSQL schema & retention migration complete!")
        finally:
            db.close()

    # For SQLite, ensure columns are added if the table already existed
    db_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "it_desk.db")
    if os.path.exists(db_path):
        conn = sqlite3.connect(db_path)
        cursor = conn.cursor()
        columns = [row[1] for row in cursor.execute("PRAGMA table_info(tasks)").fetchall()]
        
        new_columns = [
            ("source", "TEXT DEFAULT 'IT Staff'"),
            ("device_name", "TEXT"),
            ("problem_title", "TEXT"),
            ("location", "TEXT"),
            ("contact_info", "TEXT"),
            ("attachment_filename", "TEXT"),
            ("attachment_path", "TEXT"),
            ("resolution_attachment_filename", "TEXT"),
            ("resolution_attachment_path", "TEXT"),
            ("idempotency_key", "TEXT"),
            ("ip_address", "TEXT"),
            ("anydesk_id", "TEXT"),
            ("remote_provider", "TEXT DEFAULT 'anydesk'"),
        ]
        
        for col_name, col_type in new_columns:
            if col_name not in columns:
                print(f"Adding column '{col_name}' to tasks table...")
                cursor.execute(f"ALTER TABLE tasks ADD COLUMN {col_name} {col_type}")

        cursor.execute("CREATE UNIQUE INDEX IF NOT EXISTS ix_tasks_idempotency_key ON tasks (idempotency_key) WHERE idempotency_key IS NOT NULL")
        
        # Check device_assets
        dev_cols = [row[1] for row in cursor.execute("PRAGMA table_info(device_assets)").fetchall()]
        dev_new_cols = [
            ("device_name", "TEXT"),
            ("ip_address", "TEXT"),
            ("anydesk_id", "TEXT"),
            ("remote_provider", "TEXT DEFAULT 'anydesk'"),
        ]
        for col_name, col_type in dev_new_cols:
            if col_name not in dev_cols:
                print(f"Adding column '{col_name}' to device_assets table...")
                cursor.execute(f"ALTER TABLE device_assets ADD COLUMN {col_name} {col_type}")

        # Check department_staff
        staff_cols = [row[1] for row in cursor.execute("PRAGMA table_info(department_staff)").fetchall()]
        if "anydesk_id" not in staff_cols:
            print("Adding column 'anydesk_id' to department_staff table...")
            cursor.execute("ALTER TABLE department_staff ADD COLUMN anydesk_id TEXT")

        # Check user_accounts
        user_cols = [row[1] for row in cursor.execute("PRAGMA table_info(user_accounts)").fetchall()]
        if "ip_address" not in user_cols:
            print("Adding column 'ip_address' to user_accounts table...")
            cursor.execute("ALTER TABLE user_accounts ADD COLUMN ip_address TEXT")
        if "anydesk_id" not in user_cols:
            print("Adding column 'anydesk_id' to user_accounts table...")
            cursor.execute("ALTER TABLE user_accounts ADD COLUMN anydesk_id TEXT")
        if "device_name" not in user_cols:
            print("Adding column 'device_name' to user_accounts table...")
            cursor.execute("ALTER TABLE user_accounts ADD COLUMN device_name TEXT")

        conn.commit()
        conn.close()
        print("SQLite column migration complete!")

if __name__ == "__main__":
    run_migration()
