import os
import re
import html
import smtplib
import socket
import logging
import asyncio
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.image import MIMEImage
from datetime import datetime, timedelta
from typing import Optional, Tuple, List

from sqlalchemy.orm import Session
from sqlalchemy import or_, and_, func

from .models import (
    Task, 
    DepartmentStaff, 
    UserAccount, 
    Employee, 
    EmailConfiguration, 
    EmailNotification,
    generate_uuid,
    get_current_timestamp_str
)
from .auth import decrypt_secret
from .core.constants import UPLOADS_DIR

logger = logging.getLogger("it_desk.email_service")

# Default official Enterprise IT email settings
DEFAULT_MANAGEMENT_RECIPIENT = "manager@example.com"
DEFAULT_FROM_NAME = "IT Support Desk"
DEFAULT_FROM_EMAIL = "it.support@example.com"
DEFAULT_SMTP_HOST = "smtp.office365.com"
DEFAULT_SMTP_PORT = 587
DEFAULT_SMTP_SECURITY = "STARTTLS"

IMAGE_SUBTYPES = {
    ".png": "png",
    ".jpg": "jpeg",
    ".jpeg": "jpeg",
    ".gif": "gif",
    ".webp": "webp",
    ".bmp": "bmp",
}
RESOLUTION_IMAGE_CID = "resolution_attachment"


def resolve_resolution_image_file(task: Optional[Task]) -> Optional[Tuple[str, str, str]]:
    """
    Resolves a task's resolution attachment if it is an image stored in UPLOADS_DIR.
    Returns (file_path, display_filename, mime_subtype) or None.
    """
    if not task or not getattr(task, "resolution_attachment_path", None):
        return None
    raw_path = task.resolution_attachment_path.strip()
    if not raw_path.startswith("/api/uploads/"):
        return None
    safe_name = os.path.basename(raw_path[len("/api/uploads/"):].strip())
    if ".." in safe_name or not re.match(r"^[a-zA-Z0-9_\-\.]+$", safe_name):
        return None
    ext = os.path.splitext(safe_name)[1].lower()
    subtype = IMAGE_SUBTYPES.get(ext)
    if not subtype:
        return None
    file_path = os.path.join(UPLOADS_DIR, safe_name)
    if not os.path.isfile(file_path):
        return None
    display_name = (task.resolution_attachment_filename or safe_name).strip() or safe_name
    return file_path, display_name, subtype


def get_or_create_email_config(db: Session) -> EmailConfiguration:
    """
    Retrieves the global email configuration singleton, creating it with defaults if empty.
    """
    config = db.query(EmailConfiguration).first()
    if not config:
        config = EmailConfiguration(
            id=generate_uuid(),
            smtp_host=DEFAULT_SMTP_HOST,
            smtp_port=DEFAULT_SMTP_PORT,
            smtp_security=DEFAULT_SMTP_SECURITY,
            smtp_username="",
            smtp_password="",
            from_name=DEFAULT_FROM_NAME,
            from_email=DEFAULT_FROM_EMAIL,
            management_recipient_email=DEFAULT_MANAGEMENT_RECIPIENT,
            is_enabled=False,
            updated_at=get_current_timestamp_str(),
            updated_by="System"
        )
        db.add(config)
        db.commit()
        db.refresh(config)
    return config


def generate_resolution_email_templates(
    task: Task, 
    employee_email: Optional[str] = None,
    is_employee_copy: bool = False
) -> Tuple[str, str, str]:
    """
    Generates subject, plain-text body, and HTML body formatted with official
    Enterprise IT corporate branding (Egyptian Royal Gold #C5A059, Obsidian #080C14).
    Supports two copies:
    1. IT / Management copy (is_employee_copy=False)
    2. Reporting Employee resolution notice copy (is_employee_copy=True)
    Outlook and Gmail compatible (clean table-based layout with inline styling).
    Lightweight, structured normal email with NO PDF or binary file attachments to minimize mailbox footprint.
    """
    ticket_ref = task.ticket_code or f"IT-{task.task_number:04d}"
    if is_employee_copy:
        subject = f"[RESOLVED] Your IT Support Ticket #{task.task_number} ({ticket_ref}) — {task.problem_title or task.issue[:50]}"
    else:
        subject = f"[RESOLVED] IT Ticket #{task.task_number} ({ticket_ref}) — {task.problem_title or task.issue[:50]}"

    # Durations
    actual_mins = max(1, round((task.actual_working_seconds or (task.duration_mins * 60)) / 60))
    elapsed_mins = max(1, round((task.total_elapsed_seconds or (actual_mins * 60)) / 60))

    elapsed_str = f"{elapsed_mins} minutes"
    if elapsed_mins >= 60:
        hrs = elapsed_mins // 60
        rem = elapsed_mins % 60
        elapsed_str = f"{hrs}h {rem}m ({elapsed_mins} minutes)"

    working_str = f"{actual_mins} minutes"
    if actual_mins >= 60:
        hrs = actual_mins // 60
        rem = actual_mins % 60
        working_str = f"{hrs}h {rem}m ({actual_mins} minutes)"

    emp_email_display = employee_email if employee_email else "Not provided"
    device_label = f"{task.device_type}" + (f" ({task.device_name})" if task.device_name else "")
    asset_id_display = task.asset_id or "N/A"
    location_display = task.location or "Office floor"
    contact_display = task.contact_info or "Not provided"
    category_display = task.category or "General IT Support"
    priority_display = task.priority or "Medium"
    created_at_display = task.created_at or task.date or "N/A"
    resolved_at_display = task.resolved_at or get_current_timestamp_str()
    resolver_name = task.resolved_by or task.handled_by or "IT Support Specialist"
    how_resolved = task.how_it_was_resolved or "Issue verified and resolved successfully."
    problem_title_display = task.problem_title or "Technical Issue"

    # Priority color mapping
    prio_color = "#D97706"
    if priority_display.lower() == "urgent":
        prio_color = "#DC2626"
    elif priority_display.lower() == "high":
        prio_color = "#EA580C"
    elif priority_display.lower() == "low":
        prio_color = "#16A34A"

    # HTML Escaped strings to ensure bulletproof rendering in Outlook, Gmail, & Webmail
    esc_ticket_ref = html.escape(ticket_ref)
    esc_emp_name = html.escape(task.emp_name or "Employee")
    esc_dept = html.escape(task.department or "General")
    esc_email = html.escape(emp_email_display)
    esc_contact = html.escape(contact_display)
    esc_location = html.escape(location_display)
    esc_device = html.escape(device_label)
    esc_asset_id = html.escape(asset_id_display)
    esc_category = html.escape(category_display)
    esc_priority = html.escape(priority_display)
    esc_created_at = html.escape(created_at_display)
    esc_resolved_at = html.escape(resolved_at_display)
    esc_resolver = html.escape(resolver_name)
    esc_problem_title = html.escape(problem_title_display)
    esc_issue = html.escape(task.issue or "").replace("\r\n", "\n").replace("\n", "<br />")
    esc_how_resolved = html.escape(how_resolved).replace("\r\n", "\n").replace("\n", "<br />")

    inline_img = resolve_resolution_image_file(task)
    resolution_img_text = ""
    resolution_img_html = ""
    if inline_img:
        _, img_display_name, _ = inline_img
        esc_img_name = html.escape(img_display_name)
        resolution_img_text = f"\nResolution Picture: {img_display_name} (embedded inline)\n"
        resolution_img_html = f"""
                    <div style="margin-top: 12px;">
                      <div style="color: #166534; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">
                        Resolution Picture ({esc_img_name}):
                      </div>
                      <div style="background-color: #FFFFFF; padding: 8px; border-radius: 4px; border: 1px solid #DCFCE7; text-align: center;">
                        <img src="cid:{RESOLUTION_IMAGE_CID}" alt="{esc_img_name}" style="max-width: 100%; max-height: 420px; width: auto; height: auto; display: block; margin: 0 auto; border-radius: 4px;" />
                      </div>
                    </div>"""

    # 1. Plain Text Fallback
    body_text = f"""======================================================================
IT SUPPORT MANAGEMENT RESOLUTION NOTICE
======================================================================

Ticket:        #{task.task_number} ({ticket_ref})
Status:        Completed & Verified
Priority:      {priority_display}
Resolved At:   {resolved_at_display}
Resolved By:   {resolver_name}

Employee:      {task.emp_name} ({task.department}) — {emp_email_display}

Problem:
{problem_title_display}
{task.issue}

Resolution / Action Taken:
{how_resolved}
{resolution_img_text}
Working Duration: {working_str} (Total: {elapsed_str})

======================================================================
Enterprise IT COMPANY
IT Support • Automated Management Outbox    Confidential • Management Only
======================================================================
"""

    # 2. Rich HTML Template
    body_html = f"""<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml" lang="en">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>IT Ticket Resolution Notice — #{task.task_number}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #F8FAFC; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #0F172A;">
  <table border="0" cellpadding="0" cellspacing="0" width="100%" style="table-layout: fixed; background-color: #F8FAFC; padding: 24px 8px;">
    <tr>
      <td align="center">
        <!-- Main Container (600px) -->
        <table border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 600px; background-color: #FFFFFF; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 12px rgba(15, 23, 42, 0.06); border: 1px solid #E2E8F0;">
          
          <!-- Corporate Obsidian Header with Egyptian Royal Gold Accent -->
          <tr>
            <td style="background-color: #080C14; padding: 20px 24px; border-bottom: 3px solid #C5A059;">
              <table border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td>
                    <div style="color: #C5A059; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 2px; margin-bottom: 3px;">
                      Enterprise IT
                    </div>
                    <div style="color: #FFFFFF; font-size: 17px; font-weight: 700; letter-spacing: -0.2px;">
                      IT Support Service Desk
                    </div>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display: inline-block; background-color: #047857; color: #FFFFFF; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; padding: 5px 12px; border-radius: 4px; border: 1px solid #10B981;">
                      RESOLVED
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Notice Bar -->
          <tr>
            <td style="background-color: #FAF5EB; padding: 10px 24px; border-bottom: 1px solid #DFC58E;">
              <table border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td style="color: #936E3A; font-size: 12px; font-weight: 600;">
                    Management Resolution Notice &bull; Ticket <strong style="color: #080C14; font-family: monospace; font-size: 13px;">#{task.task_number}</strong> ({esc_ticket_ref})
                  </td>
                  <td align="right" style="color: #936E3A; font-size: 11px;">
                    {esc_resolved_at}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding: 24px;">

              <!-- Issue & Resolution Highlight Box -->
              <table border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #F0FDF4; border: 1px solid #86EFAC; border-left: 4px solid #16A34A; border-radius: 6px; margin-bottom: 20px;">
                <tr>
                  <td style="padding: 16px;">
                    <div style="color: #166534; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 6px;">
                      &#10003; Issue Resolved &amp; Verified
                    </div>
                    {f'<div style="color: #0F172A; font-size: 14px; font-weight: 700; margin-bottom: 6px;">{esc_problem_title}</div>' if task.problem_title else ''}
                    <div style="color: #334155; font-size: 12px; line-height: 1.5; margin-bottom: 12px;">
                      {esc_issue}
                    </div>
                    <div style="color: #166534; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px;">
                      Resolution / Action Taken:
                    </div>
                    <div style="color: #0F172A; font-size: 13px; line-height: 1.6; background-color: #FFFFFF; padding: 12px 14px; border-radius: 4px; border: 1px solid #DCFCE7;">
                      {esc_how_resolved}
                    </div>{resolution_img_html}
                  </td>
                </tr>
              </table>

              <!-- Ticket Key Details Table -->
              <table border="0" cellpadding="0" cellspacing="0" width="100%" style="border-collapse: collapse; font-size: 12px; border: 1px solid #E2E8F0; border-radius: 6px; overflow: hidden;">
                <tr style="background-color: #F8FAFC;">
                  <td style="padding: 9px 12px; color: #475569; width: 130px; font-weight: 700; border-bottom: 1px solid #E2E8F0; border-right: 1px solid #E2E8F0;">Employee &amp; Dept:</td>
                  <td style="padding: 9px 12px; color: #0F172A; border-bottom: 1px solid #E2E8F0;">
                    <strong>{esc_emp_name}</strong> &bull; {esc_dept} &bull; <span style="color: #64748B;">{esc_email}</span>
                  </td>
                </tr>
                <tr>
                  <td style="padding: 9px 12px; color: #475569; font-weight: 700; border-bottom: 1px solid #E2E8F0; border-right: 1px solid #E2E8F0;">Resolved By:</td>
                  <td style="padding: 9px 12px; color: #0F172A; font-weight: 700; border-bottom: 1px solid #E2E8F0;">
                    <span style="color: #166534;">{esc_resolver}</span>
                  </td>
                </tr>
                <tr style="background-color: #F8FAFC;">
                  <td style="padding: 9px 12px; color: #475569; font-weight: 700; border-bottom: 1px solid #E2E8F0; border-right: 1px solid #E2E8F0;">Priority &amp; Status:</td>
                  <td style="padding: 9px 12px; color: #0F172A; border-bottom: 1px solid #E2E8F0;">
                    <span style="font-weight: 700; color: {prio_color};">{esc_priority}</span> &bull; Completed
                  </td>
                </tr>
                <tr>
                  <td style="padding: 9px 12px; color: #475569; font-weight: 700; border-right: 1px solid #E2E8F0;">Working Duration:</td>
                  <td style="padding: 9px 12px; color: #0F172A;">
                    <strong>{working_str}</strong> <span style="color: #64748B;">(Total turnaround: {elapsed_str})</span>
                  </td>
                </tr>
              </table>

            </td>
          </tr>

          <!-- Corporate Footer -->
          <tr>
            <td style="background-color: #0B111F; padding: 16px 24px; border-top: 1px solid #24334C;">
              <table border="0" cellpadding="0" cellspacing="0" width="100%">
                <tr>
                  <td>
                    <div style="color: #C5A059; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px;">
                      Enterprise IT COMPANY
                    </div>
                    <div style="color: #94A3B8; font-size: 10px; margin-top: 2px;">
                      IT Support &bull; Automated Management Outbox
                    </div>
                  </td>
                  <td align="right" valign="middle" style="color: #64748B; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px;">
                    Confidential &bull; Management Only
                  </td>
                </tr>
              </table>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
"""

    return subject, body_text, body_html


def queue_resolution_email(
    db: Session, 
    task: Task, 
    handled_by: str, 
    how_it_was_resolved: str
) -> List[EmailNotification]:
    """
    Transactional Outbox: Queues resolution email(s) for a resolution cycle.
    Ensures 2 separate emails are queued:
    1. Sent to IT account (the email address configured in the automated emails tab).
    2. Sent to the employee (if the reporting/affected employee has an email address registered).
    Prevents duplicates via unique resolution_event_id per recipient.
    """
    config = get_or_create_email_config(db)
    mgmt_recipient = (config.management_recipient_email or "").strip()

    # Look up employee email from DepartmentStaff, UserAccount, created_by, or contact_info
    emp_email = None

    # 1. By reporter_staff_id (DepartmentStaff or UserAccount)
    if task.reporter_staff_id:
        staff = db.query(DepartmentStaff).filter(DepartmentStaff.id == task.reporter_staff_id).first()
        if staff and staff.email and "@" in staff.email:
            emp_email = staff.email.strip()
        if not emp_email:
            user_acc = db.query(UserAccount).filter(UserAccount.id == task.reporter_staff_id).first()
            if user_acc and user_acc.email and "@" in user_acc.email:
                emp_email = user_acc.email.strip()

    # 2. By emp_name (UserAccount or DepartmentStaff)
    if not emp_email and task.emp_name:
        emp_clean = task.emp_name.strip()
        if "(" in emp_clean:
            emp_clean = emp_clean.split("(")[0].strip()

        user_acc = db.query(UserAccount).filter(
            or_(
                func.lower(UserAccount.full_name) == emp_clean.lower(),
                func.lower(UserAccount.username) == emp_clean.lower(),
                UserAccount.full_name.ilike(f"%{emp_clean}%")
            )
        ).first()
        if user_acc and user_acc.email and "@" in user_acc.email:
            emp_email = user_acc.email.strip()

        if not emp_email:
            staff = db.query(DepartmentStaff).filter(
                or_(
                    func.lower(DepartmentStaff.name) == emp_clean.lower(),
                    DepartmentStaff.name.ilike(f"%{emp_clean}%")
                )
            ).first()
            if staff and staff.email and "@" in staff.email:
                emp_email = staff.email.strip()

    # 3. By affected_emp_name
    if not emp_email and task.affected_emp_name:
        aff_clean = task.affected_emp_name.strip()
        if "(" in aff_clean:
            aff_clean = aff_clean.split("(")[0].strip()

        user_acc = db.query(UserAccount).filter(
            or_(
                func.lower(UserAccount.full_name) == aff_clean.lower(),
                func.lower(UserAccount.username) == aff_clean.lower(),
                UserAccount.full_name.ilike(f"%{aff_clean}%")
            )
        ).first()
        if user_acc and user_acc.email and "@" in user_acc.email:
            emp_email = user_acc.email.strip()

        if not emp_email:
            staff = db.query(DepartmentStaff).filter(
                or_(
                    func.lower(DepartmentStaff.name) == aff_clean.lower(),
                    DepartmentStaff.name.ilike(f"%{aff_clean}%")
                )
            ).first()
            if staff and staff.email and "@" in staff.email:
                emp_email = staff.email.strip()

    # 4. By created_by
    if not emp_email and task.created_by:
        cb_clean = task.created_by.strip()
        if "(" in cb_clean:
            cb_clean = cb_clean.split("(")[0].strip()
        if "@" in cb_clean and "." in cb_clean:
            emp_email = cb_clean
        else:
            staff = db.query(DepartmentStaff).filter(
                or_(
                    func.lower(DepartmentStaff.name) == cb_clean.lower(),
                    DepartmentStaff.name.ilike(f"%{cb_clean}%")
                )
            ).first()
            if staff and staff.email and "@" in staff.email:
                emp_email = staff.email.strip()
            if not emp_email:
                user_acc = db.query(UserAccount).filter(
                    or_(
                        func.lower(UserAccount.full_name) == cb_clean.lower(),
                        func.lower(UserAccount.username) == cb_clean.lower(),
                        UserAccount.full_name.ilike(f"%{cb_clean}%")
                    )
                ).first()
                if user_acc and user_acc.email and "@" in user_acc.email:
                    emp_email = user_acc.email.strip()

    # 5. By contact_info
    if not emp_email and task.contact_info and "@" in task.contact_info:
        for chunk in task.contact_info.replace(",", " ").replace(";", " ").split():
            clean_chunk = chunk.strip("<>()[]\"' \t\r\n")
            if "@" in clean_chunk and "." in clean_chunk:
                emp_email = clean_chunk
                break

    queued_notifications = []

    # 1. IT Account resolution email (the one specified in automated emails tab)
    if mgmt_recipient:
        subject_mgmt, body_text_mgmt, body_html_mgmt = generate_resolution_email_templates(
            task, emp_email, is_employee_copy=False
        )
        mgmt_event_id = f"res_{task.id}_{task.version}_{task.resolved_at or get_current_timestamp_str()}_mgmt"
        legacy_event_id = f"res_{task.id}_{task.version}_{task.resolved_at or get_current_timestamp_str()}"
        existing_mgmt = db.query(EmailNotification).filter(
            or_(
                EmailNotification.resolution_event_id == mgmt_event_id,
                EmailNotification.resolution_event_id == legacy_event_id
            )
        ).first()
        if not existing_mgmt:
            mgmt_notif = EmailNotification(
                id=generate_uuid(),
                ticket_id=task.id,
                resolution_event_id=mgmt_event_id,
                recipient_email=mgmt_recipient,
                event_type="ticket.resolved.management",
                subject=subject_mgmt,
                body_html=body_html_mgmt,
                body_text=body_text_mgmt,
                status="pending",
                created_at=get_current_timestamp_str(),
                retry_count=0,
                max_retries=10
            )
            db.add(mgmt_notif)
            queued_notifications.append(mgmt_notif)
            logger.info(f"Queued IT account resolution email for ticket {task.ticket_code or task.task_number} to {mgmt_recipient} (Event: {mgmt_event_id})")
    else:
        logger.warning(f"No IT account recipient configured in automated emails tab for task {task.task_number}.")

    # 2. Employee resolution email (sent to employee if employee has an email)
    if emp_email and "@" in emp_email:
        emp_clean = emp_email.strip()
        subject_emp, body_text_emp, body_html_emp = generate_resolution_email_templates(
            task, emp_clean, is_employee_copy=True
        )
        emp_event_id = f"res_{task.id}_{task.version}_{task.resolved_at or get_current_timestamp_str()}_emp"
        existing_emp = db.query(EmailNotification).filter(
            EmailNotification.resolution_event_id == emp_event_id
        ).first()
        if not existing_emp:
            emp_notif = EmailNotification(
                id=generate_uuid(),
                ticket_id=task.id,
                resolution_event_id=emp_event_id,
                recipient_email=emp_clean,
                event_type="ticket.resolved.employee",
                subject=subject_emp,
                body_html=body_html_emp,
                body_text=body_text_emp,
                status="pending",
                created_at=get_current_timestamp_str(),
                retry_count=0,
                max_retries=10
            )
            db.add(emp_notif)
            queued_notifications.append(emp_notif)
            logger.info(f"Queued employee resolution email for ticket {task.ticket_code or task.task_number} to employee {emp_clean} (Event: {emp_event_id})")

    return queued_notifications


def build_resolution_mime_message(
    from_name: str,
    from_email: str,
    to_email: str,
    subject: str,
    body_text: str,
    body_html: str,
    inline_image: Optional[Tuple[str, str, str]] = None,
) -> MIMEMultipart:
    """Builds the MIME email message, embedding the resolution picture inline when present."""
    alt_part = MIMEMultipart("alternative")
    alt_part.attach(MIMEText(body_text, "plain", "utf-8"))
    alt_part.attach(MIMEText(body_html, "html", "utf-8"))

    if inline_image and os.path.isfile(inline_image[0]):
        file_path, display_name, subtype = inline_image
        msg = MIMEMultipart("related")
        msg.attach(alt_part)
        with open(file_path, "rb") as img_f:
            img_part = MIMEImage(img_f.read(), _subtype=subtype)
        img_part.add_header("Content-ID", f"<{RESOLUTION_IMAGE_CID}>")
        img_part.add_header("Content-Disposition", "inline", filename=display_name)
        msg.attach(img_part)
    else:
        msg = alt_part

    msg["Subject"] = subject
    msg["From"] = f"{from_name} <{from_email}>" if from_name else from_email
    msg["To"] = to_email
    msg["Date"] = datetime.now().strftime("%a, %d %b %Y %H:%M:%S +0200")
    return msg


def send_smtp_message(
    host: str,
    port: int,
    security: str,
    username: Optional[str],
    password: Optional[str],
    from_name: str,
    from_email: str,
    to_email: str,
    subject: str,
    body_text: str,
    body_html: str,
    timeout: int = 15,
    inline_image: Optional[Tuple[str, str, str]] = None,
) -> Tuple[bool, str]:
    """
    Sends an email using Python's smtplib with support for STARTTLS, SSL, or plain connections.
    """
    msg = build_resolution_mime_message(
        from_name=from_name,
        from_email=from_email,
        to_email=to_email,
        subject=subject,
        body_text=body_text,
        body_html=body_html,
        inline_image=inline_image,
    )

    security_upper = (security or "STARTTLS").upper().strip()
    raw_password = decrypt_secret(password) if password else ""

    try:
        server = None
        if security_upper == "SSL":
            server = smtplib.SMTP_SSL(host, port, timeout=timeout)
        else:
            server = smtplib.SMTP(host, port, timeout=timeout)
            server.ehlo()
            if security_upper == "STARTTLS":
                server.starttls()
                server.ehlo()

        if username and raw_password:
            server.login(username, raw_password)

        server.sendmail(from_email, [to_email], msg.as_string())
        server.quit()
        return True, "Email successfully submitted to mail server."

    except smtplib.SMTPAuthenticationError as auth_err:
        return False, f"SMTP Authentication failed: {auth_err.smtp_error.decode('utf-8', errors='ignore') if hasattr(auth_err, 'smtp_error') else str(auth_err)}"
    except smtplib.SMTPConnectError as conn_err:
        return False, f"Could not connect to SMTP server at {host}:{port}. {str(conn_err)}"
    except (socket.timeout, TimeoutError):
        return False, f"Connection timed out reaching SMTP server at {host}:{port}."
    except Exception as e:
        return False, f"Delivery error: {str(e)}"


def test_smtp_configuration(
    host: str,
    port: int,
    security: str,
    username: Optional[str],
    password: Optional[str],
    from_email: str,
    test_recipient: Optional[str] = None
) -> Tuple[bool, str]:
    """
    Tests SMTP connection handshake and optionally sends a verification test email.
    """
    security_upper = (security or "STARTTLS").upper().strip()
    raw_password = decrypt_secret(password) if password else ""
    try:
        if security_upper == "SSL":
            server = smtplib.SMTP_SSL(host, port, timeout=10)
        else:
            server = smtplib.SMTP(host, port, timeout=10)
            server.ehlo()
            if security_upper == "STARTTLS":
                server.starttls()
                server.ehlo()

        if username and raw_password:
            server.login(username, raw_password)

        if test_recipient:
            test_sub = "[TEST] Enterprise IT IT Support — Mail Server Connection Test"
            test_text = "This is a verification test email from Enterprise IT IT Support System.\nConnection verified successfully."
            test_html = "<div style='font-family: sans-serif; padding: 20px; background: #FAF5EB; border-left: 4px solid #C5A059;'><h3>Enterprise IT IT Support</h3><p>Mail server connection successfully tested.</p></div>"
            
            msg = MIMEMultipart("alternative")
            msg["Subject"] = test_sub
            msg["From"] = from_email or "it.support@example.com"
            msg["To"] = test_recipient
            msg.attach(MIMEText(test_text, "plain", "utf-8"))
            msg.attach(MIMEText(test_html, "html", "utf-8"))
            server.sendmail(from_email or "it.support@example.com", [test_recipient], msg.as_string())

        server.quit()
        return True, "SMTP connection and handshake successful."

    except smtplib.SMTPAuthenticationError as auth_err:
        return False, f"SMTP Authentication failed: {str(auth_err)}"
    except Exception as e:
        return False, f"SMTP Connection test failed: {str(e)}"


# ----------------- ASYNCHRONOUS EMAIL DELIVERY WORKER -----------------

async def email_delivery_worker(get_db_func):
    """
    Background worker that runs continuously inside the central FastAPI server.
    Reliably processes the transactional outbox (email_notifications table).
    Survives restarts, retries on server outages, and never blocks HTTP requests.
    """
    logger.info("Starting automated management resolution email worker...")
    while True:
        try:
            db: Session = next(get_db_func())
            try:
                config = db.query(EmailConfiguration).first()
                if config and config.is_enabled and config.smtp_host:
                    now_str = get_current_timestamp_str()

                    # Find pending emails or failed emails ready for retry
                    pending_emails = db.query(EmailNotification).filter(
                        or_(
                            EmailNotification.status == "pending",
                            and_(
                                EmailNotification.status == "failed",
                                EmailNotification.retry_count < EmailNotification.max_retries,
                                EmailNotification.next_retry_at <= now_str
                            )
                        )
                    ).order_by(EmailNotification.created_at.asc()).limit(5).all()

                    for email_item in pending_emails:
                        inline_img = None
                        if email_item.body_html and f"cid:{RESOLUTION_IMAGE_CID}" in email_item.body_html:
                            task_obj = db.query(Task).filter(Task.id == email_item.ticket_id).first()
                            inline_img = resolve_resolution_image_file(task_obj)

                        # Attempt delivery
                        success, message = send_smtp_message(
                            host=config.smtp_host,
                            port=config.smtp_port,
                            security=config.smtp_security,
                            username=config.smtp_username,
                            password=config.smtp_password,
                            from_name=config.from_name,
                            from_email=config.from_email,
                            to_email=email_item.recipient_email,
                            subject=email_item.subject,
                            body_text=email_item.body_text,
                            body_html=email_item.body_html,
                            inline_image=inline_img,
                        )

                        if success:
                            email_item.status = "sent"
                            email_item.sent_at = get_current_timestamp_str()
                            email_item.last_error = None
                            logger.info(f"Resolution email {email_item.id} successfully sent to {email_item.recipient_email}")
                        else:
                            email_item.retry_count += 1
                            email_item.last_error = message
                            
                            # Exponential backoff: 1 min, 5 min, 15 min, 30 min, 60 min...
                            backoff_minutes = min(120, [1, 5, 15, 30, 60, 120][min(email_item.retry_count, 5)])
                            next_dt = datetime.now() + timedelta(minutes=backoff_minutes)
                            email_item.next_retry_at = next_dt.strftime("%Y-%m-%d %H:%M:%S")

                            if email_item.retry_count >= email_item.max_retries:
                                email_item.status = "failed_permanently"
                                logger.error(f"Resolution email {email_item.id} failed permanently after {email_item.retry_count} retries: {message}")
                            else:
                                email_item.status = "failed"
                                logger.warning(f"Resolution email {email_item.id} delivery attempt failed (Retry {email_item.retry_count}/{email_item.max_retries}): {message}. Next retry at {email_item.next_retry_at}")

                        db.commit()

            finally:
                db.close()

        except Exception as e:
            logger.error(f"Error in email_delivery_worker cycle: {e}")

        # Worker check frequency
        await asyncio.sleep(15)
