import os
import re
import uuid
import secrets
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Header, Request, UploadFile, File
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from sqlalchemy import desc, func, or_

from ..database import get_db
from ..models import (
    Task, 
    Department, 
    DepartmentStaff, 
    DeviceAsset, 
    NotificationEvent,
    TicketMessage,
    UserAccount
)
from ..schemas import (
    DepartmentConfigOut,
    DepartmentReportCreate,
    DepartmentReportOut,
    MyTicketSummaryOut,
    TicketMessageOut
)
from ..ticket_service import (
    get_next_task_number,
    generate_intelligent_ticket_code,
    log_activity,
    save_uploaded_attachment
)
from ..chat_service import (
    get_authenticated_user_context,
    get_unread_count_for_user
)
from ..core.constants import (
    UPLOADS_DIR,
    DEFAULT_DEPARTMENTS,
    DEFAULT_DEVICE_TYPES,
    DEFAULT_PRIORITIES,
    DEFAULT_COMMON_PROBLEMS
)
from ..core.websocket_manager import manager
from ..core.security import get_client_ip

router = APIRouter(tags=["reports"])


@router.get("/api/department-reports/config", response_model=DepartmentConfigOut)
def get_department_config():
    """
    Returns configurable department choices, device types, priorities,
    and common office problems for the Department Reporter application.
    """
    return {
        "departments": DEFAULT_DEPARTMENTS,
        "device_types": DEFAULT_DEVICE_TYPES,
        "priorities": DEFAULT_PRIORITIES,
        "common_problems": DEFAULT_COMMON_PROBLEMS
    }


@router.post("/api/department-reports/upload")
async def upload_attachment(file: UploadFile = File(...)):
    """
    Handles screenshot or attachment upload for department reports:
    - Strictly whitelists allowed image/document formats
    - Strictly blocks scripts, executables, HTML, and dangerous payloads
    - Stores file with randomized GUID filename
    """
    return await save_uploaded_attachment(file)


@router.get("/api/uploads/{filename}")
def get_uploaded_file(filename: str):
    """
    Serves uploaded ticket screenshots and document attachments with path traversal protection.
    """
    safe_name = os.path.basename(filename.strip())
    if ".." in safe_name or not re.match(r"^[a-zA-Z0-9_\-\.]+$", safe_name):
        raise HTTPException(status_code=400, detail="Invalid filename format.")

    file_path = os.path.join(UPLOADS_DIR, safe_name)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Attachment file not found")
    return FileResponse(file_path)


@router.post("/api/department-reports", response_model=DepartmentReportOut)
async def submit_department_report(
    report_in: DepartmentReportCreate, 
    request: Request,
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
):
    """
    Primary endpoint for Department Reporter desktop application.
    1. Validates the report.
    2. Prevents duplicate submissions using idempotency_key.
    3. Resolves department and permanent device asset.
    4. Generates intelligent ticket reference: IT-<DEPT>-YYYYMMDD-HHMM-<SEQ3>.
    5. Saves ticket, persistent notification event, and activity log within an atomic PostgreSQL transaction.
    6. Broadcasts event via WebSockets to all IT notification agents and IT Desk instances.
    """
    # 1. Idempotency check
    if report_in.idempotency_key:
        existing_task = db.query(Task).filter(Task.idempotency_key == report_in.idempotency_key).first()
        if existing_task:
            existing_notif = db.query(NotificationEvent).filter(NotificationEvent.task_id == existing_task.id).first()
            notif_id = existing_notif.id if existing_notif else ""
            return DepartmentReportOut(
                success=True,
                message="Report previously received (idempotent submission)",
                task_number=existing_task.task_number,
                ticket_code=existing_task.ticket_code,
                task_id=existing_task.id,
                date=existing_task.date,
                emp_name=existing_task.emp_name,
                department=existing_task.department,
                device_type=existing_task.device_type,
                device_name=existing_task.device_name,
                asset_id=existing_task.asset_id,
                problem_title=existing_task.problem_title,
                priority=existing_task.priority,
                notification_id=notif_id,
                ip_address=existing_task.ip_address
            )

    client_ip = (report_in.ip_address or "").strip() or get_client_ip(request)

    # 2. Validation
    emp_name = report_in.emp_name.strip()
    department = report_in.department.strip()
    device_type = report_in.device_type.strip()
    problem_title = report_in.problem_title.strip()
    problem_desc = (report_in.problem_description or problem_title).strip()

    if not emp_name:
        raise HTTPException(status_code=422, detail="Employee name is required")
    if not department:
        raise HTTPException(status_code=422, detail="Department is required")
    if not device_type:
        raise HTTPException(status_code=422, detail="Device type is required")
    if not problem_title:
        raise HTTPException(status_code=422, detail="Problem is required")

    full_issue_text = problem_title if (not report_in.problem_description or report_in.problem_description == problem_title) else f"{problem_title}\n\n{problem_desc}"

    # 3. Next auto-incrementing task number & intelligent ticket reference
    next_num = get_next_task_number(db)
    ticket_code = generate_intelligent_ticket_code(db, department, device_type=device_type)

    # 4. Resolve Department & Staff relations
    dept_obj = db.query(Department).filter(func.lower(Department.name) == department.lower()).first()
    dept_id = dept_obj.id if dept_obj else None

    staff_obj = db.query(DepartmentStaff).filter(func.lower(DepartmentStaff.name) == emp_name.lower()).first()
    user_match = db.query(UserAccount).filter(
        or_(
            func.lower(UserAccount.username) == emp_name.lower(),
            func.lower(UserAccount.full_name) == emp_name.lower()
        )
    ).first()
    if user_match and client_ip:
        user_match.ip_address = client_ip
    if not staff_obj and user_match:
        staff_obj = db.query(DepartmentStaff).filter(
            or_(
                func.lower(DepartmentStaff.name) == user_match.full_name.lower(),
                func.lower(DepartmentStaff.name) == user_match.username.lower()
            )
        ).first()
    reporter_staff_id = staff_obj.id if staff_obj else None

    # 5. Permanent Device Matching: do not create duplicate devices if asset already exists!
    device_asset_id = None
    asset_id_val = report_in.asset_id.strip() if report_in.asset_id else None
    if asset_id_val:
        existing_device = db.query(DeviceAsset).filter(DeviceAsset.asset_id == asset_id_val).first()
        if existing_device:
            device_asset_id = existing_device.id
            if client_ip:
                existing_device.ip_address = client_ip
        else:
            new_dev = DeviceAsset(
                id=str(uuid.uuid4()),
                asset_id=asset_id_val,
                device_type=device_type,
                department=department,
                department_id=dept_id,
                assigned_employee=emp_name,
                assigned_employee_id=reporter_staff_id,
                device_name=report_in.device_name.strip() if report_in.device_name else None,
                ip_address=client_ip,
                location=report_in.location.strip() if report_in.location else None,
                status="Active",
                created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            )
            db.add(new_dev)
            device_asset_id = new_dev.id
    elif client_ip:
        emp_device = db.query(DeviceAsset).filter(
            func.lower(DeviceAsset.assigned_employee) == emp_name.lower(),
            func.lower(DeviceAsset.department) == department.lower()
        ).first()
        if emp_device:
            emp_device.ip_address = client_ip

    # 6. Create Task & NotificationEvent in single atomic transaction
    task_id = str(uuid.uuid4())
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    date_str = datetime.now().strftime("%Y-%m-%d %H:%M")

    new_task = Task(
        id=task_id,
        task_number=next_num,
        ticket_code=ticket_code,
        asset_id=asset_id_val,
        device_asset_id=device_asset_id,
        date=date_str,
        created_at=now_str,
        emp_name=emp_name,
        affected_emp_name=report_in.affected_emp_name.strip() if report_in.affected_emp_name else emp_name,
        reporter_staff_id=reporter_staff_id,
        department=department,
        department_id=dept_id,
        device_type=device_type,
        device_name=report_in.device_name.strip() if report_in.device_name else None,
        ip_address=client_ip,
        problem_title=problem_title,
        issue=full_issue_text,
        category=report_in.category,
        how_it_was_resolved="",
        status="New",
        handled_by=None,
        duration_mins=0,
        total_duration_seconds=0,
        actual_working_seconds=0,
        total_elapsed_seconds=0,
        priority=report_in.priority or "Medium",
        created_by=f"{emp_name} ({department})",
        source="Department Reporter",
        location=report_in.location.strip() if report_in.location else None,
        contact_info=report_in.contact_info.strip() if report_in.contact_info else None,
        attachment_filename=report_in.attachment_filename,
        attachment_path=report_in.attachment_path,
        idempotency_key=report_in.idempotency_key
    )

    notif_id = str(uuid.uuid4())
    notif = NotificationEvent(
        id=notif_id,
        task_id=task_id,
        task_number=next_num,
        ticket_code=ticket_code,
        asset_id=new_task.asset_id,
        event_type="task.created",
        title=problem_title,
        description=problem_desc,
        emp_name=emp_name,
        department=department,
        device_type=device_type,
        device_name=new_task.device_name,
        priority=new_task.priority,
        source="Department Reporter",
        created_at=now_str,
        is_dispatched=True
    )

    db.add(new_task)
    db.add(notif)

    # Activity audit log
    log_activity(
        db,
        task_id=new_task.id,
        task_number=new_task.task_number,
        employee_name=emp_name,
        action="Department Report",
        description=f"Problem '{problem_title}' reported by {emp_name} ({department}) on {device_type} [Ref: {ticket_code}]",
        workstation="Department PC"
    )

    # Atomic commit
    db.commit()
    db.refresh(new_task)
    db.refresh(notif)

    # WebSocket Broadcast to IT workstations
    broadcast_data = {
        "id": notif.id,
        "notification_id": notif.id,
        "task_id": new_task.id,
        "task_number": new_task.task_number,
        "ticket_code": ticket_code,
        "asset_id": new_task.asset_id,
        "date": new_task.date,
        "emp_name": new_task.emp_name,
        "department": new_task.department,
        "device_type": new_task.device_type,
        "device_name": new_task.device_name,
        "ip_address": new_task.ip_address,
        "problem_title": new_task.problem_title,
        "issue": new_task.issue,
        "status": new_task.status,
        "priority": new_task.priority,
        "source": new_task.source,
        "location": new_task.location,
        "contact_info": new_task.contact_info,
        "attachment_filename": new_task.attachment_filename,
        "attachment_path": new_task.attachment_path,
        "created_at": notif.created_at
    }

    await manager.broadcast("task.created", broadcast_data)
    await manager.broadcast("notification.created", broadcast_data)

    return DepartmentReportOut(
        success=True,
        message="Your problem has been reported! Your IT team has been notified.",
        task_number=new_task.task_number,
        ticket_code=ticket_code,
        task_id=new_task.id,
        date=new_task.date,
        emp_name=new_task.emp_name,
        department=new_task.department,
        device_type=new_task.device_type,
        device_name=new_task.device_name,
        asset_id=new_task.asset_id,
        problem_title=new_task.problem_title,
        priority=new_task.priority,
        notification_id=notif.id,
        ip_address=new_task.ip_address
    )


@router.get("/api/department-reporter/my-tickets", response_model=List[MyTicketSummaryOut])
def get_my_tickets(
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
):
    """
    Department Reporter: Returns all tickets submitted by the authenticated employee.
    Enforces strict data isolation (employees can only see their own tickets).
    Computes real-time unread chat message counts.
    """
    user_ctx = get_authenticated_user_context(db, authorization)
    if not user_ctx:
        raise HTTPException(
            status_code=401, 
            detail="Authentication required: Valid session token must be provided."
        )

    emp_name = user_ctx["name"].strip()
    username = (user_ctx.get("username") or "").strip()
    
    # Query tasks submitted strictly by or affecting this employee
    filters = [
        func.lower(Task.emp_name) == emp_name.lower(),
        func.lower(Task.affected_emp_name) == emp_name.lower(),
        func.lower(Task.created_by) == emp_name.lower(),
    ]
    if username:
        filters.append(func.lower(Task.emp_name) == username.lower())
        filters.append(func.lower(Task.created_by) == username.lower())

    tasks = db.query(Task).filter(or_(*filters)).order_by(desc(Task.task_number)).all()

    results = []
    for t in tasks:
        # Calculate unread count for this employee (messages sent by IT)
        unread = get_unread_count_for_user(db, t.id, user_ctx)

        # Get last message
        last_msg = db.query(TicketMessage).filter(
            TicketMessage.ticket_id == t.id
        ).order_by(desc(TicketMessage.created_at)).first()

        last_msg_out = None
        if last_msg:
            last_msg_out = TicketMessageOut(
                id=last_msg.id,
                ticket_id=last_msg.ticket_id,
                sender_user_id=last_msg.sender_user_id,
                sender_name=last_msg.sender_name,
                sender_type=last_msg.sender_type,
                sender_department=last_msg.sender_department,
                message_content=last_msg.message_content,
                client_message_id=last_msg.client_message_id,
                created_at=last_msg.created_at,
                edited_at=last_msg.edited_at,
                attachments=[]
            )

        results.append(MyTicketSummaryOut(
            id=t.id,
            task_number=t.task_number,
            ticket_code=t.ticket_code,
            date=t.date,
            created_at=t.created_at,
            emp_name=t.emp_name,
            department=t.department,
            device_type=t.device_type,
            device_name=t.device_name,
            asset_id=t.asset_id,
            problem_title=t.problem_title,
            issue=t.issue,
            priority=t.priority,
            status=t.status,
            handled_by=t.handled_by,
            how_it_was_resolved=t.how_it_was_resolved,
            attachment_filename=t.attachment_filename,
            attachment_path=t.attachment_path,
            resolution_attachment_filename=t.resolution_attachment_filename,
            resolution_attachment_path=t.resolution_attachment_path,
            unread_messages=unread,
            last_message=last_msg_out
        ))

    return results
