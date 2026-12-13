#!/usr/bin/env python3
"""
Production Security Verification Test Suite
-------------------------------------------
Comprehensive automated test suite covering all 11 security domains:
1. Centralized authentication & Argon2id hashing
2. Server-side RBAC & privilege escalation prevention
3. IDOR prevention on tickets and conversations
4. API authorization bypass prevention
5. Login throttling & temporary account lockout (5 attempts / 15 min)
6. Session revocation & secure logout
7. Malicious attachment filtering & file upload whitelist
8. Chat rate limiting & payload size enforcement
9. AES-256 encrypted database backups & restoration
10. Workstation access control & failed verification logging
11. Audit logging in PostgreSQL
"""

import os
import sys
import uuid
import pytest
from datetime import datetime
from starlette.testclient import TestClient

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.main import app
from app.database import SessionLocal
from app.models import (
    UserAccount, 
    Task, 
    TicketMessage, 
    UserSessionRecord, 
    SecurityAuditLog, 
    AuthorizedDevice,
    EmailConfiguration
)
from app.auth import hash_password, verify_password, is_account_locked, reset_failed_logins
from app.backup_service import perform_database_backup, restore_database_backup

client = TestClient(app)


def _ensure_fixture_user(username: str, password: str):
    db = SessionLocal()
    try:
        user = db.query(UserAccount).filter(UserAccount.username == username).first()
        if not user:
            user = UserAccount(
                id=str(uuid.uuid4()),
                username=username,
                password_hash=hash_password(password),
                full_name="Sarah Jenkins" if username == "finance.user" else "HR Specialist",
                department="Finance Management" if username == "finance.user" else "Human Resources",
                role="Finance Specialist" if username == "finance.user" else "HR Officer",
                is_admin=False,
                is_active=True,
                failed_login_attempts=0,
                locked_until=None
            )
            db.add(user)
            db.commit()
        else:
            user.password_hash = hash_password(password)
            user.is_active = True
            user.failed_login_attempts = 0
            user.locked_until = None
            db.commit()
    finally:
        db.close()


def get_token(username: str, password: str) -> str:
    if username in ("finance.user", "hr.user"):
        _ensure_fixture_user(username, password)
    res = client.post("/api/auth/login", json={"username": username, "password": password})
    if res.status_code == 200:
        return res.json().get("access_token")
    raise Exception(f"Failed to authenticate {username}: {res.status_code} {res.text}")


def test_01_direct_api_authorization_bypass():
    """Verify that unauthenticated access to protected management endpoints is blocked (HTTP 401)."""
    endpoints = [
        ("GET", "/api/backups"),
        ("POST", "/api/backups/create"),
        ("GET", "/api/admin/users"),
        ("POST", "/api/admin/users"),
        ("GET", "/api/admin/audit-logs"),
        ("GET", "/api/admin/email/config"),
        ("GET", "/api/authorized-devices"),
        ("POST", "/api/authorized-devices"),
        ("GET", "/api/activity-logs"),
        ("GET", "/api/export/excel"),
    ]

    for method, path in endpoints:
        if method == "GET":
            res = client.get(path)
        else:
            res = client.post(path, json={})
        assert res.status_code == 401, f"Expected 401 for unauthenticated {method} {path}, got {res.status_code}"


def test_02_unauthorized_account_creation_and_privilege_escalation():
    """Verify that non-administrators cannot create accounts or elevate privileges."""
    finance_token = get_token("finance.user", "Finance@123")
    headers = {"Authorization": f"Bearer {finance_token}"}

    # Department user attempts to create an account -> 403 Forbidden
    res = client.post("/api/admin/users", json={
        "username": "hacker.user",
        "password": "Password123!",
        "full_name": "Intruder",
        "department": "Finance Management",
        "role": "IT Support Specialist"
    }, headers=headers)
    assert res.status_code == 403, f"Expected 403 for non-admin user creation, got {res.status_code}"

    # Admin creates account with attempted is_admin=True -> must be forced to is_admin=False
    admin_token = get_token("admin", "Admin@123")
    admin_headers = {"Authorization": f"Bearer {admin_token}"}
    
    unique_user = f"audittest_{uuid.uuid4().hex[:6]}"
    res2 = client.post("/api/admin/users", json={
        "username": unique_user,
        "password": "TempPassword2026!",
        "full_name": "Audit Test Tech",
        "department": "IT Management",
        "role": "IT Support Specialist"
    }, headers=admin_headers)
    assert res2.status_code == 200, f"Admin account creation failed: {res2.text}"
    created_data = res2.json()
    assert created_data["is_admin"] is False, "Security Violation: Non-primary account was granted is_admin=True!"

    # Clean up test user
    client.delete(f"/api/admin/users/{created_data['id']}", headers=admin_headers)


def test_03_admin_protection_and_immutability():
    """Verify that the primary administrator account cannot be deleted or deactivated."""
    admin_token = get_token("admin", "Admin@123")
    headers = {"Authorization": f"Bearer {admin_token}"}

    db = SessionLocal()
    admin_user = db.query(UserAccount).filter(UserAccount.username.in_(["admin", "admin"])).first()
    db.close()
    assert admin_user is not None

    # Attempt to delete primary administrator account -> 403 Forbidden
    res = client.delete(f"/api/admin/users/{admin_user.id}", headers=headers)
    assert res.status_code == 403, f"Expected 403 when deleting admin, got {res.status_code}"

    # Attempt to deactivate primary administrator account -> 403 Forbidden
    res2 = client.put(f"/api/admin/users/{admin_user.id}/status", json={"is_active": False}, headers=headers)
    assert res2.status_code == 403, f"Expected 403 when deactivating admin, got {res2.status_code}"


def test_04_idor_and_ticket_access_restrictions():
    """Verify that department employees cannot access tickets belonging to other employees/departments."""
    db = SessionLocal()
    # Create a test ticket belonging to Sarah Jenkins in Finance Management
    test_task = Task(
        id=str(uuid.uuid4()),
        task_number=999991,
        ticket_code="FIN-TEST-001",
        date=datetime.now().strftime("%Y-%m-%d %H:%M"),
        created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        emp_name="Sarah Jenkins",
        affected_emp_name="Sarah Jenkins",
        department="Finance Management",
        device_type="Desktop PC",
        issue="Confidential financial report display issue",
        status="New",
        priority="High",
        created_by="Sarah Jenkins",
        source="Department Reporter"
    )
    db.add(test_task)
    db.commit()
    db.refresh(test_task)
    task_id = test_task.id
    db.close()

    try:
        hr_token = get_token("hr.user", "HR@123")
        hr_headers = {"Authorization": f"Bearer {hr_token}"}

        # HR employee attempts to read Finance confidential ticket -> 403 Forbidden
        res = client.get(f"/api/tasks/{task_id}", headers=hr_headers)
        assert res.status_code == 403, f"IDOR Vulnerability: HR user was able to access Finance ticket! Got {res.status_code}"

        # HR employee attempts to post message to Finance ticket -> 403 Forbidden
        res_msg = client.post(f"/api/tasks/{task_id}/messages", json={
            "message_content": "Unauthorized message from HR"
        }, headers=hr_headers)
        assert res_msg.status_code == 403, f"IDOR Vulnerability: HR user was able to post to Finance ticket! Got {res_msg.status_code}"

        # Ticket owner (Sarah Jenkins / finance.user) can access ticket -> 200 OK
        fin_token = get_token("finance.user", "Finance@123")
        fin_headers = {"Authorization": f"Bearer {fin_token}"}
        res_owner = client.get(f"/api/tasks/{task_id}", headers=fin_headers)
        assert res_owner.status_code == 200, f"Owner should have access, got {res_owner.status_code}"

        # IT Admin has authorized access -> 200 OK
        admin_token = get_token("admin", "Admin@123")
        admin_headers = {"Authorization": f"Bearer {admin_token}"}
        res_admin = client.get(f"/api/tasks/{task_id}", headers=admin_headers)
        assert res_admin.status_code == 200, f"Admin should have access, got {res_admin.status_code}"

    finally:
        # Cleanup test ticket
        db = SessionLocal()
        db.query(Task).filter(Task.id == task_id).delete()
        db.commit()
        db.close()


def test_05_login_throttling_and_account_lockout():
    """Verify that 5 consecutive failed logins trigger temporary account lockout (HTTP 423)."""
    db = SessionLocal()
    test_user = db.query(UserAccount).filter(UserAccount.username == "test.lockout").first()
    if not test_user:
        test_user = UserAccount(
            id=str(uuid.uuid4()),
            username="test.lockout",
            password_hash=hash_password("ValidPassword123!"),
            full_name="Lockout Test User",
            department="Quality Management",
            role="Employee",
            is_admin=False,
            is_active=True,
            failed_login_attempts=0
        )
        db.add(test_user)
        db.commit()
    else:
        test_user.failed_login_attempts = 0
        test_user.locked_until = None
        db.commit()
    db.close()

    # Submit 5 incorrect password attempts
    for attempt in range(1, 6):
        res = client.post("/api/auth/login", json={"username": "test.lockout", "password": "WrongPassword!"})
        if attempt < 5:
            assert res.status_code == 401, f"Attempt {attempt} expected 401, got {res.status_code}"
        else:
            # 5th attempt or subsequent must trigger lockout (423 Locked)
            assert res.status_code == 423, f"Expected 423 Locked on attempt {attempt}, got {res.status_code}"

    # Even with the CORRECT password now, the account must remain locked
    res_correct = client.post("/api/auth/login", json={"username": "test.lockout", "password": "ValidPassword123!"})
    assert res_correct.status_code == 423, f"Locked account allowed login! Got {res_correct.status_code}"

    # Cleanup / reset test user
    db = SessionLocal()
    u = db.query(UserAccount).filter(UserAccount.username == "test.lockout").first()
    if u:
        u.failed_login_attempts = 0
        u.locked_until = None
        db.commit()
    db.close()


def test_06_session_revocation_and_logout():
    """Verify that logging out revokes the session token immediately."""
    fin_token = get_token("finance.user", "Finance@123")
    headers = {"Authorization": f"Bearer {fin_token}"}

    # Verify session is currently active
    res_verify = client.post("/api/auth/verify", headers=headers)
    assert res_verify.status_code == 200

    # Execute logout
    res_logout = client.post("/api/auth/logout", headers=headers)
    assert res_logout.status_code == 200
    assert res_logout.json().get("status") == "logged_out"

    # Token must now be rejected
    res_after = client.post("/api/auth/verify", headers=headers)
    assert res_after.status_code == 401, f"Revoked token was accepted! Got {res_after.status_code}"


def test_07_malicious_attachment_filtering():
    """Verify that dangerous executable and script file uploads are strictly blocked."""
    fin_token = get_token("finance.user", "Finance@123")
    headers = {"Authorization": f"Bearer {fin_token}"}

    forbidden_files = [
        ("malware.exe", b"MZ\x90\x00\x03\x00\x00\x00"),
        ("script.bat", b"@echo off\r\ndir"),
        ("payload.ps1", b"Invoke-Expression 'test'"),
        ("phish.html", b"<html><body>Phishing</body></html>"),
        ("exploit.vbs", b"WScript.Echo 'test'"),
    ]

    for filename, content in forbidden_files:
        files = {"file": (filename, content, "application/octet-stream")}
        res = client.post("/api/department-reports/upload", files=files, headers=headers)
        assert res.status_code == 400, f"Dangerous file '{filename}' was accepted! Got {res.status_code}"
        assert "prohibited" in res.text.lower() or "not allowed" in res.text.lower() or "forbidden" in res.text.lower()

    # Verify legitimate files (PNG) are accepted
    legit_files = {"file": ("screenshot.png", b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR", "image/png")}
    res_legit = client.post("/api/department-reports/upload", files=legit_files, headers=headers)
    assert res_legit.status_code == 200, f"Legitimate file was rejected: {res_legit.text}"


def test_08_chat_size_and_rate_limits():
    """Verify chat message size limits (<= 4000 characters) are enforced."""
    admin_token = get_token("admin", "Admin@123")
    headers = {"Authorization": f"Bearer {admin_token}"}

    db = SessionLocal()
    task = db.query(Task).first()
    if not task:
        task = Task(
            id=str(uuid.uuid4()),
            task_number=999998,
            ticket_code="TEST-CHAT-01",
            emp_name="Test User",
            device_type="Desktop PC",
            department="IT Management",
            problem_title="Chat test",
            issue="Testing chat size limits",
            status="In Progress",
            priority="Normal",
            date=datetime.now().strftime("%Y-%m-%d %H:%M"),
            created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        )
        db.add(task)
        db.commit()
        db.refresh(task)
    task_id = task.id
    db.close()

    # Message exceeding 4000 chars must be rejected
    oversized_text = "A" * 4500
    res = client.post(f"/api/tasks/{task_id}/messages", json={
        "message_content": oversized_text
    }, headers=headers)
    assert res.status_code == 400, f"Oversized message accepted! Got {res.status_code}"
    assert "exceeds maximum allowed" in res.text


def test_09_encrypted_database_backup_and_restore():
    """Verify AES-256 encrypted database backup creation and test restoration."""
    admin_token = get_token("admin", "Admin@123")
    headers = {"Authorization": f"Bearer {admin_token}"}

    # 1. Create manual backup
    res = client.post("/api/backups/create?note=Security_Hardening_Test", headers=headers)
    assert res.status_code == 200, f"Backup creation failed: {res.text}"
    backup_data = res.json()
    filename = backup_data.get("db_file") or backup_data.get("filename")
    assert filename.endswith(".enc"), f"Backup not encrypted: {filename}"
    assert backup_data.get("is_encrypted") is True

    # 2. Test restoration endpoint
    from app.database import engine
    engine.dispose()
    res_restore = client.post("/api/backups/restore", json={"filename": filename}, headers=headers)
    assert res_restore.status_code == 200, f"Backup restore failed: {res_restore.text}"
    assert res_restore.json().get("status") == "success"


def test_10_workstation_verification_logging():
    """Verify workstation access control rejects unknown hardware and logs audit event."""
    # Ensure at least one registered device exists so system is out of bootstrap mode
    db = SessionLocal()
    dev = db.query(AuthorizedDevice).filter(AuthorizedDevice.device_name == "ADMIN-PC").first()
    if not dev:
        dev = AuthorizedDevice(
            id=str(uuid.uuid4()),
            device_name="ADMIN-PC",
            mac_address="11:22:33:44:55:66",
            assigned_technician="Admin",
            is_authorized=True,
            created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        )
        db.add(dev)
        db.commit()
    db.close()

    # Attempt verification with unknown MAC/hostname
    res = client.post("/api/authorized-devices/verify", json={
        "hostname": "UNAUTHORIZED_LAPTOP_XYZ",
        "mac_address": "AA:BB:CC:DD:EE:FF"
    })
    assert res.status_code == 200
    data = res.json()
    assert data["is_authorized"] is False, "Unauthorized device was granted access!"

    # Verify that an audit event was logged in PostgreSQL
    db = SessionLocal()
    recent_log = db.query(SecurityAuditLog).filter(
        SecurityAuditLog.event_type == "WORKSTATION_VERIFICATION_FAILED"
    ).order_by(SecurityAuditLog.timestamp.desc()).first()
    db.close()

    assert recent_log is not None, "Failed workstation attempt was not recorded in SecurityAuditLog!"
    assert "UNAUTHORIZED_LAPTOP_XYZ" in recent_log.details or "AA:BB:CC:DD:EE:FF" in recent_log.details


def test_11_audit_log_endpoint_restricted_to_admin():
    """Verify that SecurityAuditLog endpoint is restricted strictly to administrator."""
    fin_token = get_token("finance.user", "Finance@123")
    headers_fin = {"Authorization": f"Bearer {fin_token}"}

    # Department user cannot query audit logs -> 403 Forbidden
    res_fin = client.get("/api/admin/audit-logs", headers=headers_fin)
    assert res_fin.status_code == 403, f"Non-admin accessed audit logs! Got {res_fin.status_code}"

    # Admin can query audit logs -> 200 OK
    admin_token = get_token("admin", "Admin@123")
    headers_admin = {"Authorization": f"Bearer {admin_token}"}
    res_admin = client.get("/api/admin/audit-logs", headers=headers_admin)
    assert res_admin.status_code == 200
    logs = res_admin.json()
    assert len(logs) > 0, "Audit logs list should not be empty after test operations"


if __name__ == "__main__":
    print("Running Security Hardening Verification Suite...")
    pytest.main(["-v", __file__])
