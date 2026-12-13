import sys
import uuid
import io
from fastapi.testclient import TestClient
from backend.app.main import app

def run_tests():
    client = TestClient(app)
    print("Testing FastAPI Backend endpoints...")

    # 1. Config endpoint
    res = client.get("/api/department-reports/config")
    assert res.status_code == 200, f"Config failed: {res.text}"
    config = res.json()
    assert "departments" in config
    assert "Accounting" in config["departments"]
    assert "Printer" in config["device_types"]
    print("[PASS] GET /api/department-reports/config")

    # 2. File upload endpoint
    file_content = b"Mock screenshot image bytes"
    files = {"file": ("screenshot.png", io.BytesIO(file_content), "image/png")}
    res = client.post("/api/department-reports/upload", files=files)
    assert res.status_code == 200, f"Upload failed: {res.text}"
    upload_res = res.json()
    assert "filename" in upload_res
    uploaded_filename = upload_res["filename"]
    print(f"[PASS] POST /api/department-reports/upload -> {uploaded_filename}")

    # 3. Submit department report
    test_key = str(uuid.uuid4())
    report_data = {
        "emp_name": "Ahmed Mohamed",
        "department": "Accounting",
        "device_type": "Printer",
        "device_name": "Office Printer 02",
        "problem_title": "Printer roller jam & toner low",
        "problem_description": "Accounting team cannot print monthly invoices. Paper keeps jamming on tray 2.",
        "location": "Building A, 2nd Floor, Room 204",
        "contact_info": "Ext 204 / ahmed@company.com",
        "priority": "High",
        "attachment_filename": uploaded_filename,
        "attachment_path": f"/api/uploads/{uploaded_filename}",
        "idempotency_key": test_key
    }
    res = client.post("/api/department-reports", json=report_data)
    assert res.status_code == 200, f"Submit failed: {res.text}"
    report_out = res.json()
    assert report_out["success"] is True
    assert report_out["task_number"] > 1000
    assert report_out["emp_name"] == "Ahmed Mohamed"
    assert report_out["department"] == "Accounting"
    notif_id = report_out["notification_id"]
    task_num = report_out["task_number"]
    print(f"[PASS] POST /api/department-reports -> Ticket #{task_num}, Notification ID: {notif_id}")

    # 4. Duplicate submission test with same idempotency_key
    res_dup = client.post("/api/department-reports", json=report_data)
    assert res_dup.status_code == 200
    dup_out = res_dup.json()
    assert dup_out["task_number"] == task_num
    assert "idempotent" in dup_out["message"] or "previously received" in dup_out["message"]
    print("[PASS] Duplicate prevention (idempotency key) verified")

    # 5. Check task in tasks list
    res_tasks = client.get("/api/tasks")
    assert res_tasks.status_code == 200
    tasks = res_tasks.json()
    created_task = next((t for t in tasks if t["task_number"] == task_num), None)
    assert created_task is not None
    assert created_task["source"] == "Department Reporter"
    assert created_task["status"] == "New"
    assert created_task["emp_name"] == "Ahmed Mohamed"
    assert created_task["device_name"] == "Office Printer 02"
    print(f"[PASS] Task verified in GET /api/tasks with source: {created_task['source']}")

    # 6. Test notifications for IT Workstations
    res_pending_1 = client.get(f"/api/notifications/pending?workstation_id=IT-PC-01")
    assert res_pending_1.status_code == 200
    pending_pc1 = res_pending_1.json()
    assert any(n["id"] == notif_id for n in pending_pc1)
    print("[PASS] IT-PC-01 sees pending notification")

    res_pending_2 = client.get(f"/api/notifications/pending?workstation_id=IT-PC-02")
    assert res_pending_2.status_code == 200
    pending_pc2 = res_pending_2.json()
    assert any(n["id"] == notif_id for n in pending_pc2)
    print("[PASS] IT-PC-02 sees pending notification")

    # 7. Acknowledge on IT-PC-01 ONLY
    ack_res = client.post(f"/api/notifications/{notif_id}/acknowledge", json={
        "workstation_id": "IT-PC-01",
        "acknowledged_by": "Manar"
    })
    assert ack_res.status_code == 200
    print("[PASS] Acknowledged on IT-PC-01")

    # 8. Verify IT-PC-01 no longer has it in pending, but IT-PC-02, 03, 04 STILL DO!
    res_pending_1_after = client.get(f"/api/notifications/pending?workstation_id=IT-PC-01")
    pending_pc1_after = res_pending_1_after.json()
    assert not any(n["id"] == notif_id for n in pending_pc1_after)
    print("[PASS] IT-PC-01 pending list cleared of acknowledged notification")

    res_pending_2_after = client.get(f"/api/notifications/pending?workstation_id=IT-PC-02")
    pending_pc2_after = res_pending_2_after.json()
    assert any(n["id"] == notif_id for n in pending_pc2_after)
    print("[PASS] IT-PC-02 STILL has pending notification (Independent workstation state verified!)")

    # 9. Verify ticket remains NEW despite workstation acknowledgment
    res_task_check = client.get("/api/tasks")
    task_after_ack = next(t for t in res_task_check.json() if t["task_number"] == task_num)
    assert task_after_ack["status"] == "New"
    print("[PASS] Ticket status remains 'New' as required (acknowledgment does not modify ticket workflow)")

    # 10. Excel Export test
    res_excel = client.get("/api/export/excel")
    assert res_excel.status_code == 200
    assert len(res_excel.content) > 1000
    print("[PASS] Excel export generated successfully")

    print("\nALL BACKEND TESTS PASSED SUCCESSFULLY! 100% COMPLIANT.")

if __name__ == "__main__":
    run_tests()
