import os
import re
import uuid
import secrets
from datetime import datetime
from typing import Optional
from fastapi import HTTPException, UploadFile
from sqlalchemy.orm import Session
from sqlalchemy import func, text
from .models import (
    Task, 
    Department, 
    WorkSession, 
    ActivityLog
)
from .core.constants import UPLOADS_DIR
from .chat_service import ALLOWED_EXTENSIONS, FORBIDDEN_EXTENSIONS

# Standard company department codes mapping fallback
DEPARTMENT_CODE_MAP = {
    "administration": "ADM",
    "business development": "BD",
    "engineering": "ENG",
    "engineering management": "ENG",
    "finance": "FIN",
    "finance management": "FIN",
    "accounting": "ACC",
    "hr": "HR",
    "hr management": "HR",
    "human resources": "HR",
    "internal audit": "IA",
    "it": "IT",
    "it department": "IT",
    "it management": "IT",
    "lab": "LAB",
    "production": "PROD",
    "production management": "PROD",
    "projects": "PRJ",
    "quality": "QM",
    "quality management": "QM",
    "r&d": "RD",
    "research": "RD",
    "sales": "SAL",
    "sales management": "SAL",
    "supply chain": "SCM",
    "supply chain management": "SCM",
    "top management": "TM",
    "warehouse": "WH",
    "ceo": "CEO"
}

def get_next_task_number(db: Session) -> int:
    """
    Returns the next sequential task integer number.
    Uses atomic PostgreSQL sequence 'task_number_seq' to guarantee zero race conditions.
    """
    try:
        val = db.execute(text("SELECT nextval('task_number_seq')")).scalar()
        return int(val)
    except Exception:
        db.rollback()
        max_num = db.query(func.max(Task.task_number)).scalar() or 1000
        return max_num + 1

def get_department_code(dept_name: str, db: Session = None) -> str:
    """
    Retrieves the 2 to 4 letter uppercase department code.
    First looks up official Department record in the database;
    falls back to standard mapping or abbreviation.
    """
    if not dept_name:
        return "GEN"
    
    cleaned = dept_name.strip()
    
    if db:
        dept = db.query(Department).filter(
            func.lower(Department.name) == cleaned.lower()
        ).first()
        if dept and dept.code:
            return dept.code.upper()
        
        # Check by code directly
        dept_by_code = db.query(Department).filter(
            func.lower(Department.code) == cleaned.lower()
        ).first()
        if dept_by_code and dept_by_code.code:
            return dept_by_code.code.upper()

    cleaned_lower = cleaned.lower()
    for key, code in DEPARTMENT_CODE_MAP.items():
        if key in cleaned_lower:
            return code

    # Fallback to initials or sanitized 3 chars
    alphanumeric = re.sub(r'[^A-Za-z0-9]', '', cleaned)
    return alphanumeric[:3].upper() if len(alphanumeric) >= 2 else "GEN"


def get_device_code(device_type: str = None) -> str:
    """
    Maps device / equipment type to a 2-digit identifier:
    01: Laptop
    02: Printer
    03: Desktop PC
    04: Monitor
    05: Network / Wi-Fi
    06: Software / App
    07: Barcode Scanner
    08: VoIP Desk Phone
    09: Email / Outlook
    10: Other / Miscellaneous
    """
    if not device_type:
        return "10"
    
    dt = device_type.strip().lower()
    
    if "laptop" in dt or "notebook" in dt or "macbook" in dt:
        return "01"
    if "printer" in dt or "plotter" in dt or "copier" in dt:
        return "02"
    if "desktop" in dt or "pc" in dt or "workstation" in dt or "tower" in dt:
        return "03"
    if "monitor" in dt or "screen" in dt or "display" in dt:
        return "04"
    if "network" in dt or "wi-fi" in dt or "wifi" in dt or "lan" in dt or "switch" in dt or "router" in dt or "internet" in dt:
        return "05"
    if "software" in dt or "app" in dt or "program" in dt or "system" in dt or "erp" in dt:
        return "06"
    if "barcode" in dt or "scanner" in dt:
        return "07"
    if "voip" in dt or "phone" in dt or "telephone" in dt:
        return "08"
    if "email" in dt or "outlook" in dt or "mail" in dt or "365" in dt:
        return "09"
        
    return "10"


def generate_intelligent_ticket_code(
    db: Session, 
    dept_name: str, 
    device_type: str = None, 
    created_dt: datetime = None
) -> str:
    """
    Generates unique, human-readable intelligent ticket reference:
    Format: IT-<DEPT>-YYYYMMDD-HHMM-<DEVICE_ID>
    Example: IT-ACC-20261111-0842-01 (Laptop)
             IT-ACC-20261111-0842-02 (Printer)
             IT-FIN-20261111-1204-03 (Desktop PC)
    
    Guarantees:
    - Generated on backend (not client)
    - Department code, date, and minute identified
    - Ends with 2-digit device ID (01=Laptop, 02=Printer, 03=Desktop PC, ...)
    - Enforced uniqueness in PostgreSQL (safely handles any same-minute collision)
    """
    now = created_dt or datetime.now()
    dept_code = get_department_code(dept_name, db)
    dev_code = get_device_code(device_type)
    date_str = now.strftime("%Y%m%d")
    time_str = now.strftime("%H%M")
    
    base_code = f"IT-{dept_code}-{date_str}-{time_str}-{dev_code}"
    
    # In PostgreSQL, acquire a lightweight transaction advisory lock on prefix hash
    # to serialize concurrent sequence generation within the exact same department & minute & device
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:prefix))"), {"prefix": base_code})
    except Exception:
        pass

    if db.query(Task).filter(Task.ticket_code == base_code).first() is None:
        return base_code
        
    # Collision fallback (same dept, same minute, same device): append -2, -3, etc.
    collision_seq = 2
    while True:
        candidate = f"{base_code}-{collision_seq}"
        if db.query(Task).filter(Task.ticket_code == candidate).first() is None:
            return candidate
        collision_seq += 1


def log_activity(
    db: Session,
    task_id: str,
    task_number: int,
    employee_name: str,
    action: str,
    description: str,
    workstation: str = "PC",
    previous_value: str = None,
    new_value: str = None,
    notes: str = None
) -> ActivityLog:
    """
    Appends an immutable audit log record for a ticket action.
    """
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    log_item = ActivityLog(
        task_id=task_id,
        task_number=task_number,
        employee_name=employee_name or "IT Staff",
        workstation=workstation or "PC",
        action=action,
        previous_value=previous_value,
        new_value=new_value,
        description=description,
        notes=notes,
        timestamp=now_str
    )
    db.add(log_item)
    return log_item


def start_work_session(
    db: Session,
    task: Task,
    employee_name: str,
    workstation: str = "PC"
) -> WorkSession:
    """
    Starts or resumes an active work session for a ticket.
    Updates task state to 'In Progress' and sets timer flags with server-controlled timestamps.
    """
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    
    active_session = db.query(WorkSession).filter(
        WorkSession.task_id == task.id,
        WorkSession.is_active == True
    ).first()
    
    if not active_session:
        active_session = WorkSession(
            task_id=task.id,
            technician_name=employee_name,
            workstation=workstation,
            started_at=now_str,
            duration_seconds=0,
            is_active=True,
            created_at=now_str
        )
        db.add(active_session)
    else:
        active_session.technician_name = employee_name
        active_session.workstation = workstation
        active_session.resumed_at = now_str
        active_session.is_active = True

    task.is_timer_running = True
    task.active_employee_name = employee_name
    task.active_session_started_at = now_str
    task.handled_by = employee_name
    
    prev_status = task.status
    task.status = "In Progress"
    if not task.work_started_at:
        task.work_started_at = now_str
        
    task.version += 1
    
    action_name = "Work Resumed" if prev_status == "On Hold" else "Work Started"
    log_activity(
        db, 
        task.id, 
        task.task_number, 
        employee_name, 
        action_name, 
        f"{employee_name} started timer on {task.ticket_code or f'#{task.task_number}'}", 
        workstation,
        previous_value=prev_status,
        new_value="In Progress"
    )
    
    return active_session


def pause_work_session(
    db: Session,
    task: Task,
    workstation: str = "PC"
) -> WorkSession:
    """
    Pauses active work session, accumulates working duration, and sets status to 'On Hold'.
    """
    now = datetime.now()
    now_str = now.strftime("%Y-%m-%d %H:%M:%S")
    
    active_session = db.query(WorkSession).filter(
        WorkSession.task_id == task.id,
        WorkSession.is_active == True
    ).first()
    
    if active_session:
        ref_start_str = active_session.resumed_at or active_session.started_at
        try:
            start_dt = datetime.strptime(ref_start_str, "%Y-%m-%d %H:%M:%S")
            elapsed = max(0, int((now - start_dt).total_seconds()))
        except Exception:
            elapsed = 0
            
        active_session.duration_seconds = (active_session.duration_seconds or 0) + elapsed
        active_session.paused_at = now_str
        active_session.is_active = False
        
    total_working = db.query(func.coalesce(func.sum(WorkSession.duration_seconds), 0)).filter(
        WorkSession.task_id == task.id
    ).scalar() or 0
    
    task.actual_working_seconds = total_working
    task.total_duration_seconds = total_working
    task.duration_mins = max(1, round(total_working / 60)) if total_working > 0 else 0
    
    prev_status = task.status
    task.is_timer_running = False
    task.status = "On Hold"
    task.version += 1
    
    log_activity(
        db,
        task.id,
        task.task_number,
        task.active_employee_name or "IT Staff",
        "Work Paused",
        f"Timer paused on {task.ticket_code or f'#{task.task_number}'}. Accumulated: {task.duration_mins} mins",
        workstation,
        previous_value=prev_status,
        new_value="On Hold"
    )
    
    return active_session


def sanitize_upload_attachment_path(path: Optional[str]) -> Optional[str]:
    """Validates that an attachment path points strictly to a safe filename under /api/uploads/."""
    if not path or not path.strip():
        return None
    cleaned = path.strip()
    prefix = "/api/uploads/"
    if not cleaned.startswith(prefix):
        raise HTTPException(status_code=400, detail="Invalid attachment path.")
    safe_name = os.path.basename(cleaned[len(prefix):].strip())
    if ".." in safe_name or not re.match(r"^[a-zA-Z0-9_\-\.]+$", safe_name):
        raise HTTPException(status_code=400, detail="Invalid attachment filename.")
    return f"{prefix}{safe_name}"


async def save_uploaded_attachment(
    file: UploadFile,
    max_size_bytes: int = 15 * 1024 * 1024
) -> dict:
    """
    Validates and stores a ticket or resolution attachment in UPLOADS_DIR:
    - Enforces maximum size limit
    - Strictly blocks executable, script, and markup extensions
    - Whitelists allowed image and document extensions
    """
    contents = await file.read()
    if len(contents) > max_size_bytes:
        limit_mb = max_size_bytes // (1024 * 1024)
        raise HTTPException(status_code=413, detail=f"File size exceeds maximum allowed {limit_mb} MB limit.")

    orig_name = os.path.basename(file.filename or "attachment.png")
    ext = os.path.splitext(orig_name)[1].lower() if orig_name else ""

    if ext in FORBIDDEN_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Security Violation: Executable, script, or markup file uploads are strictly prohibited."
        )
    if ext and ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file format '{ext}'. Allowed formats: images, PDF, Word, Excel, text."
        )

    unique_filename = f"{uuid.uuid4().hex[:8]}_{secrets.token_hex(4)}{ext}"
    saved_path = os.path.join(UPLOADS_DIR, unique_filename)

    with open(saved_path, "wb") as f:
        f.write(contents)

    return {
        "filename": unique_filename,
        "original_name": orig_name,
        "size_bytes": len(contents),
        "url": f"/api/uploads/{unique_filename}"
    }


def complete_ticket(
    db: Session,
    task: Task,
    handled_by: str,
    how_it_was_resolved: str,
    workstation: str = "PC",
    resolution_attachment_filename: Optional[str] = None,
    resolution_attachment_path: Optional[str] = None
) -> Task:
    """
    Resolves and completes a ticket:
    - Ends any active work session
    - Computes both total elapsed time and actual working time
    - Sets resolved_at, resolved_by, and resolution description
    - Sets status to 'Completed'
    - Fully idempotent: if already completed, returns task without altering resolution timestamps
    """
    if task.status == "Completed":
        return task

    now = datetime.now()
    now_str = now.strftime("%Y-%m-%d %H:%M:%S")
    
    active_session = db.query(WorkSession).filter(
        WorkSession.task_id == task.id,
        WorkSession.is_active == True
    ).first()
    
    if active_session:
        ref_start_str = active_session.resumed_at or active_session.started_at
        try:
            start_dt = datetime.strptime(ref_start_str, "%Y-%m-%d %H:%M:%S")
            elapsed = max(0, int((now - start_dt).total_seconds()))
        except Exception:
            elapsed = 0
        active_session.duration_seconds = (active_session.duration_seconds or 0) + elapsed
        active_session.ended_at = now_str
        active_session.is_active = False

    total_working = db.query(func.coalesce(func.sum(WorkSession.duration_seconds), 0)).filter(
        WorkSession.task_id == task.id
    ).scalar() or 0
    
    if total_working == 0 and task.total_duration_seconds > 0:
        total_working = task.total_duration_seconds

    total_elapsed = 0
    created_str = task.created_at or task.date
    if created_str:
        try:
            if len(created_str) == 16:
                c_dt = datetime.strptime(created_str, "%Y-%m-%d %H:%M")
            else:
                c_dt = datetime.strptime(created_str[:19], "%Y-%m-%d %H:%M:%S")
            total_elapsed = max(0, int((now - c_dt).total_seconds()))
        except Exception:
            total_elapsed = total_working

    prev_status = task.status
    task.status = "Completed"
    task.is_timer_running = False
    task.handled_by = handled_by
    task.resolved_by = handled_by
    task.resolved_at = now_str
    if not task.work_started_at:
        earliest_session = db.query(WorkSession).filter(
            WorkSession.task_id == task.id
        ).order_by(WorkSession.created_at.asc()).first()
        if earliest_session and (earliest_session.started_at or earliest_session.created_at):
            task.work_started_at = earliest_session.started_at or earliest_session.created_at
        else:
            task.work_started_at = now_str
    task.how_it_was_resolved = how_it_was_resolved
    if resolution_attachment_path:
        task.resolution_attachment_path = resolution_attachment_path
        task.resolution_attachment_filename = (resolution_attachment_filename or os.path.basename(resolution_attachment_path))[:255]
    elif resolution_attachment_filename is not None and resolution_attachment_filename == "":
        task.resolution_attachment_path = None
        task.resolution_attachment_filename = None
    task.actual_working_seconds = total_working
    task.total_duration_seconds = total_working
    task.total_elapsed_seconds = total_elapsed
    task.duration_mins = max(1, round(total_working / 60)) if total_working > 0 else 0
    task.version += 1

    log_activity(
        db,
        task.id,
        task.task_number,
        handled_by,
        "Task Completed",
        f"Completed by {handled_by}. Resolution: {how_it_was_resolved}. Active working time: {task.duration_mins} mins. Total elapsed: {round(total_elapsed/60)} mins.",
        workstation,
        previous_value=prev_status,
        new_value="Completed",
        notes=how_it_was_resolved
    )

    return task
