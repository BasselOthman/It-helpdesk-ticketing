from typing import Optional, List
from pydantic import BaseModel, ConfigDict

class TaskBase(BaseModel):
    emp_name: str
    affected_emp_name: Optional[str] = None
    department: str
    device_type: str
    issue: str
    category: Optional[str] = None
    priority: Optional[str] = "Medium"
    handled_by: Optional[str] = None
    created_by: Optional[str] = "IT Staff"
    source: Optional[str] = "IT Staff"
    device_name: Optional[str] = None
    asset_id: Optional[str] = None
    ticket_code: Optional[str] = None
    problem_title: Optional[str] = None
    location: Optional[str] = None
    contact_info: Optional[str] = None
    attachment_filename: Optional[str] = None
    attachment_path: Optional[str] = None
    idempotency_key: Optional[str] = None
    ip_address: Optional[str] = None
    anydesk_id: Optional[str] = None
    remote_provider: Optional[str] = "anydesk"

class TaskCreate(TaskBase):
    pass

class TaskUpdate(BaseModel):
    emp_name: Optional[str] = None
    affected_emp_name: Optional[str] = None
    department: Optional[str] = None
    device_type: Optional[str] = None
    device_name: Optional[str] = None
    asset_id: Optional[str] = None
    ticket_code: Optional[str] = None
    problem_title: Optional[str] = None
    issue: Optional[str] = None
    category: Optional[str] = None
    location: Optional[str] = None
    contact_info: Optional[str] = None
    priority: Optional[str] = None
    handled_by: Optional[str] = None
    status: Optional[str] = None
    how_it_was_resolved: Optional[str] = None
    attachment_filename: Optional[str] = None
    attachment_path: Optional[str] = None
    resolution_attachment_filename: Optional[str] = None
    resolution_attachment_path: Optional[str] = None
    ip_address: Optional[str] = None
    anydesk_id: Optional[str] = None
    remote_provider: Optional[str] = "anydesk"

class TaskStart(BaseModel):
    employee_name: str
    workstation: Optional[str] = None
    force_takeover: Optional[bool] = False

class TaskPause(BaseModel):
    workstation: Optional[str] = None

class TaskComplete(BaseModel):
    handled_by: str
    how_it_was_resolved: str
    workstation: Optional[str] = None
    confirmed: Optional[bool] = True
    resolution_attachment_filename: Optional[str] = None
    resolution_attachment_path: Optional[str] = None

class TaskReopen(BaseModel):
    reopened_by: str
    reason: Optional[str] = None
    workstation: Optional[str] = None

class WorkSessionOut(BaseModel):
    id: str
    task_id: str
    technician_name: str
    workstation: Optional[str] = None
    started_at: str
    paused_at: Optional[str] = None
    resumed_at: Optional[str] = None
    ended_at: Optional[str] = None
    duration_seconds: int
    is_active: bool
    created_at: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class TaskOut(BaseModel):
    id: str
    task_number: int
    ticket_code: Optional[str] = None
    date: str
    created_at: Optional[str] = None
    emp_name: str
    affected_emp_name: Optional[str] = None
    department: str
    device_type: str
    issue: str
    category: Optional[str] = None
    how_it_was_resolved: Optional[str] = ""
    resolved_at: Optional[str] = None
    resolved_by: Optional[str] = None
    status: str
    handled_by: Optional[str] = None
    duration_mins: int
    total_duration_seconds: int
    actual_working_seconds: Optional[int] = 0
    total_elapsed_seconds: Optional[int] = 0
    is_timer_running: bool
    active_employee_name: Optional[str] = None
    active_session_started_at: Optional[str] = None
    work_started_at: Optional[str] = None
    priority: str
    created_by: str
    version: int
    source: Optional[str] = "IT Staff"
    device_name: Optional[str] = None
    asset_id: Optional[str] = None
    problem_title: Optional[str] = None
    location: Optional[str] = None
    contact_info: Optional[str] = None
    attachment_filename: Optional[str] = None
    attachment_path: Optional[str] = None
    resolution_attachment_filename: Optional[str] = None
    resolution_attachment_path: Optional[str] = None
    idempotency_key: Optional[str] = None
    is_archived: Optional[bool] = False
    archived_at: Optional[str] = None
    archived_by: Optional[str] = None
    archive_reason: Optional[str] = None
    ip_address: Optional[str] = None
    anydesk_id: Optional[str] = None
    remote_provider: Optional[str] = "anydesk"

    model_config = ConfigDict(from_attributes=True)

class TaskArchiveRequest(BaseModel):
    reason: Optional[str] = "Archived by IT staff"


class DepartmentReportCreate(BaseModel):
    emp_name: str
    affected_emp_name: Optional[str] = None
    department: str
    device_type: str
    device_name: Optional[str] = None
    asset_id: Optional[str] = None
    problem_title: str
    problem_description: Optional[str] = None
    category: Optional[str] = None
    location: Optional[str] = None
    contact_info: Optional[str] = None
    priority: Optional[str] = "Medium"
    attachment_filename: Optional[str] = None
    attachment_path: Optional[str] = None
    idempotency_key: Optional[str] = None
    ip_address: Optional[str] = None

class DepartmentReportOut(BaseModel):
    success: bool
    message: str
    task_number: int
    ticket_code: Optional[str] = None
    task_id: str
    date: str
    emp_name: str
    department: str
    device_type: str
    device_name: Optional[str] = None
    asset_id: Optional[str] = None
    problem_title: Optional[str] = None
    priority: str
    notification_id: str
    ip_address: Optional[str] = None

class NotificationOut(BaseModel):
    id: str
    task_id: str
    task_number: int
    ticket_code: Optional[str] = None
    asset_id: Optional[str] = None
    event_type: str
    title: str
    description: Optional[str] = None
    emp_name: str
    department: str
    device_type: str
    device_name: Optional[str] = None
    priority: str
    source: str
    created_at: str
    is_acknowledged: Optional[bool] = False
    acknowledged_at: Optional[str] = None
    acknowledged_by: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class NotificationAcknowledgeRequest(BaseModel):
    workstation_id: str
    acknowledged_by: Optional[str] = None

class WorkstationRegisterRequest(BaseModel):
    workstation_id: str
    hostname: str
    ip_address: Optional[str] = None
    mac_address: Optional[str] = None
    assigned_tech: Optional[str] = None

class DepartmentConfigOut(BaseModel):
    departments: List[str]
    device_types: List[str]
    priorities: List[str]
    common_problems: Optional[List[str]] = []

class ActivityLogOut(BaseModel):
    id: str
    task_id: str
    task_number: Optional[int]
    employee_name: str
    workstation: Optional[str]
    action: str
    previous_value: Optional[str] = None
    new_value: Optional[str] = None
    description: str
    notes: Optional[str] = None
    timestamp: str

    model_config = ConfigDict(from_attributes=True)


class EmployeeOut(BaseModel):
    id: str
    name: str
    role: str
    department: str
    avatar_initials: str
    mac_address: Optional[str] = None
    is_active: bool

    model_config = ConfigDict(from_attributes=True)


class MacMappingRequest(BaseModel):
    mac_address: str
    employee_name: str

class BackupOut(BaseModel):
    id: str
    timestamp: str
    date: str
    db_file: str
    xlsx_file: Optional[str] = ""
    size_kb: float
    task_count: int
    is_auto_5pm: bool
    is_encrypted: Optional[bool] = True
    sha256: Optional[str] = None
    note: str

class RestoreRequest(BaseModel):
    filename: str

class AuthorizedDeviceCreate(BaseModel):
    device_name: Optional[str] = None
    mac_address: Optional[str] = None
    assigned_technician: Optional[str] = None
    notes: Optional[str] = None

class AuthorizedDeviceOut(BaseModel):
    id: str
    device_name: Optional[str] = None
    mac_address: Optional[str] = None
    assigned_technician: Optional[str] = None
    notes: Optional[str] = None
    is_authorized: bool
    created_at: str
    last_seen_at: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class DeviceVerifyRequest(BaseModel):
    hostname: Optional[str] = None
    mac_address: Optional[str] = None

class DeviceVerifyResponse(BaseModel):
    is_authorized: bool
    status: str
    matched_by: Optional[str] = None
    message: str
    device: Optional[AuthorizedDeviceOut] = None

class DepartmentItem(BaseModel):
    id: str
    name: str
    code: str
    description: Optional[str] = None
    is_active: bool = True
    created_at: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class DepartmentStaffOut(BaseModel):
    id: str
    name: str
    department: str
    title: Optional[str] = None
    email: Optional[str] = None
    anydesk_id: Optional[str] = None
    is_active: bool = True

    model_config = ConfigDict(from_attributes=True)


class DepartmentStaffCreate(BaseModel):
    name: str
    department: str
    title: Optional[str] = None
    email: Optional[str] = None
    anydesk_id: Optional[str] = None

class DeviceAssetOut(BaseModel):
    id: str
    asset_id: str
    device_type: str
    brand_model: Optional[str] = None
    serial_number: Optional[str] = None
    assigned_employee: Optional[str] = None
    department: Optional[str] = None
    device_name: Optional[str] = None
    ip_address: Optional[str] = None
    anydesk_id: Optional[str] = None
    remote_provider: Optional[str] = "anydesk"
    location: Optional[str] = None
    status: str = "Active"
    created_at: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class DeviceAssetCreate(BaseModel):
    asset_id: str
    device_type: str
    brand_model: Optional[str] = None
    serial_number: Optional[str] = None
    assigned_employee: Optional[str] = None
    department: Optional[str] = None
    device_name: Optional[str] = None
    ip_address: Optional[str] = None
    anydesk_id: Optional[str] = None
    remote_provider: Optional[str] = "anydesk"
    location: Optional[str] = None
    status: Optional[str] = "Active"


class RemoteAccessInfo(BaseModel):
    task_id: str
    task_number: int
    ticket_code: Optional[str] = None
    employee_name: str
    department: str
    device_name: Optional[str] = None
    asset_id: Optional[str] = None
    device_type: Optional[str] = None
    ip_address: Optional[str] = None
    anydesk_id: Optional[str] = None
    provider: str = "anydesk"
    device_asset_id: Optional[str] = None
    has_registered_id: bool
    can_connect: bool = True

    model_config = ConfigDict(from_attributes=True)


class RemoteAccessUpdateRequest(BaseModel):
    anydesk_id: Optional[str] = None
    ip_address: Optional[str] = None
    device_name: Optional[str] = None
    provider: Optional[str] = "anydesk"

class LoginRequest(BaseModel):
    username: Optional[str] = None
    password: Optional[str] = None
    department: Optional[str] = None
    employee_name: Optional[str] = None
    workstation_id: Optional[str] = None

class UserProfileOut(BaseModel):
    username: Optional[str] = None
    name: str
    department: str
    role: str
    is_admin: bool

class AuthSessionOut(BaseModel):
    access_token: str
    refresh_token: str
    expires_at: str
    user: UserProfileOut

class VerifySessionRequest(BaseModel):
    token: Optional[str] = None

class RefreshSessionRequest(BaseModel):
    refresh_token: str

class UserAccountCreate(BaseModel):
    username: str
    password: Optional[str] = None
    full_name: str
    department: str
    role: Optional[str] = "Staff Member"
    email: Optional[str] = None
    ip_address: Optional[str] = None
    anydesk_id: Optional[str] = None
    device_name: Optional[str] = None
    is_admin: Optional[bool] = False

class UserAccountUpdateRequest(BaseModel):
    username: Optional[str] = None
    password: Optional[str] = None
    email: Optional[str] = None
    full_name: Optional[str] = None
    department: Optional[str] = None
    role: Optional[str] = None
    anydesk_id: Optional[str] = None
    device_name: Optional[str] = None

class UserAccountOut(BaseModel):
    id: str
    username: str
    full_name: str
    department: str
    role: str
    email: Optional[str] = None
    ip_address: Optional[str] = None
    anydesk_id: Optional[str] = None
    device_name: Optional[str] = None
    is_admin: bool
    is_active: bool
    created_at: str
    last_login_at: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class PasswordResetRequest(BaseModel):
    new_password: str

class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str

class UserStatusUpdateRequest(BaseModel):
    is_active: bool

class UserAdminRoleUpdateRequest(BaseModel):
    is_admin: bool

# ----------------- TICKET CHAT & ATTACHMENTS -----------------

class MessageAttachmentOut(BaseModel):
    id: str
    message_id: str
    ticket_id: str
    original_filename: str
    stored_filename: str
    mime_type: str
    file_size: int
    uploaded_at: Optional[str] = None
    url: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class TicketMessageCreate(BaseModel):
    message_content: str
    client_message_id: Optional[str] = None
    attachment_ids: Optional[List[str]] = None

class TicketMessageOut(BaseModel):
    id: str
    ticket_id: str
    sender_user_id: str
    sender_name: str
    sender_type: str  # 'employee' | 'it_staff'
    sender_department: Optional[str] = None
    message_content: str
    client_message_id: Optional[str] = None
    created_at: str
    edited_at: Optional[str] = None
    attachments: List[MessageAttachmentOut] = []

    model_config = ConfigDict(from_attributes=True)


class ReadReceiptOut(BaseModel):
    ticket_id: str
    user_id: str
    user_name: str
    user_type: str
    last_read_message_id: Optional[str] = None
    last_read_at: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class ReadReceiptUpdate(BaseModel):
    last_read_message_id: Optional[str] = None

class UnreadChatCountOut(BaseModel):
    ticket_id: str
    unread_count: int

# ----------------- MY TICKETS (DEPARTMENT REPORTER) -----------------

class MyTicketSummaryOut(BaseModel):
    id: str
    task_number: int
    ticket_code: Optional[str] = None
    date: str
    created_at: Optional[str] = None
    emp_name: str
    department: str
    device_type: str
    device_name: Optional[str] = None
    asset_id: Optional[str] = None
    problem_title: Optional[str] = None
    issue: str
    priority: str
    status: str
    handled_by: Optional[str] = None
    how_it_was_resolved: Optional[str] = None
    attachment_filename: Optional[str] = None
    attachment_path: Optional[str] = None
    resolution_attachment_filename: Optional[str] = None
    resolution_attachment_path: Optional[str] = None
    unread_messages: int = 0
    last_message: Optional[TicketMessageOut] = None

    model_config = ConfigDict(from_attributes=True)


class ITDeskConversationOut(BaseModel):
    ticket_id: str
    task_number: int
    ticket_code: Optional[str] = None
    problem_title: str
    department: str
    reporter_name: str
    device_type: Optional[str] = None
    status: str
    priority: str
    handled_by: Optional[str] = None
    assigned_to: Optional[str] = None
    created_at: Optional[str] = None
    total_messages: int = 0
    unread_messages: int = 0
    last_message_content: Optional[str] = None
    last_message_time: Optional[str] = None
    last_message_sender_name: Optional[str] = None
    last_message_sender_type: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)



# ----------------- AUTOMATED RESOLUTION EMAIL CONFIG & QUEUE -----------------

class EmailConfigUpdate(BaseModel):
    smtp_host: Optional[str] = None
    smtp_port: Optional[int] = None
    smtp_security: Optional[str] = None
    smtp_username: Optional[str] = None
    smtp_password: Optional[str] = None
    from_name: Optional[str] = None
    from_email: Optional[str] = None
    management_recipient_email: Optional[str] = None
    is_enabled: Optional[bool] = None

class EmailConfigOut(BaseModel):
    id: str
    smtp_host: str
    smtp_port: int
    smtp_security: str
    smtp_username: Optional[str] = None
    has_password: bool = False
    from_name: str
    from_email: str
    management_recipient_email: Optional[str] = None
    is_enabled: bool
    last_tested_at: Optional[str] = None
    last_test_status: Optional[str] = None
    updated_at: Optional[str] = None
    updated_by: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class EmailTestConnectionRequest(BaseModel):
    smtp_host: Optional[str] = None
    smtp_port: Optional[int] = None
    smtp_security: Optional[str] = None
    smtp_username: Optional[str] = None
    smtp_password: Optional[str] = None
    from_email: Optional[str] = None
    test_recipient_email: Optional[str] = None

class EmailTestConnectionResponse(BaseModel):
    success: bool
    message: str
    details: Optional[dict] = None

class EmailNotificationOut(BaseModel):
    id: str
    ticket_id: str
    resolution_event_id: str
    recipient_email: str
    event_type: Optional[str] = "ticket.resolved"
    subject: str
    status: str
    created_at: str
    sent_at: Optional[str] = None
    retry_count: int
    max_retries: int
    last_error: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)
# ----------------- SECURITY AUDIT LOGS -----------------

class SecurityAuditLogOut(BaseModel):
    id: str
    timestamp: str
    event_type: str
    user_id: Optional[str] = None
    username: Optional[str] = None
    role: Optional[str] = None
    ip_address: Optional[str] = None
    workstation: Optional[str] = None
    resource_type: Optional[str] = None
    resource_id: Optional[str] = None
    action: str
    status: str
    details: Optional[str] = None
    previous_value: Optional[str] = None
    new_value: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)
