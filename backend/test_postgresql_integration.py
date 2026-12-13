import sys
import os
import time
import uuid
import asyncio
from datetime import datetime
from concurrent.futures import ThreadPoolExecutor

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from sqlalchemy import func
from fastapi.testclient import TestClient
from app.main import app
from app.database import engine, SessionLocal, check_database_connection
from app.models import (
    Task, 
    Department, 
    DepartmentStaff, 
    DeviceAsset, 
    Employee, 
    WorkSession, 
    ActivityLog, 
    NotificationEvent, 
    WorkstationAcknowledgment
)
from app.backup_service import perform_database_backup, restore_database_backup, BACKUP_DIR

client = TestClient(app)

def run_all_tests():
    print("=" * 70)
    print("RUNNING COMPREHENSIVE POSTGRESQL INTEGRATION TEST SUITE (17 TESTS)")
    print("=" * 70)

    # Authenticate test client with admin credentials for RBAC-protected endpoints
    login_res = client.post("/api/auth/login", json={"username": "admin", "password": "Admin@123"})
    if login_res.status_code == 200:
        token = login_res.json().get("access_token")
        client.headers["Authorization"] = f"Bearer {token}"

    test_results = {}

    # -------------------------------------------------------------
    # Test 1: PostgreSQL connection
    # -------------------------------------------------------------
    print("\n[TEST 1] Testing PostgreSQL Connection & Pooling...")
    conn_info = check_database_connection()
    assert conn_info.get("status") == "connected", f"Connection failed: {conn_info}"
    assert conn_info.get("dialect") == "postgresql", f"Dialect not PostgreSQL: {conn_info}"
    assert conn_info.get("database") in ["it_support_db", "it_support_test_db"]
    print(f"  [PASS] Connected to PostgreSQL '{conn_info['database']}' at {conn_info['host']} with pool size {conn_info['pool_size']}")
    test_results["1. PostgreSQL Connection"] = "PASSED"

    # -------------------------------------------------------------
    # Test 2: Database creation and migrations
    # -------------------------------------------------------------
    print("\n[TEST 2] Verifying Database Tables and Migration State...")
    db = SessionLocal()
    try:
        tables_to_verify = [
            Department, DepartmentStaff, DeviceAsset, Employee, 
            Task, WorkSession, ActivityLog, NotificationEvent, 
            WorkstationAcknowledgment
        ]
        for tbl in tables_to_verify:
            count = db.query(tbl).count()
            print(f"  [OK] Table '{tbl.__tablename__}': {count} rows")
        test_results["2. Database Creation & Migrations"] = "PASSED"
    finally:
        db.close()

    # -------------------------------------------------------------
    # Test 3: Creating a ticket through Department Reporter
    # -------------------------------------------------------------
    print("\n[TEST 3] Creating a Ticket via Department Reporter API...")
    # Ensure reporting employee exists in department_staff
    db_setup = SessionLocal()
    try:
        ahmed = db_setup.query(DepartmentStaff).filter(func.lower(DepartmentStaff.name) == "ahmed mohamed").first()
        if not ahmed:
            dept_fin = db_setup.query(Department).filter(Department.name == "Finance Management").first()
            ahmed = DepartmentStaff(
                id=str(uuid.uuid4()),
                name="Ahmed Mohamed",
                department="Finance Management",
                department_id=dept_fin.id if dept_fin else None,
                title="Accountant",
                is_active=True
            )
            db_setup.add(ahmed)
            db_setup.commit()
    finally:
        db_setup.close()

    reporter_payload = {
        "emp_name": "Ahmed Mohamed",
        "department": "Finance Management",
        "device_type": "Printer",
        "asset_id": "PRN-002",
        "device_name": "Canon Accounting Printer",
        "problem_title": "Paper jam in tray 2 and toner low",
        "problem_description": "The printer displays paper jam in tray 2 every time a batch of invoices is printed.",
        "category": "Hardware / Printer",
        "priority": "High",
        "location": "Finance Office 2nd Floor",
        "contact_info": "Ext. 204"
    }
    res3 = client.post("/api/department-reports", json=reporter_payload)
    assert res3.status_code == 200, f"Submission failed: {res3.text}"
    data3 = res3.json()
    assert data3["success"] is True
    ticket1_id = data3["task_id"]
    ticket1_num = data3["task_number"]
    ticket1_code = data3["ticket_code"]
    notif1_id = data3["notification_id"]
    print(f"  [PASS] Ticket created: Number={ticket1_num}, Reference={ticket1_code}, ID={ticket1_id}")
    test_results["3. Ticket Creation via Department Reporter"] = "PASSED"

    # -------------------------------------------------------------
    # Test 4: Retrieving the same ticket through IT Desk
    # -------------------------------------------------------------
    print("\n[TEST 4] Retrieving Ticket via IT Desk API...")
    res4 = client.get(f"/api/tasks/{ticket1_id}")
    assert res4.status_code == 200, f"Fetch failed: {res4.text}"
    data4 = res4.json()
    assert data4["id"] == ticket1_id
    assert data4["emp_name"] == "Ahmed Mohamed"
    assert data4["department"] == "Finance Management"
    assert data4["asset_id"] == "PRN-002"
    assert data4["status"] == "New"
    print(f"  [PASS] Retrieved ticket #{data4['task_number']} [{data4['ticket_code']}] successfully.")
    test_results["4. Ticket Retrieval through IT Desk"] = "PASSED"

    # -------------------------------------------------------------
    # Test 5: Correct ticket reference generation
    # -------------------------------------------------------------
    print("\n[TEST 5] Validating Intelligent Ticket Reference Pattern...")
    # Expected format: IT-<DEPT>-YYYYMMDD-HHMM-<SEQ3>
    # e.g., IT-FIN-20261111-0935-001
    today_str = datetime.now().strftime("%Y%m%d")
    assert ticket1_code.startswith(f"IT-FIN-{today_str}-"), f"Reference {ticket1_code} does not match department and date prefix"
    parts = ticket1_code.split("-")
    assert len(parts) in (5, 6), f"Reference {ticket1_code} should have 5 or 6 parts separated by hyphens"
    assert parts[0] == "IT"
    assert parts[1] == "FIN"
    assert len(parts[2]) == 8  # YYYYMMDD
    assert len(parts[3]) == 4  # HHMM
    assert len(parts[4]) in (2, 3)  # Sequence / Device ID e.g. 02 or 001
    print(f"  [PASS] Intelligent ticket reference format verified: {ticket1_code}")
    test_results["5. Intelligent Ticket Reference Generation"] = "PASSED"

    # -------------------------------------------------------------
    # Test 6: Correct department and employee relationships
    # -------------------------------------------------------------
    print("\n[TEST 6] Validating Department and Staff Foreign Key Relationships...")
    db = SessionLocal()
    try:
        t_obj = db.query(Task).filter(Task.id == ticket1_id).first()
        assert t_obj is not None
        assert t_obj.department_id is not None
        assert t_obj.department_rel is not None
        assert t_obj.department_rel.name == "Finance Management"
        assert t_obj.reporter_staff_rel is not None
        assert t_obj.reporter_staff_rel.name == "Ahmed Mohamed"
        print(f"  [PASS] Foreign keys linked: Department ID={t_obj.department_id} ({t_obj.department_rel.name}), Reporter Staff ID={t_obj.reporter_staff_id}")
        test_results["6. Department & Staff Relationships"] = "PASSED"
    finally:
        db.close()

    # -------------------------------------------------------------
    # Test 7: Linking tickets to existing devices (No duplicate records)
    # -------------------------------------------------------------
    print("\n[TEST 7] Linking Second Ticket to Existing Device (PRN-002)...")
    db = SessionLocal()
    try:
        dev_count_before = db.query(DeviceAsset).filter(DeviceAsset.asset_id == "PRN-002").count()
        assert dev_count_before == 1, "PRN-002 should exist as 1 permanent record"
    finally:
        db.close()

    # Submit second problem on the exact same printer PRN-002
    res7 = client.post("/api/department-reports", json={
        "emp_name": "Mona Youssef",
        "department": "Finance Management",
        "device_type": "Printer",
        "asset_id": "PRN-002",
        "problem_title": "Printer producing faint lines on invoices",
        "problem_description": "Laser drum needs cleaning or replacement.",
        "priority": "Medium"
    })
    assert res7.status_code == 200
    ticket2_id = res7.json()["task_id"]

    db = SessionLocal()
    try:
        dev_count_after = db.query(DeviceAsset).filter(DeviceAsset.asset_id == "PRN-002").count()
        assert dev_count_after == 1, "Duplicate device record was erroneously created!"

        t1 = db.query(Task).filter(Task.id == ticket1_id).first()
        t2 = db.query(Task).filter(Task.id == ticket2_id).first()
        assert t1.device_asset_id == t2.device_asset_id, "Both tickets should link to the exact same DeviceAsset record"
        
        # Test device history endpoint
        res_hist = client.get("/api/device-assets/PRN-002/history")
        assert res_hist.status_code == 200
        hist_tasks = res_hist.json()
        hist_ids = [t["id"] for t in hist_tasks]
        assert ticket1_id in hist_ids and ticket2_id in hist_ids
        print(f"  [PASS] Device PRN-002 has {len(hist_tasks)} associated tickets in its permanent history (Zero duplicates).")
        test_results["7. Device Linking & History (No Duplicates)"] = "PASSED"
    finally:
        db.close()

    # -------------------------------------------------------------
    # Test 8: Assigning tickets to technicians
    # -------------------------------------------------------------
    print("\n[TEST 8] Assigning Ticket to Technician...")
    res8 = client.patch(f"/api/tasks/{ticket1_id}", json={
        "handled_by": "Admin",
        "priority": "High"
    })
    assert res8.status_code == 200
    assert res8.json()["handled_by"] == "Admin"
    print("  [PASS] Assigned ticket to technician 'Admin'.")
    test_results["8. Ticket Assignment to Technician"] = "PASSED"

    # -------------------------------------------------------------
    # Test 9: Starting, pausing, and resuming work sessions
    # -------------------------------------------------------------
    print("\n[TEST 9] Testing Work Sessions: Start, Pause, Resume...")
    # A. Start
    res_start = client.post(f"/api/tasks/{ticket1_id}/start", json={
        "employee_name": "Admin",
        "workstation": "IT-PC-03-admin"
    })
    assert res_start.status_code == 200
    d_start = res_start.json()
    assert d_start["status"] == "In Progress"
    assert d_start["is_timer_running"] is True
    print("  -> Work session started: status='In Progress', timer=running")

    # Simulate brief active work
    time.sleep(1.2)

    # B. Pause
    res_pause = client.post(f"/api/tasks/{ticket1_id}/pause", json={"workstation": "IT-PC-03-admin"})
    assert res_pause.status_code == 200
    d_pause = res_pause.json()
    assert d_pause["status"] == "On Hold"
    assert d_pause["is_timer_running"] is False
    print("  -> Work session paused: status='On Hold', timer=paused")

    # C. Resume
    res_resume = client.post(f"/api/tasks/{ticket1_id}/start", json={
        "employee_name": "Admin",
        "workstation": "IT-PC-03-admin"
    })
    assert res_resume.status_code == 200
    d_resume = res_resume.json()
    assert d_resume["status"] == "In Progress"
    assert d_resume["is_timer_running"] is True
    print("  -> Work session resumed: status='In Progress'")
    test_results["9. Start, Pause & Resume Work Sessions"] = "PASSED"

    # -------------------------------------------------------------
    # Test 10 & 11: Resolving a ticket, recording resolver & description
    # -------------------------------------------------------------
    print("\n[TEST 10 & 11] Resolving Ticket & Recording Resolution Details...")
    resolution_text = "Replaced pickup roller in tray 2, cleared debris, and replaced cyan toner cartridge. Tested 5 test prints successfully."
    res_comp = client.post(f"/api/tasks/{ticket1_id}/complete", json={
        "handled_by": "Admin",
        "how_it_was_resolved": resolution_text,
        "workstation": "IT-PC-03-admin",
        "confirmed": True
    })
    assert res_comp.status_code == 200
    d_comp = res_comp.json()
    assert d_comp["status"] == "Completed"
    assert d_comp["is_timer_running"] is False
    assert d_comp["resolved_by"] == "Admin"
    assert d_comp["how_it_was_resolved"] == resolution_text
    print(f"  [PASS] Ticket resolved by '{d_comp['resolved_by']}'. Status: {d_comp['status']}")
    test_results["10. Resolving Ticket & Recording Resolver"] = "PASSED"
    test_results["11. Recording Resolution Description"] = "PASSED"

    # -------------------------------------------------------------
    # Test 12: Correct working-time and elapsed-time calculations
    # -------------------------------------------------------------
    print("\n[TEST 12] Verifying Working-Time and Elapsed-Time Calculations...")
    db = SessionLocal()
    try:
        resolved_task = db.query(Task).filter(Task.id == ticket1_id).first()
        assert resolved_task.resolved_at is not None
        assert resolved_task.total_elapsed_seconds >= 0
        assert resolved_task.actual_working_seconds >= 1
        print(f"  [PASS] Actual working time: {resolved_task.actual_working_seconds}s ({resolved_task.duration_mins} mins)")
        print(f"  [PASS] Total elapsed time: {resolved_task.total_elapsed_seconds}s from ticket creation to resolution")
        test_results["12. Working-Time vs Elapsed-Time Calculations"] = "PASSED"
    finally:
        db.close()

    # -------------------------------------------------------------
    # Test 13: Complete ticket activity history
    # -------------------------------------------------------------
    print("\n[TEST 13] Verifying Complete Ticket Activity Audit Trail...")
    db = SessionLocal()
    try:
        logs = db.query(ActivityLog).filter(ActivityLog.task_id == ticket1_id).order_by(ActivityLog.timestamp.asc()).all()
        actions = [log.action for log in logs]
        print(f"  Audit trail recorded {len(logs)} actions: {actions}")
        assert "Department Report" in actions or "Task Created" in actions
        assert "Work Started" in actions
        assert "Work Paused" in actions
        assert "Work Resumed" in actions
        assert "Task Completed" in actions
        test_results["13. Ticket Activity History & Audit Trail"] = "PASSED"
    finally:
        db.close()

    # -------------------------------------------------------------
    # Test 14: Persistent notification-event creation & per-workstation ACK
    # -------------------------------------------------------------
    print("\n[TEST 14] Testing Persistent Notifications & Per-Workstation Acknowledgment...")
    db = SessionLocal()
    try:
        notif_record = db.query(NotificationEvent).filter(NotificationEvent.id == notif1_id).first()
        assert notif_record is not None
        assert notif_record.ticket_code == ticket1_code
    finally:
        db.close()

    # Workstation 1 acknowledges
    res_ack = client.post(f"/api/notifications/{notif1_id}/acknowledge", json={
        "workstation_id": "IT-PC-01-ABDULLAH",
        "acknowledged_by": "Abdullah"
    })
    assert res_ack.status_code == 200

    # Query notifications for Workstation 1 (should show is_acknowledged = True)
    res_n1 = client.get("/api/notifications?workstation_id=IT-PC-01-ABDULLAH")
    n1_items = {item["id"]: item for item in res_n1.json()}
    assert n1_items[notif1_id]["is_acknowledged"] is True

    # Query notifications for Workstation 2 (should show is_acknowledged = False)
    res_n2 = client.get("/api/notifications?workstation_id=IT-PC-02-MANAR")
    n2_items = {item["id"]: item for item in res_n2.json()}
    assert n2_items[notif1_id]["is_acknowledged"] is False

    print("  [PASS] Workstation 1 acknowledged alert; Workstation 2 alert remains active independently.")
    test_results["14. Persistent Notifications & Per-Workstation ACK"] = "PASSED"

    # -------------------------------------------------------------
    # Test 15: Concurrent ticket submissions without duplicate IDs
    # -------------------------------------------------------------
    print("\n[TEST 15] Testing Concurrent Ticket Submissions for Race Conditions...")
    concurrent_count = 6
    created_references = []

    def submit_concurrent(idx):
        local_client = TestClient(app)
        res = local_client.post("/api/department-reports", json={
            "emp_name": f"Staff User {idx}",
            "department": "Engineering Management",
            "device_type": "Laptop",
            "problem_title": f"Concurrent test problem #{idx}",
            "priority": "Medium"
        })
        return res.json()

    with ThreadPoolExecutor(max_workers=concurrent_count) as executor:
        futures = [executor.submit(submit_concurrent, i) for i in range(concurrent_count)]
        results = [f.result() for f in futures]

    codes = [r["ticket_code"] for r in results]
    numbers = [r["task_number"] for r in results]

    assert len(set(codes)) == concurrent_count, f"Duplicate ticket references detected: {codes}"
    assert len(set(numbers)) == concurrent_count, f"Duplicate task numbers detected: {numbers}"
    print(f"  [PASS] {concurrent_count} tickets submitted simultaneously produced unique sequential references:")
    for c in sorted(codes):
        print(f"    -> {c}")
    test_results["15. Concurrent Submissions (Zero Collisions)"] = "PASSED"

    # -------------------------------------------------------------
    # Test 16: Restarting backend and reconnecting to PostgreSQL
    # -------------------------------------------------------------
    print("\n[TEST 16] Testing Engine Reconnection after Service Interruption...")
    engine.dispose()  # Closes all active pool connections
    # Query immediately after disposal to test transparent pool re-establishment
    res16 = client.get("/api/health")
    assert res16.status_code == 200
    assert res16.json()["status"] == "healthy"
    assert res16.json()["database"]["status"] == "connected"
    print("  [PASS] Engine pool disposed and cleanly reconnected to PostgreSQL.")
    test_results["16. Backend Reconnection to PostgreSQL"] = "PASSED"

    # -------------------------------------------------------------
    # Test 17: Exporting and restoring a database backup
    # -------------------------------------------------------------
    print("\n[TEST 17] Testing PostgreSQL Export and Restore...")
    bk_record = perform_database_backup(is_auto_5pm=False, note="Automated Test Suite Backup")
    assert os.path.exists(os.path.join(BACKUP_DIR, bk_record["db_file"]))
    assert os.path.exists(os.path.join(BACKUP_DIR, bk_record["xlsx_file"]))
    print(f"  [PASS] Database backup exported: {bk_record['db_file']} ({bk_record['size_kb']} KB)")

    restore_res = restore_database_backup(bk_record["db_file"])
    assert restore_res["status"] == "success"
    print(f"  [PASS] Database backup restored successfully: {restore_res.get('filename')}")
    test_results["17. Exporting and Restoring Backup"] = "PASSED"

    print("\n" + "=" * 70)
    print("ALL 17 VERIFICATION TESTS PASSED SUCCESSFULLY!")
    print("=" * 70)
    for test_name, status in test_results.items():
        print(f"  [OK] {test_name}: {status}")

if __name__ == "__main__":
    run_all_tests()
