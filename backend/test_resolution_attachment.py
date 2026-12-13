import os
import sys
import uuid
from datetime import datetime
from starlette.testclient import TestClient

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.main import app
from app.database import SessionLocal
from app.models import Task, UserAccount
from app.auth import hash_password, reset_failed_logins
from app.core.constants import UPLOADS_DIR
from app.email_service import (
    generate_resolution_email_templates,
    resolve_resolution_image_file,
    build_resolution_mime_message,
)

client = TestClient(app)


def _ensure_user(username: str, password: str, full_name: str, department: str, role: str, is_admin: bool):
    db = SessionLocal()
    try:
        user = db.query(UserAccount).filter(UserAccount.username == username).first()
        if not user:
            user = UserAccount(
                id=str(uuid.uuid4()),
                username=username,
                password_hash=hash_password(password),
                full_name=full_name,
                department=department,
                role=role,
                is_admin=is_admin,
                is_active=True,
                created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            )
            db.add(user)
            db.commit()
        reset_failed_logins(user)
        db.commit()
    finally:
        db.close()


def _login(username: str, password: str) -> str:
    res = client.post("/api/auth/login", json={"username": username, "password": password})
    assert res.status_code == 200, f"Login failed for {username}: {res.text}"
    return res.json()["access_token"]


def test_resolution_attachment_upload_and_completion():
    _ensure_user("admin", "Admin@123", "System Administrator", "IT Management", "IT Administrator & Lead", True)
    _ensure_user("res.employee", "Emp@1234", "Resolution Test Employee", "Finance Management", "Finance Specialist", False)

    it_token = _login("admin", "Admin@123")
    emp_token = _login("res.employee", "Emp@1234")
    it_headers = {"Authorization": f"Bearer {it_token}"}
    emp_headers = {"Authorization": f"Bearer {emp_token}"}

    # 1. Upload endpoint requires IT staff authentication
    unauth_res = client.post(
        "/api/tasks/upload",
        files={"file": ("proof.png", b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR", "image/png")},
    )
    assert unauth_res.status_code in (401, 403)

    emp_upload_res = client.post(
        "/api/tasks/upload",
        files={"file": ("proof.png", b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR", "image/png")},
        headers=emp_headers,
    )
    assert emp_upload_res.status_code == 403

    # 2. Forbidden file types are rejected
    bad_res = client.post(
        "/api/tasks/upload",
        files={"file": ("evil.exe", b"MZ\x90\x00", "application/octet-stream")},
        headers=it_headers,
    )
    assert bad_res.status_code == 400

    # 3. Valid PNG upload succeeds and can be fetched via /api/uploads/{filename}
    upload_res = client.post(
        "/api/tasks/upload",
        files={"file": ("fixed_screen.png", b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR", "image/png")},
        headers=it_headers,
    )
    assert upload_res.status_code == 200, upload_res.text
    upload_data = upload_res.json()
    assert upload_data["original_name"] == "fixed_screen.png"
    assert upload_data["url"].startswith("/api/uploads/")

    saved_file = os.path.join(UPLOADS_DIR, upload_data["filename"])
    assert os.path.exists(saved_file)

    try:
        fetch_res = client.get(upload_data["url"])
        assert fetch_res.status_code == 200

        # 4. Create a ticket and complete it with the resolution attachment
        create_res = client.post(
            "/api/tasks",
            json={
                "emp_name": "Resolution Test Employee",
                "department": "Finance Management",
                "device_type": "Laptop",
                "issue": "Printer driver error on resolution test",
                "priority": "Normal",
            },
            headers=it_headers,
        )
        assert create_res.status_code == 200, create_res.text
        task_id = create_res.json()["id"]

        try:
            # Invalid attachment path rejected
            invalid_complete = client.post(
                f"/api/tasks/{task_id}/complete",
                json={
                    "handled_by": "System Administrator",
                    "how_it_was_resolved": "Updated driver",
                    "resolution_attachment_filename": "secret.txt",
                    "resolution_attachment_path": "/etc/passwd",
                },
                headers=it_headers,
            )
            assert invalid_complete.status_code == 400

            # Valid completion with resolution attachment
            complete_res = client.post(
                f"/api/tasks/{task_id}/complete",
                json={
                    "handled_by": "System Administrator",
                    "how_it_was_resolved": "Reinstalled printer driver and verified test print.",
                    "workstation": "IT-PC-01",
                    "resolution_attachment_filename": upload_data["original_name"],
                    "resolution_attachment_path": upload_data["url"],
                },
                headers=it_headers,
            )
            assert complete_res.status_code == 200, complete_res.text
            completed_task = complete_res.json()
            assert completed_task["status"] == "Completed"
            assert completed_task["resolution_attachment_filename"] == "fixed_screen.png"
            assert completed_task["resolution_attachment_path"] == upload_data["url"]

            # 5. Employee portal my-tickets also receives the resolution attachment
            my_tickets_res = client.get("/api/department-reporter/my-tickets", headers=emp_headers)
            assert my_tickets_res.status_code == 200, my_tickets_res.text
            matching = [t for t in my_tickets_res.json() if t["id"] == task_id]
            assert len(matching) == 1
            assert matching[0]["resolution_attachment_filename"] == "fixed_screen.png"
            assert matching[0]["resolution_attachment_path"] == upload_data["url"]
        finally:
            db = SessionLocal()
            try:
                db.query(Task).filter(Task.id == task_id).delete()
                db.commit()
            finally:
                db.close()
    finally:
        if os.path.exists(saved_file):
            os.remove(saved_file)


def test_resolution_email_embeds_image_inline():
    png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"
    img_filename = f"test_res_{uuid.uuid4().hex[:8]}.png"
    img_path = os.path.join(UPLOADS_DIR, img_filename)
    with open(img_path, "wb") as f:
        f.write(png_bytes)

    pdf_filename = f"test_res_{uuid.uuid4().hex[:8]}.pdf"
    pdf_path = os.path.join(UPLOADS_DIR, pdf_filename)
    with open(pdf_path, "wb") as f:
        f.write(b"%PDF-1.4 test")

    try:
        img_task = Task(
            id=str(uuid.uuid4()),
            task_number=999123,
            ticket_code="IT-FIN-20261202-1050-01",
            date="2026-12-02 10:50",
            emp_name="Test Employee",
            department="Finance Management",
            device_type="Laptop",
            issue="Display issue",
            how_it_was_resolved="Adjusted display cable and verified.",
            resolved_by="Admin",
            status="Completed",
            duration_mins=5,
            actual_working_seconds=300,
            resolution_attachment_filename="fixed_photo.png",
            resolution_attachment_path=f"/api/uploads/{img_filename}",
        )

        subject, body_text, body_html = generate_resolution_email_templates(img_task, "emp@example.com")
        assert "cid:resolution_attachment" in body_html
        assert "fixed_photo.png" in body_html
        assert "fixed_photo.png" in body_text

        inline_img = resolve_resolution_image_file(img_task)
        assert inline_img is not None
        mime_msg = build_resolution_mime_message(
            from_name="IT Support",
            from_email="it@example.com",
            to_email="mgmt@example.com",
            subject=subject,
            body_text=body_text,
            body_html=body_html,
            inline_image=inline_img,
        )
        assert mime_msg.get_content_type() == "multipart/related"
        parts = mime_msg.get_payload()
        assert len(parts) == 2
        assert parts[1].get_content_type() == "image/png"
        assert parts[1]["Content-ID"] == "<resolution_attachment>"

        # Non-image attachment should not be embedded as a picture
        pdf_task = Task(
            id=str(uuid.uuid4()),
            task_number=999124,
            ticket_code="IT-FIN-20261202-1051-01",
            date="2026-12-02 10:51",
            emp_name="Test Employee",
            department="Finance Management",
            device_type="Laptop",
            issue="Report issue",
            how_it_was_resolved="Attached diagnostic report.",
            resolved_by="Admin",
            status="Completed",
            duration_mins=5,
            actual_working_seconds=300,
            resolution_attachment_filename="report.pdf",
            resolution_attachment_path=f"/api/uploads/{pdf_filename}",
        )
        _, pdf_text, pdf_html = generate_resolution_email_templates(pdf_task, "emp@example.com")
        assert "cid:resolution_attachment" not in pdf_html
        assert resolve_resolution_image_file(pdf_task) is None
        pdf_mime = build_resolution_mime_message(
            from_name="IT Support",
            from_email="it@example.com",
            to_email="mgmt@example.com",
            subject="Test",
            body_text=pdf_text,
            body_html=pdf_html,
            inline_image=None,
        )
        assert pdf_mime.get_content_type() == "multipart/alternative"
    finally:
        for p in (img_path, pdf_path):
            if os.path.exists(p):
                os.remove(p)
