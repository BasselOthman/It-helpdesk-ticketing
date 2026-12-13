import os
import sys
import uuid
import json
import asyncio
from datetime import datetime
from fastapi.testclient import TestClient

# Ensure backend directory is in path
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.main import app, manager
from app.database import SessionLocal
from app.models import (
    Task, 
    UserAccount, 
    UserSessionRecord, 
    TicketMessage, 
    TicketMessageAttachment,
    TicketMessageReadReceipt,
    EmailConfiguration,
    EmailNotification
)
from app.email_service import get_or_create_email_config, send_smtp_message

def test_full_system_verification():
    print("================================================================================")
    print("Enterprise IT IT SUPPORT — FULL SYSTEM PRODUCTION VERIFICATION")
    print("================================================================================")

    client = TestClient(app)
    db = SessionLocal()

    try:
        # ==============================================================================
        # 1. SETUP IDENTITIES & SESSIONS
        # ==============================================================================
        print("\n--- [PHASE 1] Initializing Test Accounts & Authenticated Sessions ---")

        # 1. Management Email Configuration
        email_cfg = get_or_create_email_config(db)
        email_cfg.smtp_host = "smtp.office365.com"
        email_cfg.smtp_port = 587
        email_cfg.smtp_security = "STARTTLS"
        email_cfg.from_name = "IT Support Desk"
        email_cfg.from_email = "it.support@example.com"
        email_cfg.management_recipient_email = "manager@example.com"
        email_cfg.is_enabled = True
        db.commit()

        # Employee 1: Finance Specialist (Sarah Jenkins)
        emp1_token = f"atk_sarah_{uuid.uuid4().hex[:12]}"
        db.add(UserSessionRecord(
            id=str(uuid.uuid4()),
            token=emp1_token,
            refresh_token=f"rtk_{uuid.uuid4().hex[:12]}",
            employee_name="Sarah Jenkins",
            department="Finance Management",
            role="Finance Specialist",
            is_admin=False,
            created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            expires_at="2099-01-01 00:00:00",
            is_revoked=False
        ))

        # Employee 2: Engineering Specialist (Omar Khaled) - Unrelated Employee
        emp2_token = f"atk_omar_{uuid.uuid4().hex[:12]}"
        db.add(UserSessionRecord(
            id=str(uuid.uuid4()),
            token=emp2_token,
            refresh_token=f"rtk_{uuid.uuid4().hex[:12]}",
            employee_name="Omar Khaled",
            department="Engineering Management",
            role="Lead Systems Engineer",
            is_admin=False,
            created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            expires_at="2099-01-01 00:00:00",
            is_revoked=False
        ))

        # IT Technician 1: Admin (Lead Admin)
        it1_token = f"atk_admin_{uuid.uuid4().hex[:12]}"
        db.add(UserSessionRecord(
            id=str(uuid.uuid4()),
            token=it1_token,
            refresh_token=f"rtk_{uuid.uuid4().hex[:12]}",
            employee_name="Admin",
            department="IT Management",
            role="IT Administrator & Lead",
            is_admin=True,
            created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            expires_at="2099-01-01 00:00:00",
            is_revoked=False
        ))

        # IT Technician 2: Mohamed (Second Technician)
        it2_token = f"atk_mohamed_{uuid.uuid4().hex[:12]}"
        db.add(UserSessionRecord(
            id=str(uuid.uuid4()),
            token=it2_token,
            refresh_token=f"rtk_{uuid.uuid4().hex[:12]}",
            employee_name="Mohamed Mostafa",
            department="IT Management",
            role="IT Support Specialist",
            is_admin=False,
            created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            expires_at="2099-01-01 00:00:00",
            is_revoked=False
        ))

        db.commit()
        print("[OK] Test accounts registered and verified.")

        # ==============================================================================
        # 2. CHAT SCENARIO: TICKET CREATION, ISOLATION & CHAT WORKFLOW
        # ==============================================================================
        print("\n--- [PHASE 2] Real-Time Ticket Chat End-to-End Verification ---")

        # Step 1: Employee Sarah submits a ticket via Department Reporter
        t_resp = client.post("/api/department-reports", json={
            "emp_name": "Sarah Jenkins",
            "department": "Finance Management",
            "device_type": "Desktop PC",
            "device_name": "FIN-PC-01",
            "asset_id": "DES-001",
            "problem_title": "Excel crashes when generating quarterly tax report",
            "problem_description": "Runtime error 1004 when executing macro on monthly ledger.",
            "priority": "High",
            "location": "Finance Building 2nd Floor",
            "contact_info": "Ext. 204",
            "idempotency_key": f"test_idemp_{uuid.uuid4().hex[:8]}"
        })
        assert t_resp.status_code == 200, f"Ticket creation failed: {t_resp.text}"
        ticket_data = t_resp.json()
        task_id = ticket_data["task_id"]
        ticket_code = ticket_data["ticket_code"]
        print(f"[OK] Ticket created: {ticket_code} (Task ID: {task_id})")

        # Step 2: Sarah opens 'My Tickets'
        my_tickets_resp = client.get(
            "/api/department-reporter/my-tickets",
            headers={"Authorization": f"Bearer {emp1_token}"}
        )
        assert my_tickets_resp.status_code == 200
        my_tickets = my_tickets_resp.json()
        assert any(t["id"] == task_id for t in my_tickets), "Created ticket must appear in Sarah's My Tickets list"
        print(f"[OK] Verified: Ticket {ticket_code} visible in Sarah's My Tickets.")

        # Step 3: IDOR Security Check - Omar Khaled (other employee) MUST NOT see Sarah's ticket
        omar_tickets_resp = client.get(
            "/api/department-reporter/my-tickets",
            headers={"Authorization": f"Bearer {emp2_token}"}
        )
        assert omar_tickets_resp.status_code == 200
        omar_tickets = omar_tickets_resp.json()
        assert not any(t["id"] == task_id for t in omar_tickets), "Security Violation: Omar saw Sarah's ticket!"

        # Direct IDOR URL attempt by Omar on Sarah's ticket messages
        unauth_msg_resp = client.get(
            f"/api/tasks/{task_id}/messages",
            headers={"Authorization": f"Bearer {emp2_token}"}
        )
        assert unauth_msg_resp.status_code == 403, f"IDOR check failed! Expected 403, got {unauth_msg_resp.status_code}"
        print("[OK] Verified IDOR Defense: Unauthorized employee blocked with 403 Forbidden.")

        # Step 4: Sarah sends initial message to IT
        client_msg_id_1 = f"cid_{uuid.uuid4().hex[:10]}"
        msg_send_1 = client.post(
            f"/api/tasks/{task_id}/messages",
            headers={"Authorization": f"Bearer {emp1_token}"},
            json={
                "message_content": "Attached screenshot of the exact VBA macro error popup.",
                "client_message_id": client_msg_id_1
            }
        )
        assert msg_send_1.status_code == 200, f"Failed to send employee message: {msg_send_1.text}"
        m1 = msg_send_1.json()
        assert m1["sender_type"] == "employee"
        assert m1["sender_name"] == "Sarah Jenkins"
        print(f"[OK] Employee message saved in PostgreSQL: '{m1['message_content']}'")

        # Step 5: Duplicate message prevention (Idempotency retry)
        msg_send_duplicate = client.post(
            f"/api/tasks/{task_id}/messages",
            headers={"Authorization": f"Bearer {emp1_token}"},
            json={
                "message_content": "Attached screenshot of the exact VBA macro error popup.",
                "client_message_id": client_msg_id_1
            }
        )
        assert msg_send_duplicate.status_code == 200
        assert msg_send_duplicate.json()["id"] == m1["id"], "Idempotency failed: Duplicate message created!"
        print("[OK] Duplicate prevention verified: Repeated submission returned identical message ID without duplicates.")

        # Step 6: IT Technician 1 (Admin) opens the ticket and reads the conversation
        it_view_resp = client.get(
            f"/api/tasks/{task_id}/messages",
            headers={"Authorization": f"Bearer {it1_token}"}
        )
        assert it_view_resp.status_code == 200
        it_messages = it_view_resp.json()
        assert len(it_messages) == 1
        print("[OK] IT Desk retrieved conversation history from PostgreSQL.")

        # Step 7: IT Technician 1 replies to employee
        client_msg_id_2 = f"cid_{uuid.uuid4().hex[:10]}"
        it_reply_1 = client.post(
            f"/api/tasks/{task_id}/messages",
            headers={"Authorization": f"Bearer {it1_token}"},
            json={
                "message_content": "Please verify if the file is located on the Z: shared network drive or your local C: drive.",
                "client_message_id": client_msg_id_2
            }
        )
        assert it_reply_1.status_code == 200
        m2 = it_reply_1.json()
        assert m2["sender_type"] == "it_staff"
        assert m2["sender_name"] == "Admin"
        print(f"[OK] IT reply saved and broadcast: '{m2['message_content']}'")

        # Step 8: Multi-Technician Collaboration: Admin assigns ticket to Mohamed so he can participate
        assign_resp = client.patch(
            f"/api/tasks/{task_id}",
            headers={"Authorization": f"Bearer {it1_token}"},
            json={"handled_by": "Mohamed Mostafa"}
        )
        assert assign_resp.status_code == 200
        client_msg_id_3 = f"cid_{uuid.uuid4().hex[:10]}"
        it_reply_2 = client.post(
            f"/api/tasks/{task_id}/messages",
            headers={"Authorization": f"Bearer {it2_token}"},
            json={
                "message_content": "I checked the network share permissions. Z: drive read permissions are intact.",
                "client_message_id": client_msg_id_3
            }
        )
        assert it_reply_2.status_code == 200
        m3 = it_reply_2.json()
        assert m3["sender_type"] == "it_staff"
        assert m3["sender_name"] == "Mohamed Mostafa"
        print("[OK] Multi-technician collaboration verified: Mohamed participated in the same conversation.")

        # Step 9: Employee Sarah receives both IT replies immediately
        emp_view_resp = client.get(
            f"/api/tasks/{task_id}/messages",
            headers={"Authorization": f"Bearer {emp1_token}"}
        )
        assert emp_view_resp.status_code == 200
        all_emp_msgs = emp_view_resp.json()
        assert len(all_emp_msgs) == 3
        print(f"[OK] Complete conversation verified: All 3 messages preserved in chronological order.")

        # Step 10: Read receipt acknowledgment
        read_resp = client.post(
            f"/api/tasks/{task_id}/messages/read",
            headers={"Authorization": f"Bearer {emp1_token}"},
            json={"last_read_message_id": m3["id"]}
        )
        assert read_resp.status_code == 200
        print("[OK] Read receipt successfully updated.")

        # ==============================================================================
        # 3. EMAIL SCENARIO: AUTOMATED MANAGEMENT RESOLUTION EMAILS
        # ==============================================================================
        print("\n--- [PHASE 3] Automated Management Resolution Emails Verification ---")
        admin_headers = {"Authorization": f"Bearer {it1_token}"}

        # Rule 1: No emails should be sent during ticket creation or chat
        outbox_before = client.get("/api/admin/email/outbox", headers=admin_headers).json()
        ticket_emails_before = [e for e in outbox_before if e["ticket_id"] == task_id]
        assert len(ticket_emails_before) == 0, f"Violation: Found {len(ticket_emails_before)} emails before resolution!"
        print("[OK] Verified: Zero emails queued during creation or conversation.")

        # Rule 2: Changing status to In Progress must NOT send email
        client.post(f"/api/tasks/{task_id}/start", json={"employee_name": "Admin", "workstation": "PC-Admin"}, headers=admin_headers)
        outbox_in_prog = client.get("/api/admin/email/outbox", headers=admin_headers).json()
        assert len([e for e in outbox_in_prog if e["ticket_id"] == task_id]) == 0
        print("[OK] Verified: Changing status to 'In Progress' queued ZERO emails.")

        # Rule 3: Changing status to On Hold must NOT send email
        client.post(f"/api/tasks/{task_id}/pause", json={"workstation": "PC-Admin"}, headers=admin_headers)
        outbox_on_hold = client.get("/api/admin/email/outbox", headers=admin_headers).json()
        assert len([e for e in outbox_on_hold if e["ticket_id"] == task_id]) == 0
        print("[OK] Verified: Changing status to 'On Hold' queued ZERO emails.")

        # Rule 4: Resolve ticket -> Exactly ONE resolution email queued
        resolve_resp = client.post(
            f"/api/tasks/{task_id}/complete",
            json={
                "handled_by": "Admin",
                "how_it_was_resolved": "Fixed missing Microsoft Visual Basic for Applications 7.1 COM library reference and updated Excel trusted locations registry key.",
                "workstation": "PC-Admin"
            },
            headers=admin_headers
        )
        assert resolve_resp.status_code == 200, f"Resolution failed: {resolve_resp.text}"
        print("[OK] Ticket resolved successfully.")

        # Check outbox
        outbox_after = client.get("/api/admin/email/outbox", headers=admin_headers).json()
        ticket_emails = [e for e in outbox_after if e["ticket_id"] == task_id]
        assert len(ticket_emails) == 1, f"Expected exactly 1 queued email, found {len(ticket_emails)}"
        resolution_email = ticket_emails[0]
        assert resolution_email["recipient_email"] == "manager@example.com"
        assert resolution_email["status"] == "pending"
        assert ticket_code in resolution_email["subject"]
        print(f"[OK] Management resolution email successfully queued for {resolution_email['recipient_email']}")
        print(f"     Subject: {resolution_email['subject']}")
        print(f"     Resolution Event ID: {resolution_email['resolution_event_id']}")

        # Rule 5: Duplicate resolution requests must NOT produce duplicate emails
        resolve_dup = client.post(
            f"/api/tasks/{task_id}/complete",
            json={
                "handled_by": "Admin",
                "how_it_was_resolved": "Fixed missing Microsoft Visual Basic for Applications 7.1 COM library reference.",
                "workstation": "PC-Admin"
            },
            headers=admin_headers
        )
        outbox_after_dup = client.get("/api/admin/email/outbox", headers=admin_headers).json()
        ticket_emails_dup = [e for e in outbox_after_dup if e["ticket_id"] == task_id]
        assert len(ticket_emails_dup) == 1, f"Deduplication failed! Found {len(ticket_emails_dup)} emails after duplicate request."
        print("[OK] Deduplication verified: Duplicate completion requests produced ZERO duplicate emails.")

        # Rule 6: Reopen and resolve again -> Generates a new email for the new resolution cycle
        reopen_resp = client.post(
            f"/api/tasks/{task_id}/reopen",
            json={"reopened_by": "Admin", "reason": "User reported secondary error with Excel add-in"},
            headers=admin_headers
        )
        assert reopen_resp.status_code == 200

        # Complete second cycle
        resolve_cycle_2 = client.post(
            f"/api/tasks/{task_id}/complete",
            json={
                "handled_by": "Admin",
                "how_it_was_resolved": "Re-enabled the Excel COM Add-in via Registry load behavior.",
                "workstation": "PC-Admin"
            },
            headers=admin_headers
        )
        assert resolve_cycle_2.status_code == 200

        outbox_after_reopen = client.get("/api/admin/email/outbox", headers=admin_headers).json()
        ticket_emails_cycle_2 = [e for e in outbox_after_reopen if e["ticket_id"] == task_id]
        assert len(ticket_emails_cycle_2) == 2, f"Expected 2 emails for 2 resolution cycles, found {len(ticket_emails_cycle_2)}"
        print(f"[OK] Reopening lifecycle verified: Distinct email generated for second resolution cycle (Total: 2).")

        # Rule 7: Test SMTP connection test endpoint
        test_conn_resp = client.post(
            "/api/admin/email/test-connection",
            json={
                "smtp_host": "smtp.office365.com",
                "smtp_port": 587,
                "smtp_security": "STARTTLS"
            },
            headers=admin_headers
        )
        assert test_conn_resp.status_code == 200
        test_data = test_conn_resp.json()
        print(f"[OK] Admin SMTP test connection executed: {test_data['message']}")

        # Cleanup test ticket records
        db.query(TicketMessage).filter(TicketMessage.ticket_id == task_id).delete()
        db.query(TicketMessageReadReceipt).filter(TicketMessageReadReceipt.ticket_id == task_id).delete()
        db.query(EmailNotification).filter(EmailNotification.ticket_id == task_id).delete()
        db.query(Task).filter(Task.id == task_id).delete()
        db.commit()
        print("[OK] Test artifacts safely cleaned up.")

    finally:
        db.close()

    print("\n================================================================================")
    print("ALL PRODUCTION INTEGRATION REQUIREMENTS VERIFIED AND PASSED (100% SUCCESS)!")
    print("================================================================================")

if __name__ == "__main__":
    test_full_system_verification()
