import uuid
from datetime import datetime
from sqlalchemy import Column, String, Integer, Text, Boolean, ForeignKey, UniqueConstraint
from sqlalchemy.orm import relationship
from .database import Base

def generate_uuid():
    return str(uuid.uuid4())

def get_current_timestamp_str():
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")

def get_current_date_minute_str():
    return datetime.now().strftime("%Y-%m-%d %H:%M")


class Department(Base):
    """
    The company's official operating departments.
    """
    __tablename__ = "departments"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    name = Column(String(100), unique=True, nullable=False, index=True)
    code = Column(String(10), unique=True, nullable=False, index=True)  # e.g. FIN, ENG, ADM, HR, IT
    description = Column(String(255), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False, index=True)
    created_at = Column(String(50), default=get_current_timestamp_str)

    # Relationships - strictly NO orphan cascade so department deletion never silently deletes staff
    staff = relationship("DepartmentStaff", back_populates="department_rel")
    devices = relationship("DeviceAsset", back_populates="department_rel")
    tasks = relationship("Task", back_populates="department_rel")


class DepartmentStaff(Base):
    """
    Staff members per department for the 2-dropdown login / selection system.
    """
    __tablename__ = "department_staff"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    name = Column(String(100), nullable=False, index=True)
    department = Column(String(100), nullable=False, index=True)
    department_id = Column(String(36), ForeignKey("departments.id", ondelete="RESTRICT"), nullable=True, index=True)
    title = Column(String(100), nullable=True)
    email = Column(String(100), nullable=True)
    employee_number = Column(String(50), nullable=True)
    anydesk_id = Column(String(50), nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(String(50), default=get_current_timestamp_str)

    # Relationships
    department_rel = relationship("Department", back_populates="staff")
    assigned_devices = relationship("DeviceAsset", back_populates="assigned_employee_rel")
    reported_tasks = relationship("Task", back_populates="reporter_staff_rel", foreign_keys="Task.reporter_staff_id")


class Employee(Base):
    """
    IT Department personnel / technicians handling and resolving tickets.
    """
    __tablename__ = "employees"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    name = Column(String(100), unique=True, nullable=False)
    role = Column(String(100), nullable=False)
    department = Column(String(100), default="IT Department")
    avatar_initials = Column(String(4), nullable=False)
    mac_address = Column(String(50), nullable=True, unique=True)
    password_hash = Column(String(255), nullable=True)
    is_active = Column(Boolean, default=True)
    created_at = Column(String(50), default=get_current_timestamp_str)

    # Relationships
    handled_tasks = relationship("Task", back_populates="assigned_tech_rel", foreign_keys="Task.assigned_tech_id")
    resolved_tasks = relationship("Task", back_populates="resolving_tech_rel", foreign_keys="Task.resolving_tech_id")
    work_sessions = relationship("WorkSession", back_populates="technician_rel")


class DeviceAsset(Base):
    """
    Permanent company hardware inventory with permanent asset IDs.
    Separates device identity (e.g. LAP-001, PRN-002) from ticket references.
    """
    __tablename__ = "device_assets"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    asset_id = Column(String(50), unique=True, nullable=False, index=True)  # e.g. LAP-001, DES-001, PRN-002
    device_type = Column(String(50), nullable=False, index=True)  # Laptop, Desktop, Printer, Monitor, Network device, Other
    brand_model = Column(String(100), nullable=True)  # e.g. Dell Latitude 5420, HP LaserJet Pro 400
    serial_number = Column(String(100), nullable=True)
    assigned_employee = Column(String(100), nullable=True)
    assigned_employee_id = Column(String(36), ForeignKey("department_staff.id", ondelete="SET NULL"), nullable=True)
    department = Column(String(100), nullable=True, index=True)
    department_id = Column(String(36), ForeignKey("departments.id", ondelete="RESTRICT"), nullable=True)
    device_name = Column(String(100), nullable=True)  # Hostname / machine name
    ip_address = Column(String(50), nullable=True)
    anydesk_id = Column(String(50), nullable=True, index=True)
    remote_provider = Column(String(50), default="anydesk")
    location = Column(String(100), nullable=True)
    status = Column(String(50), default="Active")  # Active, Under Maintenance, Retired
    is_active = Column(Boolean, default=True)
    created_at = Column(String(50), default=get_current_timestamp_str)

    # Relationships
    department_rel = relationship("Department", back_populates="devices")
    assigned_employee_rel = relationship("DepartmentStaff", back_populates="assigned_devices")
    tasks = relationship("Task", back_populates="device_asset_rel")


class Task(Base):
    """
    Centralized Support Ticket Record.
    Direct mapping to company Excel columns + operational tracking + intelligent references.
    """
    __tablename__ = "tasks"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    
    # 1. Number (Company sequential integer ID)
    task_number = Column(Integer, unique=True, index=True, nullable=False)
    
    # Intelligent ticket reference: e.g. IT-ACC-20261111-0842-001
    ticket_code = Column(String(50), unique=True, index=True, nullable=True)
    
    # 2. Date
    date = Column(String(50), nullable=False, default=get_current_date_minute_str, index=True)
    created_at = Column(String(50), default=get_current_timestamp_str, index=True)
    
    # 3. Employee Name (reporter & affected employee)
    emp_name = Column(String(100), nullable=False, index=True)
    affected_emp_name = Column(String(100), nullable=True)
    reporter_staff_id = Column(String(36), ForeignKey("department_staff.id", ondelete="RESTRICT"), nullable=True)
    
    # 4. Department
    department = Column(String(100), nullable=False, index=True)
    department_id = Column(String(36), ForeignKey("departments.id", ondelete="RESTRICT"), nullable=True)
    
    # 5. Device
    device_type = Column(String(50), nullable=False)
    device_name = Column(String(100), nullable=True)
    asset_id = Column(String(50), nullable=True, index=True)  # e.g. LAP-001, PRN-002
    device_asset_id = Column(String(36), ForeignKey("device_assets.id", ondelete="SET NULL"), nullable=True)
    ip_address = Column(String(50), nullable=True)
    anydesk_id = Column(String(50), nullable=True)
    remote_provider = Column(String(50), default="anydesk")
    
    # 6. Issue details
    problem_title = Column(String(200), nullable=True)
    issue = Column(Text, nullable=False)
    category = Column(String(100), nullable=True)  # Hardware, Software, Network, Printer, etc.
    priority = Column(String(20), default="Medium", index=True)
    
    # 7. Resolution details
    how_it_was_resolved = Column(Text, nullable=True, default="")
    resolved_at = Column(String(50), nullable=True)
    resolved_by = Column(String(100), nullable=True)
    resolving_tech_id = Column(String(36), ForeignKey("employees.id", ondelete="RESTRICT"), nullable=True)
    resolution_attachment_filename = Column(String(255), nullable=True)
    resolution_attachment_path = Column(String(255), nullable=True)
    
    # 8. Status (New, In Progress, On Hold, Completed)
    status = Column(String(50), nullable=False, default="New", index=True)
    
    # 9. Handled By / Assigned Technician
    handled_by = Column(String(100), nullable=True, index=True)
    assigned_tech_id = Column(String(36), ForeignKey("employees.id", ondelete="RESTRICT"), nullable=True)
    
    # 10. Time Tracking (Minutes & Precise Seconds)
    duration_mins = Column(Integer, default=0)
    total_duration_seconds = Column(Integer, default=0)    # Accumulated active working seconds
    actual_working_seconds = Column(Integer, default=0)    # Active work time excluding paused intervals
    total_elapsed_seconds = Column(Integer, default=0)     # Total elapsed time from creation to resolution
    
    # Live Session Status
    is_timer_running = Column(Boolean, default=False)
    active_employee_name = Column(String(100), nullable=True)
    active_session_started_at = Column(String(50), nullable=True)
    work_started_at = Column(String(50), nullable=True)
    
    # Metadata & Source Tracking
    created_by = Column(String(100), default="IT Staff")
    source = Column(String(50), default="IT Staff")  # "Department Reporter" or "IT Staff" or "Excel Import"
    location = Column(String(100), nullable=True)
    contact_info = Column(String(100), nullable=True)
    attachment_filename = Column(String(255), nullable=True)
    attachment_path = Column(String(255), nullable=True)
    idempotency_key = Column(String(64), nullable=True, unique=True, index=True)
    version = Column(Integer, default=1)
    
    # Archiving & Safe Historical Preservation (Ordinary staff cannot delete; archiving preferred)
    is_archived = Column(Boolean, default=False, nullable=False, index=True)
    archived_at = Column(String(50), nullable=True)
    archived_by = Column(String(100), nullable=True)
    archive_reason = Column(Text, nullable=True)

    # Relationships
    department_rel = relationship("Department", back_populates="tasks")
    reporter_staff_rel = relationship("DepartmentStaff", back_populates="reported_tasks", foreign_keys=[reporter_staff_id])
    device_asset_rel = relationship("DeviceAsset", back_populates="tasks")
    assigned_tech_rel = relationship("Employee", back_populates="handled_tasks", foreign_keys=[assigned_tech_id])
    resolving_tech_rel = relationship("Employee", back_populates="resolved_tasks", foreign_keys=[resolving_tech_id])
    work_sessions = relationship("WorkSession", back_populates="task", cascade="all, delete-orphan", order_by="WorkSession.created_at.desc()")
    activity_logs = relationship("ActivityLog", back_populates="task", cascade="all, delete-orphan", order_by="ActivityLog.timestamp.desc()")
    notifications = relationship("NotificationEvent", back_populates="task", cascade="all, delete-orphan")
    messages = relationship("TicketMessage", back_populates="task", cascade="all, delete-orphan", order_by="TicketMessage.created_at.asc()")


class WorkSession(Base):
    """
    Granular IT technician work session for precise duration tracking.
    Records every start, pause, resume, and stop with server-controlled timestamps.
    """
    __tablename__ = "work_sessions"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    task_id = Column(String(36), ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    technician_name = Column(String(100), nullable=False, index=True)
    technician_id = Column(String(36), ForeignKey("employees.id", ondelete="RESTRICT"), nullable=True)
    workstation = Column(String(100), nullable=True)
    
    started_at = Column(String(50), nullable=False)
    paused_at = Column(String(50), nullable=True)
    resumed_at = Column(String(50), nullable=True)
    ended_at = Column(String(50), nullable=True)
    
    duration_seconds = Column(Integer, default=0)
    is_active = Column(Boolean, default=True)
    created_at = Column(String(50), default=get_current_timestamp_str)

    # Relationships
    task = relationship("Task", back_populates="work_sessions")
    technician_rel = relationship("Employee", back_populates="work_sessions")


class ActivityLog(Base):
    """
    Immutable audit trail recording every important action on tickets and security events.
    """
    __tablename__ = "activity_logs"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    task_id = Column(String(36), ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    task_number = Column(Integer, nullable=True)
    employee_name = Column(String(100), nullable=False)
    workstation = Column(String(100), nullable=True)
    action = Column(String(100), nullable=False)  # Task Created, Assigned, Status Changed, Work Started, etc.
    previous_value = Column(Text, nullable=True)
    new_value = Column(Text, nullable=True)
    description = Column(Text, nullable=False)
    notes = Column(Text, nullable=True)
    timestamp = Column(String(50), default=get_current_timestamp_str, index=True)

    # Relationships
    task = relationship("Task", back_populates="activity_logs")


class NotificationEvent(Base):
    """
    Persistent server-side notification events.
    Ensures that when an IT computer is turned off, disconnected, or the backend restarts,
    missed notifications are never lost (Durable Transactional Outbox).
    """
    __tablename__ = "notification_events"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    task_id = Column(String(36), ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    task_number = Column(Integer, nullable=False, index=True)
    ticket_code = Column(String(50), nullable=True, index=True)
    asset_id = Column(String(50), nullable=True)
    event_type = Column(String(50), default="task.created")
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=True)
    emp_name = Column(String(100), nullable=False)
    department = Column(String(100), nullable=False)
    device_type = Column(String(50), nullable=False)
    device_name = Column(String(100), nullable=True)
    priority = Column(String(20), default="Medium")
    source = Column(String(50), default="Department Reporter")
    created_at = Column(String(50), default=get_current_timestamp_str, index=True)
    is_dispatched = Column(Boolean, default=True)

    # Relationships
    task = relationship("Task", back_populates="notifications")
    acknowledgments = relationship("WorkstationAcknowledgment", back_populates="notification", cascade="all, delete-orphan")


class WorkstationAcknowledgment(Base):
    """
    Per-workstation acknowledgment tracking.
    Acknowledging a notification on one IT PC marks it acknowledged ONLY on that PC.
    The other IT PCs keep their alerts unacknowledged until dismissed locally.
    """
    __tablename__ = "workstation_acknowledgments"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    workstation_id = Column(String(100), nullable=False, index=True)
    notification_id = Column(String(36), ForeignKey("notification_events.id", ondelete="CASCADE"), nullable=False, index=True)
    task_id = Column(String(36), nullable=False)
    task_number = Column(Integer, nullable=False)
    is_acknowledged = Column(Boolean, default=False)
    acknowledged_at = Column(String(50), nullable=True)
    acknowledged_by = Column(String(100), nullable=True)

    # Relationships
    notification = relationship("NotificationEvent", back_populates="acknowledgments")


class WorkstationRegistry(Base):
    """
    Keeps track of registered IT department computers (IT PC 1 to 4).
    """
    __tablename__ = "workstations"

    workstation_id = Column(String(100), primary_key=True)
    hostname = Column(String(100), nullable=False)
    ip_address = Column(String(50), nullable=True)
    mac_address = Column(String(50), nullable=True)
    assigned_tech = Column(String(100), nullable=True)
    last_seen_at = Column(String(50), nullable=True)


class AuthorizedDevice(Base):
    """
    Authorized IT Department Workstations.
    Access to the IT Desk application is strictly restricted to computers registered here
    by Device Name (Hostname) or MAC Address.
    """
    __tablename__ = "authorized_devices"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    device_name = Column(String(100), nullable=True, index=True)
    mac_address = Column(String(50), nullable=True, index=True)
    assigned_technician = Column(String(100), nullable=True)
    notes = Column(String(255), nullable=True)
    is_authorized = Column(Boolean, default=True)
    created_at = Column(String(50), default=get_current_timestamp_str)
    last_seen_at = Column(String(50), nullable=True)


class UserAccount(Base):
    """
    Corporate user accounts for authentication across Department Reporter and IT Desk.
    Managed exclusively by IT Administrators.
    """
    __tablename__ = "user_accounts"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    username = Column(String(50), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    full_name = Column(String(100), nullable=False)
    department = Column(String(100), nullable=False, index=True)
    department_id = Column(String(36), ForeignKey("departments.id", ondelete="RESTRICT"), nullable=True)
    role = Column(String(100), default="Staff Member")
    email = Column(String(100), nullable=True)
    ip_address = Column(String(50), nullable=True)
    anydesk_id = Column(String(50), nullable=True, index=True)
    device_name = Column(String(100), nullable=True)
    is_admin = Column(Boolean, default=False)
    is_active = Column(Boolean, default=True)
    created_at = Column(String(50), default=get_current_timestamp_str)
    last_login_at = Column(String(50), nullable=True)
    failed_login_attempts = Column(Integer, default=0, nullable=False)
    locked_until = Column(String(50), nullable=True)
    password_changed_at = Column(String(50), nullable=True)
    last_failed_login_at = Column(String(50), nullable=True)


class UserSessionRecord(Base):
    """
    Persistent token-based authenticated sessions for IT Desk and department staff.
    """
    __tablename__ = "user_sessions"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    token = Column(String(128), unique=True, nullable=False, index=True)
    refresh_token = Column(String(128), unique=True, nullable=False, index=True)
    employee_name = Column(String(100), nullable=False, index=True)
    department = Column(String(100), nullable=False, index=True)
    role = Column(String(100), default="IT Support Specialist")
    is_admin = Column(Boolean, default=False)
    created_at = Column(String(50), default=get_current_timestamp_str)
    expires_at = Column(String(50), nullable=False)
    is_revoked = Column(Boolean, default=False)
    last_activity_at = Column(String(50), nullable=True)


class SecurityAuditLog(Base):
    """
    Immutable protected security audit log for logins, account changes, password resets,
    privilege checks, admin actions, ticket lifecycle, and security violations.
    Normal IT staff and department users cannot modify or delete these logs.
    """
    __tablename__ = "security_audit_logs"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    timestamp = Column(String(50), default=get_current_timestamp_str, index=True)
    event_type = Column(String(50), nullable=False, index=True)
    user_id = Column(String(36), nullable=True, index=True)
    username = Column(String(100), nullable=True, index=True)
    role = Column(String(100), nullable=True)
    ip_address = Column(String(50), nullable=True)
    workstation = Column(String(100), nullable=True)
    resource_type = Column(String(50), nullable=True)
    resource_id = Column(String(100), nullable=True)
    action = Column(String(100), nullable=False)
    status = Column(String(20), nullable=False, default="SUCCESS")  # SUCCESS, FAILED, BLOCKED
    details = Column(Text, nullable=True)
    previous_value = Column(Text, nullable=True)
    new_value = Column(Text, nullable=True)


class TicketMessage(Base):
    """
    Permanent conversation messages between Department Reporter and IT Desk attached to individual tickets.
    """
    __tablename__ = "ticket_messages"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    ticket_id = Column(String(36), ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    sender_user_id = Column(String(100), nullable=False, index=True)
    sender_name = Column(String(100), nullable=False)
    sender_type = Column(String(20), nullable=False)  # 'employee' or 'it_staff'
    sender_department = Column(String(100), nullable=True)
    message_content = Column(Text, nullable=False)
    client_message_id = Column(String(64), nullable=True, unique=True, index=True)
    created_at = Column(String(50), default=get_current_timestamp_str, index=True)
    edited_at = Column(String(50), nullable=True)

    # Relationships
    task = relationship("Task", back_populates="messages")
    attachments = relationship("TicketMessageAttachment", back_populates="message", cascade="all, delete-orphan")


class TicketMessageAttachment(Base):
    """
    Files, documents, and screenshots attached to ticket chat messages.
    """
    __tablename__ = "ticket_message_attachments"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    message_id = Column(String(36), ForeignKey("ticket_messages.id", ondelete="CASCADE"), nullable=False, index=True)
    ticket_id = Column(String(36), ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    original_filename = Column(String(255), nullable=False)
    stored_filename = Column(String(255), nullable=False)
    mime_type = Column(String(100), nullable=False)
    file_size = Column(Integer, nullable=False)
    uploaded_at = Column(String(50), default=get_current_timestamp_str)

    # Relationships
    message = relationship("TicketMessage", back_populates="attachments")


class TicketMessageReadReceipt(Base):
    """
    Tracks read status per individual user for each ticket conversation.
    """
    __tablename__ = "ticket_message_read_receipts"
    __table_args__ = (
        UniqueConstraint("ticket_id", "user_id", name="uq_ticket_user_read"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    ticket_id = Column(String(36), ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String(100), nullable=False, index=True)
    user_name = Column(String(100), nullable=False)
    user_type = Column(String(20), nullable=False)  # 'employee' or 'it_staff'
    last_read_message_id = Column(String(36), nullable=True)
    last_read_at = Column(String(50), default=get_current_timestamp_str)


class EmailConfiguration(Base):
    """
    Administrator-configured email delivery settings for management resolution notices.
    """
    __tablename__ = "email_configurations"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    smtp_host = Column(String(255), nullable=False, default="smtp.office365.com")
    smtp_port = Column(Integer, nullable=False, default=587)
    smtp_security = Column(String(20), nullable=False, default="STARTTLS")  # STARTTLS, SSL, None
    smtp_username = Column(String(255), nullable=True)
    smtp_password = Column(String(255), nullable=True)
    from_name = Column(String(100), nullable=False, default="Enterprise IT IT Support")
    from_email = Column(String(255), nullable=False, default="it.support@example.com")
    management_recipient_email = Column(String(255), nullable=True)  # Exactly ONE recipient address!
    is_enabled = Column(Boolean, default=False)
    last_tested_at = Column(String(50), nullable=True)
    last_test_status = Column(String(255), nullable=True)
    updated_at = Column(String(50), default=get_current_timestamp_str)
    updated_by = Column(String(100), nullable=True)


class EmailNotification(Base):
    """
    Transactional outbox for automated management resolution emails.
    Guarantees emails are never lost, retryable upon outage, and completely deduplicated.
    """
    __tablename__ = "email_notifications"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    ticket_id = Column(String(36), ForeignKey("tasks.id", ondelete="CASCADE"), nullable=False, index=True)
    resolution_event_id = Column(String(100), unique=True, nullable=False, index=True)  # Deduplication key per resolution cycle
    recipient_email = Column(String(255), nullable=False)
    event_type = Column(String(50), default="ticket.resolved")
    subject = Column(String(255), nullable=False)
    body_html = Column(Text, nullable=False)
    body_text = Column(Text, nullable=False)
    status = Column(String(20), default="pending", index=True)  # pending, sent, failed
    created_at = Column(String(50), default=get_current_timestamp_str, index=True)
    sent_at = Column(String(50), nullable=True)
    retry_count = Column(Integer, default=0)
    max_retries = Column(Integer, default=10)
    last_error = Column(Text, nullable=True)
    next_retry_at = Column(String(50), nullable=True, index=True)

    # Relationships
    task = relationship("Task")
