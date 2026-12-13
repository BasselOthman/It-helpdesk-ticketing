import os
import json
import uuid
import asyncio
import logging
from datetime import datetime

logger = logging.getLogger("it_desk.lifecycle")

from sqlalchemy import func, text

from ..database import get_db, is_sqlite
from ..models import Department, Employee, UserAccount, Task
from ..migrate import sync_postgres_retention_schema
from ..auth import hash_password
from ..email_service import get_or_create_email_config
from ..backup_service import perform_database_backup, BACKUP_DIR
from .constants import OFFICIAL_DEPARTMENTS
from .websocket_manager import manager

DEFAULT_TEST_ACCOUNTS = [
    {
        "username": "admin",
        "password": "Admin@123",
        "full_name": "IT Admin",
        "department": "IT Management",
        "role": "IT Administrator & Lead",
        "is_admin": True,
    },
]


async def automated_backup_worker():
    """
    Automated Background Backup Worker:
    - Runs daily at 17:00 (5:00 PM) for automated daily snapshots.
    - Runs periodically every 6 hours (configurable via BACKUP_SCHEDULE_HOURS).
    """
    last_6hr_run = datetime.now()
    while True:
        try:
            now = datetime.now()
            today_str = now.strftime("%Y-%m-%d")

            # 1. Daily 5:00 PM (17:00) backup check
            if now.hour >= 17:
                meta_path = os.path.join(BACKUP_DIR, "backups_manifest.json")
                already_done_5pm = False
                if os.path.exists(meta_path):
                    try:
                        with open(meta_path, "r", encoding="utf-8") as f:
                            manifest = json.load(f)
                            for item in manifest:
                                if item.get("date") == today_str and item.get("is_auto_5pm"):
                                    already_done_5pm = True
                                    break
                    except Exception:
                        pass

                if not already_done_5pm:
                    record = perform_database_backup(is_auto_5pm=True, note=f"Daily 5:00 PM Automated Backup ({today_str})")
                    await manager.broadcast("backup.created", record)

            # 2. Periodic Automated Backup
            sched_hours = int(os.getenv("BACKUP_SCHEDULE_HOURS", "6"))
            if (now - last_6hr_run).total_seconds() >= sched_hours * 3600:
                record = perform_database_backup(is_auto_5pm=False, note=f"Periodic {sched_hours}-Hour Automated Backup")
                last_6hr_run = now
                await manager.broadcast("backup.created", record)

        except asyncio.CancelledError:
            break
        except Exception as e:
            logger.error(f"Automated backup worker error: {e}", exc_info=True)

        try:
            await asyncio.sleep(60)
        except asyncio.CancelledError:
            break


async def startup_seed():
    """
    Initializes core database records on startup:
    - 17 Official corporate departments
    - Lead IT Administrator account (Admin)
    - Default corporate user accounts for authentication
    - PostgreSQL task number sequence synchronization
    - Outgoing email delivery configuration
    """
    db = next(get_db())
    try:
        # 0. Ensure Safe Data Retention Schema & Columns (PostgreSQL/SQLite)
        sync_postgres_retention_schema(db)

        # 1. Seed official departments if empty
        if db.query(Department).count() == 0:
            for d in OFFICIAL_DEPARTMENTS:
                dept = Department(
                    id=str(uuid.uuid4()),
                    name=d["name"],
                    code=d["code"],
                    description=d["desc"],
                    created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                )
                db.add(dept)
            db.commit()

        # 2. Ensure Admin (IT Administrator & Lead) is present with hashed password
        admin = db.query(Employee).filter(Employee.name == "Admin").first()
        if not admin:
            admin = Employee(
                id="emp-admin",
                name="Admin",
                role="IT Administrator & Lead",
                department="IT Department",
                avatar_initials="AD",
                mac_address="00:00:00:00:00:01",
                password_hash=hash_password("Admin@123"),
                is_active=True
            )
            db.add(admin)
            db.commit()
        else:
            admin.role = "IT Administrator & Lead"
            admin.is_active = True
            if not admin.password_hash:
                admin.password_hash = hash_password("Admin@123")
            db.commit()

        # 3. Seed and guarantee corporate user accounts for authentication
        for acc in DEFAULT_TEST_ACCOUNTS:
            existing_acc = db.query(UserAccount).filter(
                func.lower(UserAccount.username) == acc["username"].lower()
            ).first()
            if not existing_acc:
                user_obj = UserAccount(
                    username=acc["username"],
                    password_hash=hash_password(acc["password"]),
                    full_name=acc["full_name"],
                    department=acc["department"],
                    role=acc["role"],
                    is_admin=acc["is_admin"],
                    is_active=True,
                    failed_login_attempts=0
                )
                db.add(user_obj)
            else:
                existing_acc.password_hash = hash_password(acc["password"])
                existing_acc.is_active = True
                existing_acc.failed_login_attempts = 0
                existing_acc.locked_until = None
        db.commit()

        # 4. Synchronize PostgreSQL task_number_seq
        if not is_sqlite:
            try:
                max_t = db.query(func.max(Task.task_number)).scalar() or 1000
                db.execute(text(f"CREATE SEQUENCE IF NOT EXISTS task_number_seq START WITH {max_t + 1};"))
                db.execute(text(f"SELECT setval('task_number_seq', {max_t}, true);"))
                db.commit()
            except Exception as e:
                db.rollback()

        # 5. Ensure global Email Configuration singleton exists with defaults
        get_or_create_email_config(db)

    finally:
        db.close()
