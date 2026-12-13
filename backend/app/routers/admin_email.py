from datetime import datetime
from typing import List, Dict, Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import desc

from ..database import get_db
from ..models import EmailNotification
from ..schemas import (
    EmailConfigUpdate,
    EmailConfigOut,
    EmailTestConnectionRequest,
    EmailTestConnectionResponse,
    EmailNotificationOut
)
from ..email_service import (
    get_or_create_email_config, 
    test_smtp_configuration,
    generate_resolution_email_templates,
    send_smtp_message
)
from ..auth import encrypt_secret
from ..core.security import get_current_admin_user, log_security_event

router = APIRouter(tags=["admin-email"])

# ----------------- ADMIN EMAIL CONFIGURATION & OUTBOX -----------------

@router.get("/api/admin/email/config", response_model=EmailConfigOut)
def get_email_configuration(
    current_user: Dict[str, Any] = Depends(get_current_admin_user),
    db: Session = Depends(get_db)
):
    """
    Administrator-only: Returns the current email delivery configuration.
    Masks SMTP password for security.
    """
    config = get_or_create_email_config(db)
    return EmailConfigOut(
        id=config.id,
        smtp_host=config.smtp_host,
        smtp_port=config.smtp_port,
        smtp_security=config.smtp_security,
        smtp_username=config.smtp_username,
        has_password=bool(config.smtp_password),
        from_name=config.from_name,
        from_email=config.from_email,
        management_recipient_email=config.management_recipient_email,
        is_enabled=config.is_enabled,
        last_tested_at=config.last_tested_at,
        last_test_status=config.last_test_status,
        updated_at=config.updated_at,
        updated_by=config.updated_by
    )


@router.put("/api/admin/email/config", response_model=EmailConfigOut)
def update_email_configuration(
    updates: EmailConfigUpdate,
    current_user: Dict[str, Any] = Depends(get_current_admin_user),
    db: Session = Depends(get_db)
):
    """
    Administrator-only: Updates the email delivery settings.
    Encrypts SMTP password at rest using AES-256.
    Enforces that exactly ONE management recipient address is set.
    """
    config = get_or_create_email_config(db)

    for field, val in updates.model_dump(exclude_unset=True).items():
        if val is not None:
            if field == "smtp_password":
                clean_pw = val.strip()
                if not clean_pw:
                    continue  # Do not overwrite with blank password
                encrypted_pw = encrypt_secret(clean_pw)
                setattr(config, field, encrypted_pw)
            else:
                setattr(config, field, val)

    config.updated_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    config.updated_by = current_user.get("name", "Administrator")

    db.commit()
    db.refresh(config)

    log_security_event(
        db,
        event_type="ADMIN_ACTION",
        action="Updated Outgoing Mail Server Configuration",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        resource_type="email_config",
        resource_id=config.id,
        details=f"SMTP Host: {config.smtp_host}:{config.smtp_port}, Security: {config.smtp_security}, Management Recipient: {config.management_recipient_email}"
    )

    return EmailConfigOut(
        id=config.id,
        smtp_host=config.smtp_host,
        smtp_port=config.smtp_port,
        smtp_security=config.smtp_security,
        smtp_username=config.smtp_username,
        has_password=bool(config.smtp_password),
        from_name=config.from_name,
        from_email=config.from_email,
        management_recipient_email=config.management_recipient_email,
        is_enabled=config.is_enabled,
        last_tested_at=config.last_tested_at,
        last_test_status=config.last_test_status,
        updated_at=config.updated_at,
        updated_by=config.updated_by
    )


@router.post("/api/admin/email/test-connection", response_model=EmailTestConnectionResponse)
def test_email_connection(
    req: EmailTestConnectionRequest,
    current_user: Dict[str, Any] = Depends(get_current_admin_user),
    db: Session = Depends(get_db)
):
    """
    Administrator-only: Tests SMTP connection handshake with provided settings or current database settings.
    Strictly restricts test recipients to management address to prevent open relay abuse.
    """
    config = get_or_create_email_config(db)

    host = req.smtp_host or config.smtp_host
    port = req.smtp_port or config.smtp_port
    security = req.smtp_security or config.smtp_security
    username = req.smtp_username if req.smtp_username is not None else config.smtp_username
    password = req.smtp_password if req.smtp_password is not None else config.smtp_password
    from_email = req.from_email or config.from_email

    # Anti-abuse restriction: only allowed management or IT support addresses
    allowed_recipients = {
        (config.management_recipient_email or "").strip().lower(),
        "manager@example.com",
        "it.support@example.com"
    }
    raw_recipient = (req.test_recipient_email or config.management_recipient_email or "").strip()
    test_recipient = raw_recipient if (raw_recipient and raw_recipient.lower() in allowed_recipients) else config.management_recipient_email

    success, message = test_smtp_configuration(
        host=host,
        port=port,
        security=security,
        username=username,
        password=password,
        from_email=from_email,
        test_recipient=test_recipient
    )

    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    config.last_tested_at = now_str
    config.last_test_status = ("Success: " if success else "Failed: ") + message
    db.commit()

    log_security_event(
        db,
        event_type="ADMIN_ACTION",
        action="Tested SMTP Mail Server Handshake",
        status="SUCCESS" if success else "FAILED",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        resource_type="email_config",
        details=f"Target Host: {host}:{port}, Result: {message[:100]}"
    )

    return EmailTestConnectionResponse(
        success=success,
        message=message,
        details={
            "host": host,
            "port": port,
            "security": security,
            "tested_at": now_str
        }
    )


@router.post("/api/admin/email/send-test-ticket")
def send_test_mock_ticket_email(
    current_user: Dict[str, Any] = Depends(get_current_admin_user),
    db: Session = Depends(get_db)
):
    """
    Administrator-only: Dispatches a realistic corporate mock resolved ticket email
    to the configured management recipient email using the official Enterprise IT Egyptian Royal Gold template.
    """
    config = get_or_create_email_config(db)
    if not config.smtp_host:
        raise HTTPException(status_code=400, detail="SMTP Host is not configured. Please configure host and save.")
    if not config.management_recipient_email:
        raise HTTPException(status_code=400, detail="Management recipient email is not configured.")

    recipient = config.management_recipient_email.strip()

    class MockResolvedTask:
        task_number = 1001
        ticket_code = "IT-1001"
        problem_title = "ERP Network Connection Stability & Gateway Optimization"
        issue = "Intermittent network latency and packet drop reported during ERP accounting voucher posting."
        actual_working_seconds = 1080  # 18 mins
        duration_mins = 18
        total_elapsed_seconds = 1500  # 25 mins
        device_type = "Laptop"
        device_name = "JM-LAPTOP-01"
        asset_id = "JM-IT-0042"
        location = "Administration Building — Floor 2"
        contact_info = "Ext. 204"
        category = "Network & Infrastructure"
        priority = "High"
        created_at = (datetime.now() - timedelta(minutes=25)).strftime("%Y-%m-%d %H:%M:%S")
        date = (datetime.now() - timedelta(minutes=25)).strftime("%Y-%m-%d %H:%M:%S")
        resolved_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        resolved_by = current_user.get("name") or "IT Admin"
        handled_by = current_user.get("name") or "IT Admin"
        how_it_was_resolved = (
            "Diagnosed intermittent negotiation issue on local floor switch. "
            "Re-crimped RJ45 patch cable, flushed ARP cache, and validated zero packet loss across 1,000 ICMP packets. "
            "End-to-end ERP response latency verified below 2ms. All transactional services fully operational."
        )
        emp_name = "Ahmed Mohamed"
        department = "Finance Management"

    mock_task = MockResolvedTask()
    subject, body_text, body_html = generate_resolution_email_templates(
        mock_task, 
        employee_email="employee@example.com"
    )
    subject = f"[TEST / تجريبي] {subject}"

    from_name = config.from_name or "IT Support Desk"
    from_email = config.from_email or config.smtp_username or "it.support@example.com"

    success, message = send_smtp_message(
        host=config.smtp_host,
        port=config.smtp_port or 587,
        security=config.smtp_security or "STARTTLS",
        username=config.smtp_username,
        password=config.smtp_password,
        from_name=from_name,
        from_email=from_email,
        to_email=recipient,
        subject=subject,
        body_text=body_text,
        body_html=body_html,
        timeout=15
    )

    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    config.last_tested_at = now_str
    config.last_test_status = ("Mock Ticket Sent: " if success else "Mock Ticket Failed: ") + message
    db.commit()

    log_security_event(
        db,
        event_type="ADMIN_ACTION",
        action="Sent Mock Ticket Test Email",
        status="SUCCESS" if success else "FAILED",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        resource_type="email_config",
        details=f"Recipient: {recipient}, Result: {message[:100]}"
    )

    if not success:
        raise HTTPException(status_code=500, detail=f"Failed to send mock ticket email: {message}")

    return {
        "success": True,
        "message": f"Test resolution email for mock ticket #1001 successfully delivered to {recipient}",
        "recipient": recipient,
        "subject": subject,
        "sent_at": now_str
    }


@router.get("/api/admin/email/outbox", response_model=List[EmailNotificationOut])
def get_email_outbox(
    limit: int = 50,
    current_user: Dict[str, Any] = Depends(get_current_admin_user),
    db: Session = Depends(get_db)
):
    """
    Administrator-only: Returns recent management resolution emails from the transactional outbox queue.
    """
    return db.query(EmailNotification).order_by(desc(EmailNotification.created_at)).limit(limit).all()


@router.post("/api/admin/email/outbox/{notification_id}/retry")
def retry_failed_email(
    notification_id: str,
    current_user: Dict[str, Any] = Depends(get_current_admin_user),
    db: Session = Depends(get_db)
):
    notif = db.query(EmailNotification).filter(EmailNotification.id == notification_id).first()
    if not notif:
        raise HTTPException(status_code=404, detail="Email notification not found")
    notif.status = "pending"
    notif.retry_count = 0
    notif.next_retry_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    db.commit()
    return {"status": "queued_for_retry", "notification_id": notification_id}


