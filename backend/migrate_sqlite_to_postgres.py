import sqlite3
import os
import sys
import uuid
from datetime import datetime

# Add backend directory to sys.path
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.database import engine, SessionLocal, Base, check_database_connection
from app.models import (
    Department,
    DepartmentStaff,
    Employee,
    DeviceAsset,
    Task,
    WorkSession,
    ActivityLog,
    NotificationEvent,
    WorkstationAcknowledgment,
    WorkstationRegistry,
    AuthorizedDevice,
    UserSessionRecord
)

def migrate():
    print("=" * 60)
    print("MIGRATING SQLITE (it_desk.db) -> POSTGRESQL (it_support_db)")
    print("=" * 60)

    # 1. Verify PostgreSQL connection
    conn_info = check_database_connection()
    if conn_info.get("status") != "connected":
        print(f"ERROR: Cannot connect to PostgreSQL: {conn_info}")
        sys.exit(1)
    print(f"Connected to PostgreSQL: {conn_info}")

    # 2. Create tables in PostgreSQL if not exist
    print("\nEnsuring all tables exist in PostgreSQL...")
    Base.metadata.create_all(bind=engine)
    print("Tables created / verified in PostgreSQL.")

    # 3. Connect to source SQLite database
    sqlite_path = os.path.join(BACKEND_DIR, "it_desk.db")
    if not os.path.exists(sqlite_path):
        print(f"No SQLite database found at {sqlite_path}. Nothing to migrate.")
        return

    sqlite_conn = sqlite3.connect(sqlite_path)
    sqlite_conn.row_factory = sqlite3.Row
    sq_cur = sqlite_conn.cursor()

    db = SessionLocal()
    try:
        # A. Departments
        sq_depts = sq_cur.execute("SELECT * FROM departments").fetchall()
        print(f"\nMigrating {len(sq_depts)} departments...")
        dept_id_map = {}
        for r in sq_depts:
            existing = db.query(Department).filter(Department.name == r["name"]).first()
            if not existing:
                dept = Department(
                    id=r["id"] or str(uuid.uuid4()),
                    name=r["name"],
                    code=r["code"],
                    description=r["description"] if "description" in r.keys() else None,
                    created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                )
                db.add(dept)
                dept_id_map[dept.name] = dept.id
            else:
                dept_id_map[existing.name] = existing.id
        db.commit()
        print(f"  [OK] Departments in PostgreSQL: {db.query(Department).count()}")

        # Refresh map
        for d in db.query(Department).all():
            dept_id_map[d.name] = d.id

        # B. Department Staff
        sq_staff = sq_cur.execute("SELECT * FROM department_staff").fetchall()
        print(f"\nMigrating {len(sq_staff)} department staff...")
        staff_id_map = {}
        for r in sq_staff:
            existing = db.query(DepartmentStaff).filter(
                DepartmentStaff.name == r["name"],
                DepartmentStaff.department == r["department"]
            ).first()
            dept_id = dept_id_map.get(r["department"])
            if not existing:
                staff = DepartmentStaff(
                    id=r["id"] or str(uuid.uuid4()),
                    name=r["name"],
                    department=r["department"],
                    department_id=dept_id,
                    title=r["title"] if "title" in r.keys() else None,
                    email=r["email"] if "email" in r.keys() else None,
                    is_active=bool(r["is_active"]) if "is_active" in r.keys() else True,
                    created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                )
                db.add(staff)
                staff_id_map[staff.name] = staff.id
            else:
                staff_id_map[existing.name] = existing.id
        db.commit()
        print(f"  [OK] Department Staff in PostgreSQL: {db.query(DepartmentStaff).count()}")

        # Refresh staff map
        for s in db.query(DepartmentStaff).all():
            staff_id_map[s.name] = s.id

        # C. Employees (IT Staff)
        sq_emps = sq_cur.execute("SELECT * FROM employees").fetchall()
        print(f"\nMigrating {len(sq_emps)} IT employees...")
        emp_id_map = {}
        for r in sq_emps:
            existing = db.query(Employee).filter(Employee.name == r["name"]).first()
            if not existing:
                emp = Employee(
                    id=r["id"] or str(uuid.uuid4()),
                    name=r["name"],
                    role=r["role"],
                    department=r["department"] if "department" in r.keys() else "IT Department",
                    avatar_initials=r["avatar_initials"],
                    mac_address=r["mac_address"] if "mac_address" in r.keys() else None,
                    is_active=bool(r["is_active"]) if "is_active" in r.keys() else True,
                    created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                )
                db.add(emp)
                emp_id_map[emp.name] = emp.id
            else:
                emp_id_map[existing.name] = existing.id
        db.commit()
        print(f"  [OK] Employees in PostgreSQL: {db.query(Employee).count()}")

        # D. Device Assets
        sq_devices = sq_cur.execute("SELECT * FROM device_assets").fetchall()
        print(f"\nMigrating {len(sq_devices)} device assets...")
        device_id_map = {}
        for r in sq_devices:
            existing = db.query(DeviceAsset).filter(DeviceAsset.asset_id == r["asset_id"]).first()
            dept_id = dept_id_map.get(r["department"]) if "department" in r.keys() else None
            staff_id = staff_id_map.get(r["assigned_employee"]) if "assigned_employee" in r.keys() else None
            if not existing:
                dev = DeviceAsset(
                    id=r["id"] or str(uuid.uuid4()),
                    asset_id=r["asset_id"],
                    device_type=r["device_type"],
                    brand_model=r["brand_model"] if "brand_model" in r.keys() else None,
                    serial_number=r["serial_number"] if "serial_number" in r.keys() else None,
                    assigned_employee=r["assigned_employee"] if "assigned_employee" in r.keys() else None,
                    assigned_employee_id=staff_id,
                    department=r["department"] if "department" in r.keys() else None,
                    department_id=dept_id,
                    location=r["location"] if "location" in r.keys() else None,
                    status=r["status"] if "status" in r.keys() else "Active",
                    is_active=True,
                    created_at=r["created_at"] if "created_at" in r.keys() else datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                )
                db.add(dev)
                device_id_map[dev.asset_id] = dev.id
            else:
                device_id_map[existing.asset_id] = existing.id
        db.commit()
        print(f"  [OK] Device Assets in PostgreSQL: {db.query(DeviceAsset).count()}")

        # E. Authorized Devices
        sq_auth = sq_cur.execute("SELECT * FROM authorized_devices").fetchall()
        print(f"\nMigrating {len(sq_auth)} authorized devices...")
        for r in sq_auth:
            existing = db.query(AuthorizedDevice).filter(
                AuthorizedDevice.device_name == r["device_name"],
                AuthorizedDevice.mac_address == r["mac_address"]
            ).first()
            if not existing:
                auth = AuthorizedDevice(
                    id=r["id"] or str(uuid.uuid4()),
                    device_name=r["device_name"] if "device_name" in r.keys() else None,
                    mac_address=r["mac_address"] if "mac_address" in r.keys() else None,
                    assigned_technician=r["assigned_technician"] if "assigned_technician" in r.keys() else None,
                    notes=r["notes"] if "notes" in r.keys() else None,
                    is_authorized=bool(r["is_authorized"]) if "is_authorized" in r.keys() else True,
                    created_at=r["created_at"] if "created_at" in r.keys() else datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
                    last_seen_at=r["last_seen_at"] if "last_seen_at" in r.keys() else None
                )
                db.add(auth)
        db.commit()
        print(f"  [OK] Authorized Devices in PostgreSQL: {db.query(AuthorizedDevice).count()}")

        # F. Workstations
        sq_ws = sq_cur.execute("SELECT * FROM workstations").fetchall()
        print(f"\nMigrating {len(sq_ws)} workstations...")
        for r in sq_ws:
            existing = db.query(WorkstationRegistry).filter(WorkstationRegistry.workstation_id == r["workstation_id"]).first()
            if not existing:
                ws = WorkstationRegistry(
                    workstation_id=r["workstation_id"],
                    hostname=r["hostname"],
                    ip_address=r["ip_address"] if "ip_address" in r.keys() else None,
                    mac_address=r["mac_address"] if "mac_address" in r.keys() else None,
                    assigned_tech=r["assigned_tech"] if "assigned_tech" in r.keys() else None,
                    last_seen_at=r["last_seen_at"] if "last_seen_at" in r.keys() else None
                )
                db.add(ws)
        db.commit()
        print(f"  [OK] Workstations in PostgreSQL: {db.query(WorkstationRegistry).count()}")

        # G. Tasks (Tickets)
        sq_tasks = sq_cur.execute("SELECT * FROM tasks").fetchall()
        print(f"\nMigrating {len(sq_tasks)} tasks...")
        for r in sq_tasks:
            existing = db.query(Task).filter(Task.task_number == r["task_number"]).first()
            if not existing:
                dept_id = dept_id_map.get(r["department"])
                dev_id = device_id_map.get(r["asset_id"]) if "asset_id" in r.keys() and r["asset_id"] else None
                staff_id = staff_id_map.get(r["emp_name"])
                tech_id = emp_id_map.get(r["handled_by"]) if "handled_by" in r.keys() and r["handled_by"] else None

                task = Task(
                    id=r["id"] or str(uuid.uuid4()),
                    task_number=r["task_number"],
                    ticket_code=r["ticket_code"] if "ticket_code" in r.keys() else None,
                    date=r["date"],
                    created_at=r["date"] + ":00" if len(r["date"]) == 16 else r["date"],
                    emp_name=r["emp_name"],
                    affected_emp_name=r["emp_name"],
                    reporter_staff_id=staff_id,
                    department=r["department"],
                    department_id=dept_id,
                    device_type=r["device_type"],
                    device_name=r["device_name"] if "device_name" in r.keys() else None,
                    asset_id=r["asset_id"] if "asset_id" in r.keys() else None,
                    device_asset_id=dev_id,
                    problem_title=r["problem_title"] if "problem_title" in r.keys() else None,
                    issue=r["issue"],
                    how_it_was_resolved=r["how_it_was_resolved"] if "how_it_was_resolved" in r.keys() else "",
                    status=r["status"] if "status" in r.keys() else "New",
                    handled_by=r["handled_by"] if "handled_by" in r.keys() else None,
                    assigned_tech_id=tech_id,
                    duration_mins=r["duration_mins"] if "duration_mins" in r.keys() else 0,
                    total_duration_seconds=r["total_duration_seconds"] if "total_duration_seconds" in r.keys() else 0,
                    actual_working_seconds=r["total_duration_seconds"] if "total_duration_seconds" in r.keys() else 0,
                    is_timer_running=bool(r["is_timer_running"]) if "is_timer_running" in r.keys() else False,
                    active_employee_name=r["active_employee_name"] if "active_employee_name" in r.keys() else None,
                    active_session_started_at=r["active_session_started_at"] if "active_session_started_at" in r.keys() else None,
                    priority=r["priority"] if "priority" in r.keys() else "Medium",
                    created_by=r["created_by"] if "created_by" in r.keys() else "IT Staff",
                    source=r["source"] if "source" in r.keys() else "IT Staff",
                    location=r["location"] if "location" in r.keys() else None,
                    contact_info=r["contact_info"] if "contact_info" in r.keys() else None,
                    attachment_filename=r["attachment_filename"] if "attachment_filename" in r.keys() else None,
                    attachment_path=r["attachment_path"] if "attachment_path" in r.keys() else None,
                    resolution_attachment_filename=r["resolution_attachment_filename"] if "resolution_attachment_filename" in r.keys() else None,
                    resolution_attachment_path=r["resolution_attachment_path"] if "resolution_attachment_path" in r.keys() else None,
                    idempotency_key=r["idempotency_key"] if "idempotency_key" in r.keys() else None,
                    version=r["version"] if "version" in r.keys() else 1
                )
                db.add(task)
        db.commit()
        print(f"  [OK] Tasks in PostgreSQL: {db.query(Task).count()}")

        # H. Activity Logs
        sq_logs = sq_cur.execute("SELECT * FROM activity_logs").fetchall()
        print(f"\nMigrating {len(sq_logs)} activity logs...")
        for r in sq_logs:
            existing = db.query(ActivityLog).filter(ActivityLog.id == r["id"]).first()
            if not existing:
                # Ensure referenced task exists in PostgreSQL
                target_task = db.query(Task).filter(Task.id == r["task_id"]).first()
                target_task_id = target_task.id if target_task else None
                if not target_task_id:
                    # If task_id is "system", attach to first task or skip
                    first_t = db.query(Task).first()
                    target_task_id = first_t.id if first_t else None

                if target_task_id:
                    log_item = ActivityLog(
                        id=r["id"] or str(uuid.uuid4()),
                        task_id=target_task_id,
                        task_number=r["task_number"] if "task_number" in r.keys() else None,
                        employee_name=r["employee_name"],
                        workstation=r["workstation"] if "workstation" in r.keys() else None,
                        action=r["action"],
                        description=r["description"],
                        timestamp=r["timestamp"]
                    )
                    db.add(log_item)
        db.commit()
        print(f"  [OK] Activity Logs in PostgreSQL: {db.query(ActivityLog).count()}")

        # I. Notification Events
        sq_notifs = sq_cur.execute("SELECT * FROM notification_events").fetchall()
        print(f"\nMigrating {len(sq_notifs)} notification events...")
        for r in sq_notifs:
            existing = db.query(NotificationEvent).filter(NotificationEvent.id == r["id"]).first()
            if not existing:
                target_task = db.query(Task).filter(Task.id == r["task_id"]).first()
                if target_task:
                    notif = NotificationEvent(
                        id=r["id"] or str(uuid.uuid4()),
                        task_id=target_task.id,
                        task_number=r["task_number"],
                        ticket_code=r["ticket_code"] if "ticket_code" in r.keys() else None,
                        asset_id=r["asset_id"] if "asset_id" in r.keys() else None,
                        event_type=r["event_type"] if "event_type" in r.keys() else "task.created",
                        title=r["title"],
                        description=r["description"] if "description" in r.keys() else None,
                        emp_name=r["emp_name"],
                        department=r["department"],
                        device_type=r["device_type"],
                        device_name=r["device_name"] if "device_name" in r.keys() else None,
                        priority=r["priority"] if "priority" in r.keys() else "Medium",
                        source=r["source"] if "source" in r.keys() else "Department Reporter",
                        created_at=r["created_at"]
                    )
                    db.add(notif)
        db.commit()
        print(f"  [OK] Notification Events in PostgreSQL: {db.query(NotificationEvent).count()}")

        # J. Workstation Acknowledgments
        sq_acks = sq_cur.execute("SELECT * FROM workstation_acknowledgments").fetchall()
        print(f"\nMigrating {len(sq_acks)} workstation acknowledgments...")
        for r in sq_acks:
            existing = db.query(WorkstationAcknowledgment).filter(WorkstationAcknowledgment.id == r["id"]).first()
            if not existing:
                target_notif = db.query(NotificationEvent).filter(NotificationEvent.id == r["notification_id"]).first()
                if target_notif:
                    ack = WorkstationAcknowledgment(
                        id=r["id"] or str(uuid.uuid4()),
                        workstation_id=r["workstation_id"],
                        notification_id=target_notif.id,
                        task_id=r["task_id"],
                        task_number=r["task_number"],
                        is_acknowledged=bool(r["is_acknowledged"]) if "is_acknowledged" in r.keys() else False,
                        acknowledged_at=r["acknowledged_at"] if "acknowledged_at" in r.keys() else None,
                        acknowledged_by=r["acknowledged_by"] if "acknowledged_by" in r.keys() else None
                    )
                    db.add(ack)
        db.commit()
        print(f"  [OK] Workstation Acknowledgments in PostgreSQL: {db.query(WorkstationAcknowledgment).count()}")

        # K. User Sessions
        sq_sessions = sq_cur.execute("SELECT * FROM user_sessions").fetchall()
        print(f"\nMigrating {len(sq_sessions)} user sessions...")
        for r in sq_sessions:
            existing = db.query(UserSessionRecord).filter(UserSessionRecord.token == r["token"]).first()
            if not existing:
                sess = UserSessionRecord(
                    id=r["id"] or str(uuid.uuid4()),
                    token=r["token"],
                    refresh_token=r["refresh_token"],
                    employee_name=r["employee_name"],
                    department=r["department"],
                    role=r["role"] if "role" in r.keys() else "IT Support Specialist",
                    is_admin=bool(r["is_admin"]) if "is_admin" in r.keys() else False,
                    created_at=r["created_at"],
                    expires_at=r["expires_at"],
                    is_revoked=bool(r["is_revoked"]) if "is_revoked" in r.keys() else False
                )
                db.add(sess)
        db.commit()
        print(f"  [OK] User Sessions in PostgreSQL: {db.query(UserSessionRecord).count()}")

        print("\n" + "=" * 60)
        print("ALL EXISTING DATA SUCCESSFULLY MIGRATED TO POSTGRESQL!")
        print("=" * 60)

    except Exception as e:
        db.rollback()
        print(f"\nERROR DURING MIGRATION: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)
    finally:
        db.close()
        sqlite_conn.close()

if __name__ == "__main__":
    migrate()
