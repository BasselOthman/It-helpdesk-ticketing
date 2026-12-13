import os
import sys
import uuid
from datetime import datetime, timedelta
from fastapi.testclient import TestClient

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.main import app
from app.database import SessionLocal
from app.models import Task, UserAccount, UserSessionRecord, DeviceAsset, NotificationEvent, ActivityLog
from app.auth import hash_password


def test_auto_ip_capture_and_remote_access_fallback():
    client = TestClient(app)
    db = SessionLocal()

    suffix = uuid.uuid4().hex[:8]
    emp_username = f"emp_ip_{suffix}"
    emp_fullname = f"Employee IP {suffix}"
    it_token = f"it_tok_{uuid.uuid4().hex[:12]}"
    created_task_ids = []
    created_user_ids = []
    created_session_ids = []

    try:
        # Create test employee user account and IT session
        emp_acc = UserAccount(
            id=str(uuid.uuid4()),
            username=emp_username,
            password_hash=hash_password("User@123"),
            full_name=emp_fullname,
            department="Internal Audit",
            role="Staff Member",
            is_admin=False,
            is_active=True,
        )
        db.add(emp_acc)
        created_user_ids.append(emp_acc.id)

        it_sess = UserSessionRecord(
            id=str(uuid.uuid4()),
            token=it_token,
            refresh_token=f"rtk_{uuid.uuid4().hex[:12]}",
            employee_name="Admin",
            department="IT Management",
            role="IT Administrator & Lead",
            is_admin=True,
            expires_at=(datetime.now() + timedelta(hours=2)).strftime("%Y-%m-%d %H:%M:%S"),
            is_revoked=False,
        )
        db.add(it_sess)
        created_session_ids.append(it_sess.id)
        db.commit()

        # 1. Department report submission captures caller IP automatically
        report_res = client.post(
            "/api/department-reports",
            headers={"X-Forwarded-For": "127.0.0.1"},
            json={
                "emp_name": emp_fullname,
                "department": "Internal Audit",
                "device_type": "Laptop",
                "problem_title": "Battery problem",
                "problem_description": "Laptop battery drains fast",
                "priority": "Normal",
            },
        )
        assert report_res.status_code == 200, report_res.text
        report_data = report_res.json()
        assert report_data["ip_address"] == "127.0.0.1"
        task_id_1 = report_data["task_id"]
        created_task_ids.append(task_id_1)

        # 2. Remote-access endpoint exposes captured IP even without AnyDesk ID
        it_headers = {"Authorization": f"Bearer {it_token}"}
        remote_res = client.get(f"/api/tasks/{task_id_1}/remote-access", headers=it_headers)
        assert remote_res.status_code == 200, remote_res.text
        remote_data = remote_res.json()
        assert remote_data["ip_address"] == "127.0.0.1"
        assert remote_data["anydesk_id"] is None
        assert remote_data["has_registered_id"] is False
        assert remote_data["can_connect"] is True

        # 3. Updating remote access with only IP works and persists
        upd_ip_res = client.put(
            f"/api/tasks/{task_id_1}/remote-access",
            headers=it_headers,
            json={"ip_address": "192.168.1.20"},
        )
        assert upd_ip_res.status_code == 200, upd_ip_res.text
        assert upd_ip_res.json()["ip_address"] == "192.168.1.20"
        assert upd_ip_res.json()["can_connect"] is True

        # 4. Later adding AnyDesk ID preserves IP address
        upd_id_res = client.put(
            f"/api/tasks/{task_id_1}/remote-access",
            headers=it_headers,
            json={"anydesk_id": "1068838177"},
        )
        assert upd_id_res.status_code == 200, upd_id_res.text
        assert upd_id_res.json()["anydesk_id"] == "1068838177"
        assert upd_id_res.json()["ip_address"] == "192.168.1.20"
        assert upd_id_res.json()["has_registered_id"] is True

        # 5. Task created via /api/tasks for the same employee resolves IP from UserAccount
        task_res = client.post(
            "/api/tasks",
            headers=it_headers,
            json={
                "emp_name": emp_fullname,
                "department": "Internal Audit",
                "device_type": "Laptop",
                "issue": "Follow-up ticket",
                "priority": "Normal",
            },
        )
        assert task_res.status_code == 200, task_res.text
        task_data = task_res.json()
        created_task_ids.append(task_data["id"])
        assert task_data["ip_address"] == "192.168.1.20"

    finally:
        for tid in created_task_ids:
            db.query(ActivityLog).filter(ActivityLog.task_id == tid).delete(synchronize_session=False)
            db.query(NotificationEvent).filter(NotificationEvent.task_id == tid).delete(synchronize_session=False)
            t = db.query(Task).filter(Task.id == tid).first()
            if t:
                dev_id = t.device_asset_id
                db.delete(t)
                db.flush()
                if dev_id:
                    db.query(DeviceAsset).filter(DeviceAsset.id == dev_id).delete(synchronize_session=False)
        for sid in created_session_ids:
            db.query(UserSessionRecord).filter(UserSessionRecord.id == sid).delete(synchronize_session=False)
        for uid in created_user_ids:
            db.query(UserAccount).filter(UserAccount.id == uid).delete(synchronize_session=False)
        db.commit()
        db.close()
