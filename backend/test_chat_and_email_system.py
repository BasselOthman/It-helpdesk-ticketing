import os
import sys
import uuid
from datetime import datetime

# Setup sys.path
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.database import SessionLocal, engine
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
from app.ticket_service import complete_ticket
from app.email_service import (
    queue_resolution_email, 
    get_or_create_email_config, 
    generate_resolution_email_templates
)
from app.chat_service import (
    get_authenticated_user_context,
    verify_ticket_access,
    get_unread_count_for_user
)

def run_e2e_tests():
    db = SessionLocal()
    print("==================================================================")
    print("RUNNING E2E TESTS: REAL-TIME TICKET CHAT & MANAGEMENT RESOLUTION EMAIL")
    print("==================================================================")

    try:
        # 1. Setup email configuration
        config = get_or_create_email_config(db)
        config.management_recipient_email = "manager@example.com"
        config.from_email = "it.support@example.com"
        config.from_name = "Enterprise IT IT Support"
        config.is_enabled = True
        db.commit()
        print("[PASS] Global Email Configuration active. Management recipient:", config.management_recipient_email)

        # 2. Setup test sessions
        # Employee session: Sarah Jenkins (Finance)
        emp_token = "test_atk_sarah_finance"
        db.query(UserSessionRecord).filter(UserSessionRecord.token == emp_token).delete()
        emp_session = UserSessionRecord(
            id=str(uuid.uuid4()),
            token=emp_token,
            refresh_token="test_rtk_sarah",
            employee_name="Sarah Jenkins",
            department="Finance Management",
            role="Finance Specialist",
            is_admin=False,
            created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            expires_at="2099-01-01 00:00:00",
            is_revoked=False
        )
        db.add(emp_session)

        # Another employee session: Omar Khaled (Engineering) - for IDOR check
        other_token = "test_atk_omar_eng"
        db.query(UserSessionRecord).filter(UserSessionRecord.token == other_token).delete()
        other_session = UserSessionRecord(
            id=str(uuid.uuid4()),
            token=other_token,
            refresh_token="test_rtk_omar",
            employee_name="Omar Khaled",
            department="Engineering Management",
            role="Lead Systems Engineer",
            is_admin=False,
            created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            expires_at="2099-01-01 00:00:00",
            is_revoked=False
        )
        db.add(other_session)

        # IT Technician session: IT Admin
        it_token = "test_atk_admin_it"
        db.query(UserSessionRecord).filter(UserSessionRecord.token == it_token).delete()
        it_session = UserSessionRecord(
            id=str(uuid.uuid4()),
            token=it_token,
            refresh_token="test_rtk_admin",
            employee_name="Admin",
            department="IT Management",
            role="IT Administrator & Lead",
            is_admin=True,
            created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            expires_at="2099-01-01 00:00:00",
            is_revoked=False
        )
        db.add(it_session)
        db.commit()

        # 3. Create a test ticket for Sarah
        # Clean up any residual test ticket or messages with this test data first
        db.query(TicketMessage).filter(TicketMessage.client_message_id.in_(["cid-msg-001", "cid-msg-002"])).delete()
        db.query(Task).filter(Task.task_number == 99901).delete()
        db.commit()

        test_task_id = str(uuid.uuid4())
        task = Task(
            id=test_task_id,
            task_number=99901,
            ticket_code="IT-FIN-20261112-1000-01",
            date=datetime.now().strftime("%Y-%m-%d %H:%M"),
            created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            emp_name="Sarah Jenkins",
            affected_emp_name="Sarah Jenkins",
            department="Finance Management",
            device_type="Laptop",
            device_name="FIN-LAP-04",
            asset_id="LAP-042",
            problem_title="Cannot access ERP financial server",
            issue="ERP login returns connection timeout error when trying to access general ledger.",
            category="Software / App",
            priority="High",
            status="New",
            created_by="Sarah Jenkins (Finance Management)",
            source="Department Reporter",
            version=1
        )
        db.add(task)
        db.commit()
        db.refresh(task)
        print(f"[PASS] Created test ticket {task.ticket_code} (#{task.task_number}) for {task.emp_name}")

        # 4. Security / IDOR validation
        emp_ctx = get_authenticated_user_context(db, f"Bearer {emp_token}")
        other_ctx = get_authenticated_user_context(db, f"Bearer {other_token}")
        it_ctx = get_authenticated_user_context(db, f"Bearer {it_token}")

        assert emp_ctx is not None, "Employee context failed to resolve"
        assert other_ctx is not None, "Other context failed to resolve"
        assert it_ctx is not None, "IT context failed to resolve"

        assert verify_ticket_access(task, emp_ctx) is True, "Owner employee should have access"
        assert verify_ticket_access(task, it_ctx) is True, "IT specialist should have access"
        assert verify_ticket_access(task, other_ctx) is False, "Unrelated employee MUST NOT have access (IDOR blocked)"
        print("[PASS] Security authorization verified: IDOR access restriction strictly enforced.")

        # 5. Message sending & idempotency
        client_id_1 = "cid-msg-001"
        msg1 = TicketMessage(
            id=str(uuid.uuid4()),
            ticket_id=task.id,
            sender_user_id=emp_ctx["user_id"],
            sender_name=emp_ctx["name"],
            sender_type="employee",
            sender_department=emp_ctx["department"],
            message_content="Hello IT, the error specifically says 'SQL Socket timeout 1433'.",
            client_message_id=client_id_1,
            created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        )
        db.add(msg1)
        db.commit()
        print(f"[PASS] Employee message saved permanently: '{msg1.message_content}'")

        # Check unread count: IT should see 1 unread message
        unread_for_it = get_unread_count_for_user(db, task.id, it_ctx)
        assert unread_for_it == 1, f"Expected 1 unread message for IT, got {unread_for_it}"
        print(f"[PASS] Unread tracking: IT has {unread_for_it} unread message.")

        # IT reads and replies
        read_receipt_it = TicketMessageReadReceipt(
            id=str(uuid.uuid4()),
            ticket_id=task.id,
            user_id=it_ctx["user_id"],
            user_name=it_ctx["name"],
            user_type="it_staff",
            last_read_message_id=msg1.id,
            last_read_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        )
        db.add(read_receipt_it)
        db.commit()

        unread_for_it_after_read = get_unread_count_for_user(db, task.id, it_ctx)
        assert unread_for_it_after_read == 0, f"Expected 0 unread for IT after read, got {unread_for_it_after_read}"
        print("[PASS] Read receipt acknowledged: Unread count reset to 0 for IT.")

        # IT sends a reply
        msg2 = TicketMessage(
            id=str(uuid.uuid4()),
            ticket_id=task.id,
            sender_user_id=it_ctx["user_id"],
            sender_name=it_ctx["name"],
            sender_type="it_staff",
            sender_department="IT Management",
            message_content="Thanks Sarah, investigating the firewall routing rule on the ERP gateway.",
            client_message_id="cid-msg-002",
            created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        )
        db.add(msg2)
        db.commit()

        unread_for_emp = get_unread_count_for_user(db, task.id, emp_ctx)
        assert unread_for_emp == 1, f"Expected 1 unread message for Employee, got {unread_for_emp}"
        print(f"[PASS] Employee unread tracking: Employee has {unread_for_emp} unread message from IT.")

        # Verify NO email was queued for ticket creation or chat messages
        queued_count_non_resolved = db.query(EmailNotification).filter(EmailNotification.ticket_id == task.id).count()
        assert queued_count_non_resolved == 0, f"No email should be queued before resolution! Found: {queued_count_non_resolved}"
        print("[PASS] Verified: Zero emails queued during ticket creation and chat exchanges.")

        # 6. Resolve ticket & verify management resolution email
        complete_ticket(
            db, 
            task, 
            handled_by="Admin", 
            how_it_was_resolved="Updated the subnet routing rule on the finance VLAN and restarted the SQL gateway listener. Connectivity verified.",
            workstation="PC-Admin"
        )
        db.commit()
        db.refresh(task)

        # Queue resolution email
        notifs1 = queue_resolution_email(db, task, "Admin", task.how_it_was_resolved)
        db.commit()

        assert notifs1 is not None and len(notifs1) > 0, "Email should be queued on ticket resolution"
        notif1 = notifs1[0] if isinstance(notifs1, list) else notifs1
        assert notif1.recipient_email == "manager@example.com", f"Recipient should be management: {notif1.recipient_email}"
        assert notif1.status == "pending", f"Initial status should be pending: {notif1.status}"
        assert task.ticket_code in notif1.subject, "Subject must contain ticket reference"
        assert "Admin" in notif1.body_html, "Body must contain resolving technician"
        assert "VLAN" in notif1.body_html, "Body must contain resolution description"
        print(f"[PASS] Management resolution email successfully queued in PostgreSQL outbox for {notif1.recipient_email}.")

        # 7. Deduplication test: repeated clicks / retries MUST NOT create duplicate emails
        notif_duplicate_attempt = queue_resolution_email(db, task, "Admin", task.how_it_was_resolved)
        db.commit()
        queued_total = db.query(EmailNotification).filter(EmailNotification.ticket_id == task.id).count()
        assert queued_total == 1, f"Expected exactly 1 queued email, found {queued_total} (deduplication failed)"
        print("[PASS] Deduplication verified: Retry attempt did NOT produce a duplicate email.")

        # 8. Reopening cycle test:
        # Reopen ticket
        task.status = "In Progress"
        task.version += 1
        db.commit()

        # Resolve again in a new cycle
        complete_ticket(
            db,
            task,
            handled_by="Admin",
            how_it_was_resolved="Second resolution: Re-indexed user permissions table.",
            workstation="PC-Admin"
        )
        db.commit()
        db.refresh(task)

        notifs2 = queue_resolution_email(db, task, "Admin", task.how_it_was_resolved)
        db.commit()

        assert notifs2 is not None and len(notifs2) > 0, "New resolution cycle should generate a new email"
        notif2 = notifs2[0] if isinstance(notifs2, list) else notifs2
        assert notif2.id != notif1.id, "Second resolution must have distinct notification ID"
        assert notif2.resolution_event_id != notif1.resolution_event_id, "Second resolution must have distinct event ID"
        
        queued_total_after_reopen = db.query(EmailNotification).filter(EmailNotification.ticket_id == task.id).count()
        assert queued_total_after_reopen == 2, f"Expected 2 emails for 2 resolution cycles, found {queued_total_after_reopen}"
        print(f"[PASS] Reopen cycle verified: New resolution cycle generated exactly 1 new email (Total: {queued_total_after_reopen}).")

        # 9. Verify template rendering
        sub, txt, html = generate_resolution_email_templates(task, "sarah.jenkins@example.com")
        assert "Enterprise IT" in html.lower()
        assert "#C5A059" in html
        assert "RESOLVED" in html
        assert "Confidential" in html
        assert "sarah.jenkins@example.com" in html
        print("[PASS] Official Enterprise IT HTML & Plain text email templates validated.")

        # Clean up test artifacts
        db.query(TicketMessage).filter(TicketMessage.ticket_id == task.id).delete()
        db.query(TicketMessageReadReceipt).filter(TicketMessageReadReceipt.ticket_id == task.id).delete()
        db.query(EmailNotification).filter(EmailNotification.ticket_id == task.id).delete()
        db.query(Task).filter(Task.id == task.id).delete()
        db.commit()
        print("[PASS] Test cleanup completed successfully.")

    finally:
        db.close()

    print("==================================================================")
    print("ALL E2E SYSTEM TESTS PASSED SUCCESSFULLY!")
    print("==================================================================")

def test_chat_and_email_system_e2e():
    """Pytest wrapper for real-time ticket chat and resolution email E2E tests."""
    run_e2e_tests()

if __name__ == "__main__":
    run_e2e_tests()
