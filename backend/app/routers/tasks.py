import os
import uuid
import logging
from datetime import datetime
from typing import List, Optional, Dict, Any

from fastapi import APIRouter, Depends, HTTPException, Header, Query, Request, UploadFile, File
from sqlalchemy.orm import Session
from sqlalchemy import desc, func, or_, case

from ..database import get_db
from ..models import (
    Task, 
    Department, 
    DepartmentStaff, 
    DeviceAsset, 
    UserAccount,
    NotificationEvent, 
    WorkSession,
    ActivityLog,
    WorkstationAcknowledgment,
    TicketMessage,
    TicketMessageAttachment,
    TicketMessageReadReceipt,
    EmailNotification
)
from ..schemas import (
    TaskCreate, 
    TaskUpdate, 
    TaskOut, 
    TaskStart, 
    TaskPause, 
    TaskComplete, 
    TaskReopen, 
    TaskArchiveRequest,
    WorkSessionOut,
    RemoteAccessInfo,
    RemoteAccessUpdateRequest
)
from ..ticket_service import (
    get_next_task_number,
    generate_intelligent_ticket_code,
    log_activity,
    start_work_session,
    pause_work_session,
    complete_ticket,
    save_uploaded_attachment,
    sanitize_upload_attachment_path
)
from ..email_service import queue_resolution_email
from ..chat_service import verify_ticket_access
from ..core.websocket_manager import manager
from ..core.security import (
    get_current_user_optional,
    get_current_it_staff,
    get_current_admin_user,
    log_security_event,
    get_client_ip
)

logger = logging.getLogger("it_desk.tasks")

router = APIRouter(tags=["tasks"])


@router.get("/api/tasks", response_model=List[TaskOut])
def get_tasks(
    request: Request,
    authorization: Optional[str] = Header(None),
    token: Optional[str] = Query(None),
    archived: Optional[bool] = Query(False),
    include_all: Optional[bool] = Query(False, alias="all"),
    x_workstation_mac: Optional[str] = Header(None, alias="X-Workstation-MAC"),
    x_workstation_host: Optional[str] = Header(None, alias="X-Workstation-Host"),
    db: Session = Depends(get_db)
):
    """
    Retrieves tickets ordered with newest first, strictly enforcing RBAC:
    - IT personnel and Administrators can view all corporate tickets.
    - Department employees can ONLY view tickets belonging to their department or reported by them.
    - By default returns active tickets (is_archived == False). Use archived=true for archived tickets.
    """
    user_ctx = get_current_user_optional(
        authorization=authorization, 
        token=token, 
        x_workstation_mac=x_workstation_mac,
        x_workstation_host=x_workstation_host,
        request=request,
        db=db
    )
    if not user_ctx:
        raise HTTPException(
            status_code=401, 
            detail="Authentication required: Please log in to view tickets."
        )

    q = db.query(Task)
    if not include_all:
        if archived:
            q = q.filter(Task.is_archived == True)
        else:
            q = q.filter(or_(Task.is_archived == False, Task.is_archived == None))

    priority_order = case(
        (func.lower(Task.priority) == 'urgent', 1),
        (func.lower(Task.priority) == 'high', 2),
        (func.lower(Task.priority).in_(['normal', 'medium', 'low']), 3),
        else_=4
    )

    if user_ctx.get("is_it_staff") or user_ctx.get("is_admin"):
        return q.order_by(priority_order.asc(), desc(Task.task_number)).all()

    emp_name = (user_ctx.get("name") or "").strip().lower()
    username = (user_ctx.get("username") or "").strip().lower()

    filters = [
        func.lower(Task.emp_name) == emp_name,
        func.lower(Task.affected_emp_name) == emp_name,
        func.lower(Task.created_by) == emp_name
    ]
    if username:
        filters.append(func.lower(Task.emp_name) == username)
        filters.append(func.lower(Task.created_by) == username)

    return q.filter(or_(*filters)).order_by(priority_order.asc(), desc(Task.task_number)).all()


@router.get("/api/tasks/{task_id}", response_model=TaskOut)
def get_task(
    task_id: str, 
    request: Request,
    authorization: Optional[str] = Header(None),
    token: Optional[str] = Query(None),
    x_workstation_mac: Optional[str] = Header(None, alias="X-Workstation-MAC"),
    x_workstation_host: Optional[str] = Header(None, alias="X-Workstation-Host"),
    db: Session = Depends(get_db)
):
    """
    Retrieves a single ticket by internal ID or task number with IDOR defense.
    """
    user_ctx = get_current_user_optional(
        authorization=authorization, 
        token=token, 
        x_workstation_mac=x_workstation_mac,
        x_workstation_host=x_workstation_host,
        request=request,
        db=db
    )
    if not user_ctx:
        raise HTTPException(
            status_code=401, 
            detail="Authentication required: Please log in to view this ticket."
        )

    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        try:
            num = int(task_id)
            task = db.query(Task).filter(Task.task_number == num).first()
        except ValueError:
            pass
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    if not verify_ticket_access(task, user_ctx):
        log_security_event(
            db, 
            event_type="ACCESS_DENIED", 
            action="Unauthorized Ticket Access Attempt",
            status="BLOCKED",
            user_id=user_ctx.get("user_id"),
            username=user_ctx.get("username"),
            resource_type="task",
            resource_id=str(task.task_number),
            details=f"User '{user_ctx.get('username')}' attempted to view restricted ticket #{task.task_number}"
        )
        raise HTTPException(status_code=403, detail="Access denied: You are not authorized to view this ticket.")

    return task


@router.get("/api/tasks/{task_id}/remote-access", response_model=RemoteAccessInfo)
def get_task_remote_access(
    task_id: str, 
    request: Request,
    authorization: Optional[str] = Header(None),
    token: Optional[str] = Query(None),
    x_workstation_mac: Optional[str] = Header(None, alias="X-Workstation-MAC"),
    x_workstation_host: Optional[str] = Header(None, alias="X-Workstation-Host"),
    db: Session = Depends(get_db)
):
    """
    Retrieves remote access information (AnyDesk ID, device name, employee, department)
    associated with the ticket and its linked computer/employee.
    """
    user_ctx = get_current_user_optional(
        authorization=authorization, 
        token=token, 
        x_workstation_mac=x_workstation_mac,
        x_workstation_host=x_workstation_host,
        request=request,
        db=db
    )
    if not user_ctx:
        raise HTTPException(
            status_code=401, 
            detail="Authentication required: Please log in to view remote access info."
        )

    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        try:
            num = int(task_id)
            task = db.query(Task).filter(Task.task_number == num).first()
        except ValueError:
            pass
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    if not verify_ticket_access(task, user_ctx):
        raise HTTPException(status_code=403, detail="Access denied: You are not authorized to view this ticket.")

    # 1. Resolve AnyDesk ID, IP Address & Device Name
    resolved_anydesk_id = (task.anydesk_id or "").strip() or None
    resolved_device_name = (task.device_name or "").strip() or None
    resolved_ip = (task.ip_address or "").strip() or None
    linked_device = None

    # Check DeviceAsset
    if task.device_asset_id:
        linked_device = db.query(DeviceAsset).filter(DeviceAsset.id == task.device_asset_id).first()
    elif task.asset_id:
        linked_device = db.query(DeviceAsset).filter(func.lower(DeviceAsset.asset_id) == task.asset_id.strip().lower()).first()
    elif task.device_name:
        linked_device = db.query(DeviceAsset).filter(func.lower(DeviceAsset.device_name) == task.device_name.strip().lower()).first()

    if not linked_device and task.emp_name:
        linked_device = db.query(DeviceAsset).filter(
            func.lower(DeviceAsset.assigned_employee) == task.emp_name.strip().lower(),
            func.lower(DeviceAsset.department) == task.department.strip().lower()
        ).first()

    if linked_device:
        if not resolved_device_name and linked_device.device_name:
            resolved_device_name = linked_device.device_name
        if not resolved_anydesk_id and linked_device.anydesk_id:
            resolved_anydesk_id = linked_device.anydesk_id
        if not resolved_ip and linked_device.ip_address:
            resolved_ip = linked_device.ip_address

    # Fallback to DepartmentStaff if still missing
    if not resolved_anydesk_id and task.emp_name:
        staff_member = db.query(DepartmentStaff).filter(
            func.lower(DepartmentStaff.name) == task.emp_name.strip().lower(),
            func.lower(DepartmentStaff.department) == task.department.strip().lower()
        ).first()
        if staff_member and staff_member.anydesk_id:
            resolved_anydesk_id = staff_member.anydesk_id

    # Fallback to UserAccount if AnyDesk ID, Device Name, or IP is still missing
    if (not resolved_anydesk_id or not resolved_device_name or not resolved_ip) and (task.emp_name or task.affected_emp_name):
        target_names = [n.strip().lower() for n in [task.emp_name, task.affected_emp_name] if n and n.strip()]
        user_acc = db.query(UserAccount).filter(
            or_(
                func.lower(UserAccount.full_name).in_(target_names),
                func.lower(UserAccount.username).in_(target_names)
            )
        ).first()
        if user_acc:
            if not resolved_anydesk_id and user_acc.anydesk_id:
                resolved_anydesk_id = user_acc.anydesk_id
            if not resolved_device_name and user_acc.device_name:
                resolved_device_name = user_acc.device_name
            if not resolved_ip and user_acc.ip_address:
                resolved_ip = user_acc.ip_address

    # If AnyDesk ID or IP resolved from linked device or user account but not yet stored on task, persist it
    dirty_task = False
    if resolved_anydesk_id and not task.anydesk_id:
        task.anydesk_id = resolved_anydesk_id
        dirty_task = True
    if resolved_device_name and not task.device_name:
        task.device_name = resolved_device_name
        dirty_task = True
    if resolved_ip and not task.ip_address:
        task.ip_address = resolved_ip
        dirty_task = True
    if dirty_task:
        db.commit()

    return RemoteAccessInfo(
        task_id=task.id,
        task_number=task.task_number,
        ticket_code=task.ticket_code,
        employee_name=task.emp_name,
        department=task.department,
        device_name=resolved_device_name or task.asset_id or None,
        asset_id=task.asset_id,
        device_type=task.device_type,
        ip_address=resolved_ip,
        anydesk_id=resolved_anydesk_id,
        provider=task.remote_provider or "anydesk",
        device_asset_id=task.device_asset_id or (linked_device.id if linked_device else None),
        has_registered_id=bool(resolved_anydesk_id),
        can_connect=bool(resolved_anydesk_id or resolved_ip)
    )


@router.put("/api/tasks/{task_id}/remote-access", response_model=RemoteAccessInfo)
@router.post("/api/tasks/{task_id}/remote-access", response_model=RemoteAccessInfo)
async def update_task_remote_access(
    task_id: str,
    payload: RemoteAccessUpdateRequest,
    current_user: Dict[str, Any] = Depends(get_current_it_staff),
    db: Session = Depends(get_db)
):
    """
    Registers or updates the remote access ID (AnyDesk ID) and device name for the ticket,
    synchronizing it to the associated device asset and employee records.
    Only authorized IT personnel can perform this update.
    """
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        try:
            num = int(task_id)
            task = db.query(Task).filter(Task.task_number == num).first()
        except ValueError:
            pass
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    clean_id = (payload.anydesk_id or "").strip() or None
    clean_ip = (payload.ip_address or "").strip() or None
    if not clean_id and not clean_ip:
        raise HTTPException(status_code=400, detail="Either AnyDesk ID or IP Address must be provided.")

    old_id = task.anydesk_id
    if clean_id:
        task.anydesk_id = clean_id
    if clean_ip:
        task.ip_address = clean_ip
    if payload.provider:
        task.remote_provider = payload.provider.strip()
    if payload.device_name and payload.device_name.strip():
        task.device_name = payload.device_name.strip()

    # Sync to DeviceAsset
    linked_device = None
    if task.device_asset_id:
        linked_device = db.query(DeviceAsset).filter(DeviceAsset.id == task.device_asset_id).first()
    elif task.asset_id:
        linked_device = db.query(DeviceAsset).filter(func.lower(DeviceAsset.asset_id) == task.asset_id.strip().lower()).first()
    elif task.device_name:
        linked_device = db.query(DeviceAsset).filter(func.lower(DeviceAsset.device_name) == task.device_name.strip().lower()).first()

    if not linked_device and task.emp_name:
        linked_device = db.query(DeviceAsset).filter(
            func.lower(DeviceAsset.assigned_employee) == task.emp_name.strip().lower(),
            func.lower(DeviceAsset.department) == task.department.strip().lower()
        ).first()

    if linked_device:
        if clean_id:
            linked_device.anydesk_id = clean_id
        if clean_ip:
            linked_device.ip_address = clean_ip
        if task.device_name:
            linked_device.device_name = task.device_name
        if not task.device_asset_id:
            task.device_asset_id = linked_device.id
    else:
        # Create a new DeviceAsset if none exists so it's permanently recorded
        dept_obj = db.query(Department).filter(func.lower(Department.name) == task.department.strip().lower()).first()
        staff_obj = db.query(DepartmentStaff).filter(func.lower(DepartmentStaff.name) == task.emp_name.strip().lower()).first()
        asset_id_val = task.asset_id or f"DEV-{task.task_number:04d}"
        
        # Check if asset_id_val is already taken
        if db.query(DeviceAsset).filter(DeviceAsset.asset_id == asset_id_val).first():
            asset_id_val = f"DEV-{task.task_number:04d}-{str(uuid.uuid4())[:4].upper()}"

        new_dev = DeviceAsset(
            id=str(uuid.uuid4()),
            asset_id=asset_id_val,
            device_type=task.device_type,
            device_name=task.device_name or f"{task.emp_name}-PC",
            assigned_employee=task.emp_name,
            assigned_employee_id=staff_obj.id if staff_obj else None,
            department=task.department,
            department_id=dept_obj.id if dept_obj else None,
            ip_address=clean_ip or task.ip_address,
            anydesk_id=clean_id,
            remote_provider=task.remote_provider or "anydesk",
            status="Active",
            created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        )
        db.add(new_dev)
        task.device_asset_id = new_dev.id
        linked_device = new_dev

    # Sync to DepartmentStaff
    if clean_id and task.emp_name:
        staff_member = db.query(DepartmentStaff).filter(
            func.lower(DepartmentStaff.name) == task.emp_name.strip().lower(),
            func.lower(DepartmentStaff.department) == task.department.strip().lower()
        ).first()
        if staff_member:
            staff_member.anydesk_id = clean_id

    # Sync to UserAccount
    if task.emp_name or task.affected_emp_name:
        target_names = [n.strip().lower() for n in [task.emp_name, task.affected_emp_name] if n and n.strip()]
        user_accs = db.query(UserAccount).filter(
            or_(
                func.lower(UserAccount.full_name).in_(target_names),
                func.lower(UserAccount.username).in_(target_names)
            )
        ).all()
        for acc in user_accs:
            if clean_id:
                acc.anydesk_id = clean_id
            if clean_ip:
                acc.ip_address = clean_ip
            if task.device_name:
                acc.device_name = task.device_name

    # Record activity log
    tech_name = current_user.get("name") or current_user.get("username") or "IT Technician"
    summary_parts = []
    if clean_id:
        summary_parts.append(f"AnyDesk ID '{clean_id}'")
    if clean_ip:
        summary_parts.append(f"LAN IP '{clean_ip}'")
    log_activity(
        db, 
        task.id, 
        task.task_number, 
        tech_name, 
        "Remote Access Updated", 
        f"{' & '.join(summary_parts)} registered/updated by {tech_name}",
        previous_value=old_id,
        new_value=clean_id or clean_ip
    )

    db.commit()
    db.refresh(task)

    # Broadcast real-time WebSocket update to all connected IT Desks
    await manager.broadcast("task.updated", {
        "id": task.id,
        "task_number": task.task_number,
        "ip_address": task.ip_address,
        "anydesk_id": task.anydesk_id,
        "device_name": task.device_name,
        "version": task.version
    })

    return RemoteAccessInfo(
        task_id=task.id,
        task_number=task.task_number,
        ticket_code=task.ticket_code,
        employee_name=task.emp_name,
        department=task.department,
        device_name=task.device_name or (linked_device.device_name if linked_device else None),
        asset_id=task.asset_id,
        device_type=task.device_type,
        ip_address=task.ip_address,
        anydesk_id=task.anydesk_id,
        provider=task.remote_provider or "anydesk",
        device_asset_id=task.device_asset_id,
        has_registered_id=bool(task.anydesk_id),
        can_connect=bool(task.anydesk_id or task.ip_address)
    )


@router.post("/api/tasks", response_model=TaskOut)
async def create_task(task_in: TaskCreate, request: Request, db: Session = Depends(get_db)):
    """
    Creates a new support ticket:
    - Automatically assigns sequential task number
    - Generates backend intelligent ticket reference: IT-<DEPT>-YYYYMMDD-HHMM-<SEQ3>
    - Resolves and links department, reporter, and device assets without duplicates
    - Persists durable notification event and activity log in single atomic transaction
    """
    next_num = get_next_task_number(db)

    issue_text = task_in.issue
    problem_title = task_in.problem_title or (issue_text[:60] if issue_text else "New IT Task")
    dept_val = task_in.department.strip()
    ticket_code = generate_intelligent_ticket_code(db, dept_val, device_type=task_in.device_type)

    # Resolve Department relationship
    dept_obj = db.query(Department).filter(
        func.lower(Department.name) == dept_val.lower()
    ).first()
    dept_id = dept_obj.id if dept_obj else None

    # Resolve Staff / Reporter relationship
    staff_obj = db.query(DepartmentStaff).filter(
        func.lower(DepartmentStaff.name) == task_in.emp_name.strip().lower()
    ).first()
    reporter_staff_id = staff_obj.id if staff_obj else None

    # Resolve Permanent Device Asset (Do NOT create duplicate device records!)
    device_asset_id = None
    existing_device = None
    asset_id_val = task_in.asset_id.strip() if task_in.asset_id else None
    if asset_id_val:
        existing_device = db.query(DeviceAsset).filter(
            DeviceAsset.asset_id == asset_id_val
        ).first()
        if existing_device:
            device_asset_id = existing_device.id
        else:
            # Register new permanent asset
            new_dev = DeviceAsset(
                id=str(uuid.uuid4()),
                asset_id=asset_id_val,
                device_type=task_in.device_type.strip(),
                department=dept_val,
                department_id=dept_id,
                assigned_employee=task_in.emp_name.strip(),
                assigned_employee_id=reporter_staff_id,
                device_name=task_in.device_name.strip() if task_in.device_name else None,
                ip_address=task_in.ip_address.strip() if task_in.ip_address else None,
                location=task_in.location.strip() if task_in.location else None,
                status="Active",
                created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            )
            db.add(new_dev)
            device_asset_id = new_dev.id

    # Resolve IP Address: explicit -> Department Reporter request IP -> known employee/device IP
    resolved_ip = task_in.ip_address.strip() if task_in.ip_address else None
    if not resolved_ip and (task_in.source or "").strip().lower() == "department reporter":
        resolved_ip = get_client_ip(request)
    if not resolved_ip and existing_device and existing_device.ip_address:
        resolved_ip = existing_device.ip_address
    if not resolved_ip and task_in.emp_name:
        emp_acc = db.query(UserAccount).filter(
            or_(
                func.lower(UserAccount.full_name) == task_in.emp_name.strip().lower(),
                func.lower(UserAccount.username) == task_in.emp_name.strip().lower()
            )
        ).first()
        if emp_acc and emp_acc.ip_address:
            resolved_ip = emp_acc.ip_address

    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    date_str = datetime.now().strftime("%Y-%m-%d %H:%M")

    new_task = Task(
        id=str(uuid.uuid4()),
        task_number=next_num,
        ticket_code=ticket_code,
        asset_id=asset_id_val,
        device_asset_id=device_asset_id,
        date=date_str,
        created_at=now_str,
        emp_name=task_in.emp_name.strip(),
        affected_emp_name=task_in.affected_emp_name.strip() if task_in.affected_emp_name else task_in.emp_name.strip(),
        reporter_staff_id=reporter_staff_id,
        department=dept_val,
        department_id=dept_id,
        device_type=task_in.device_type.strip(),
        device_name=task_in.device_name.strip() if task_in.device_name else None,
        ip_address=resolved_ip,
        anydesk_id=task_in.anydesk_id.strip() if task_in.anydesk_id else None,
        problem_title=problem_title,
        issue=issue_text,
        category=task_in.category,
        how_it_was_resolved="",
        status="New",
        handled_by=task_in.handled_by,
        duration_mins=0,
        total_duration_seconds=0,
        actual_working_seconds=0,
        total_elapsed_seconds=0,
        priority=task_in.priority or "Medium",
        created_by=task_in.created_by or "IT Staff",
        source=task_in.source or "IT Staff",
        location=task_in.location.strip() if task_in.location else None,
        contact_info=task_in.contact_info.strip() if task_in.contact_info else None,
        attachment_filename=task_in.attachment_filename,
        attachment_path=task_in.attachment_path,
        idempotency_key=task_in.idempotency_key
    )

    # Durable Notification Event (Transactional Outbox)
    notif = NotificationEvent(
        id=str(uuid.uuid4()),
        task_id=new_task.id,
        task_number=new_task.task_number,
        ticket_code=new_task.ticket_code,
        asset_id=new_task.asset_id,
        event_type="task.created",
        title=new_task.problem_title or "New IT Support Task",
        description=new_task.issue,
        emp_name=new_task.emp_name,
        department=new_task.department,
        device_type=new_task.device_type,
        device_name=new_task.device_name,
        priority=new_task.priority,
        source=new_task.source,
        created_at=now_str,
        is_dispatched=True
    )

    db.add(new_task)
    db.add(notif)
    
    # Audit log
    log_activity(
        db, 
        new_task.id, 
        new_task.task_number, 
        new_task.created_by, 
        "Task Created", 
        f"Logged ticket {ticket_code} for {new_task.emp_name} ({new_task.department})"
    )

    # Atomic commit
    db.commit()
    db.refresh(new_task)
    db.refresh(notif)

    # WebSocket Broadcast
    event_payload = {
        "id": notif.id,
        "notification_id": notif.id,
        "task_id": new_task.id,
        "task_number": new_task.task_number,
        "ticket_code": new_task.ticket_code,
        "emp_name": new_task.emp_name,
        "department": new_task.department,
        "device_type": new_task.device_type,
        "device_name": new_task.device_name,
        "ip_address": new_task.ip_address,
        "asset_id": new_task.asset_id,
        "problem_title": new_task.problem_title,
        "issue": new_task.issue,
        "status": new_task.status,
        "handled_by": new_task.handled_by,
        "priority": new_task.priority,
        "source": new_task.source,
        "created_at": notif.created_at
    }
    await manager.broadcast("task.created", event_payload)
    await manager.broadcast("notification.created", event_payload)

    return new_task


@router.patch("/api/tasks/{task_id}", response_model=TaskOut)
async def update_task(
    task_id: str, 
    updates: TaskUpdate, 
    current_user: Dict[str, Any] = Depends(get_current_it_staff),
    db: Session = Depends(get_db)
):
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    old_vals = {}
    for field, val in updates.model_dump(exclude_unset=True).items():
        if val is not None:
            if field in ("attachment_path", "resolution_attachment_path"):
                val = sanitize_upload_attachment_path(val)
            old_vals[field] = getattr(task, field)
            setattr(task, field, val)

    task.version += 1
    
    # Log field changes
    if "priority" in old_vals and old_vals["priority"] != task.priority:
        log_activity(db, task.id, task.task_number, task.handled_by or current_user.get("name", "IT Staff"), "Priority Changed", f"Priority changed from {old_vals['priority']} to {task.priority}", previous_value=old_vals["priority"], new_value=task.priority)
    if "handled_by" in old_vals and old_vals["handled_by"] != task.handled_by:
        log_activity(db, task.id, task.task_number, task.handled_by or current_user.get("name", "IT Staff"), "Technician Changed", f"Technician changed from {old_vals.get('handled_by') or 'Unassigned'} to {task.handled_by}", previous_value=old_vals.get("handled_by"), new_value=task.handled_by)

    db.commit()
    db.refresh(task)

    await manager.broadcast("task.updated", {
        "id": task.id,
        "task_number": task.task_number,
        "status": task.status,
        "handled_by": task.handled_by,
        "priority": task.priority,
        "version": task.version
    })
    return task


@router.post("/api/tasks/{task_id}/start", response_model=TaskOut)
async def start_task(
    task_id: str, 
    payload: TaskStart, 
    current_user: Dict[str, Any] = Depends(get_current_it_staff),
    db: Session = Depends(get_db)
):
    """
    Starts or resumes an active work session.
    Server-controlled timestamps guarantee accurate time tracking.
    """
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    # Conflict check
    if task.is_timer_running and task.active_employee_name and task.active_employee_name != payload.employee_name and not payload.force_takeover:
        raise HTTPException(status_code=409, detail=f"Task is already being worked on by {task.active_employee_name}")

    start_work_session(db, task, payload.employee_name, payload.workstation or "PC")
    db.commit()
    db.refresh(task)

    await manager.broadcast("task.started", {
        "id": task.id,
        "handled_by": payload.employee_name,
        "task_number": task.task_number,
        "status": task.status,
        "is_timer_running": task.is_timer_running
    })
    return task


@router.post("/api/tasks/{task_id}/pause", response_model=TaskOut)
async def pause_task(
    task_id: str, 
    payload: Optional[TaskPause] = None, 
    current_user: Dict[str, Any] = Depends(get_current_it_staff),
    db: Session = Depends(get_db)
):
    """
    Pauses active work session and accumulates working time without losing progress.
    """
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    ws = payload.workstation if payload else "PC"
    pause_work_session(db, task, ws)
    db.commit()
    db.refresh(task)

    await manager.broadcast("task.paused", {
        "id": task.id, 
        "task_number": task.task_number, 
        "status": task.status,
        "total_duration_seconds": task.total_duration_seconds,
        "duration_mins": task.duration_mins
    })
    return task


@router.post("/api/tasks/upload")
async def upload_task_attachment(
    file: UploadFile = File(...),
    current_user: Dict[str, Any] = Depends(get_current_it_staff),
):
    """
    Authenticated IT Staff upload endpoint for ticket & resolution attachments.
    Reuses the shared attachment security validation and stores files in UPLOADS_DIR.
    """
    return await save_uploaded_attachment(file)


@router.post("/api/tasks/{task_id}/complete", response_model=TaskOut)
async def complete_task_endpoint(
    task_id: str, 
    payload: TaskComplete, 
    current_user: Dict[str, Any] = Depends(get_current_it_staff),
    db: Session = Depends(get_db)
):
    """
    Resolves and completes a ticket:
    - Requires authenticated IT specialist
    - Requires detailed resolution description
    - Supports optional resolution picture/file attachment
    - Calculates both actual active working time and total elapsed resolution time
    """
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    # Idempotent deduplication safeguard: if already completed, return existing ticket without duplicate email
    if task.status == "Completed":
        return task

    if not payload.how_it_was_resolved or not payload.how_it_was_resolved.strip():
        raise HTTPException(status_code=422, detail="Resolution description ('how it was resolved') is required.")

    safe_res_path = sanitize_upload_attachment_path(payload.resolution_attachment_path)
    safe_res_filename = (
        os.path.basename(payload.resolution_attachment_filename.strip())
        if payload.resolution_attachment_filename and safe_res_path
        else None
    )

    complete_ticket(
        db, 
        task, 
        payload.handled_by.strip(), 
        payload.how_it_was_resolved.strip(), 
        payload.workstation or "PC",
        resolution_attachment_filename=safe_res_filename,
        resolution_attachment_path=safe_res_path,
    )
    db.commit()
    db.refresh(task)

    log_security_event(
        db,
        event_type="TICKET_RESOLVED",
        action=f"Ticket #{task.task_number} resolved by {payload.handled_by}",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        resource_type="task",
        resource_id=str(task.task_number),
        details=f"Resolution: {payload.how_it_was_resolved.strip()[:100]}"
    )

    # Mark associated workstation notification acknowledgments as acknowledged
    try:
        notif_ids = [
            r[0] for r in db.query(NotificationEvent.id).filter(
                NotificationEvent.task_id == task.id
            ).all()
        ]
        if notif_ids:
            now_ack = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            db.query(WorkstationAcknowledgment).filter(
                WorkstationAcknowledgment.notification_id.in_(notif_ids),
                WorkstationAcknowledgment.is_acknowledged == False
            ).update(
                {
                    "is_acknowledged": True,
                    "acknowledged_at": now_ack,
                    "acknowledged_by": payload.handled_by.strip()
                },
                synchronize_session=False
            )
            db.commit()
    except Exception as ack_err:
        logger.warning(f"Failed to mark workstation acknowledgments for completed task #{task.task_number}: {ack_err}")

    # Transactional Outbox: Queue automated management-only resolution email
    try:
        queue_resolution_email(db, task, payload.handled_by.strip(), payload.how_it_was_resolved.strip())
        db.commit()
    except Exception as email_err:
        logger.warning(f"Failed to queue resolution email: {email_err}")

    await manager.broadcast("task.completed", {
        "id": task.id,
        "task_id": task.id,
        "task_number": task.task_number,
        "handled_by": payload.handled_by,
        "how_it_was_resolved": payload.how_it_was_resolved,
        "resolution_attachment_filename": task.resolution_attachment_filename,
        "resolution_attachment_path": task.resolution_attachment_path,
        "duration_mins": task.duration_mins,
        "actual_working_seconds": task.actual_working_seconds,
        "total_elapsed_seconds": task.total_elapsed_seconds,
        "status": task.status
    })

    # Broadcast notification auto-dismissal across all workstations
    await manager.broadcast("notification.acknowledged", {
        "task_id": task.id,
        "task_number": task.task_number,
        "acknowledged_by": payload.handled_by
    })
    return task


@router.post("/api/tasks/{task_id}/reopen", response_model=TaskOut)
async def reopen_task_endpoint(
    task_id: str, 
    payload: TaskReopen, 
    current_user: Dict[str, Any] = Depends(get_current_it_staff),
    db: Session = Depends(get_db)
):
    """
    Reopens a completed or closed ticket.
    """
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    prev_status = task.status
    task.status = "In Progress"
    task.is_timer_running = False
    task.version += 1
    if not task.work_started_at:
        task.work_started_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    log_activity(
        db, 
        task.id, 
        task.task_number, 
        payload.reopened_by, 
        "Task Reopened", 
        f"Reopened by {payload.reopened_by}. Reason: {payload.reason or 'Reopened for additional work'}",
        payload.workstation or "PC",
        previous_value=prev_status,
        new_value="In Progress",
        notes=payload.reason
    )

    db.commit()
    db.refresh(task)

    await manager.broadcast("task.reopened", {
        "id": task.id, 
        "task_number": task.task_number, 
        "reopened_by": payload.reopened_by, 
        "status": task.status
    })
    return task


@router.get("/api/tasks/{task_id}/sessions", response_model=List[WorkSessionOut])
def get_task_sessions(task_id: str, db: Session = Depends(get_db)):
    """
    Returns all granular work sessions recorded for a ticket.
    """
    return db.query(WorkSession).filter(WorkSession.task_id == task_id).order_by(desc(WorkSession.created_at)).all()


@router.post("/api/tasks/{task_id}/archive", response_model=TaskOut)
async def archive_task_endpoint(
    task_id: str,
    req: Optional[TaskArchiveRequest] = None,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_it_staff)
):
    """
    IT Staff & Admin: Safely archive a ticket.
    Preserves 100% of ticket history, chat messages, attachments, work sessions, and logs.
    """
    task = db.query(Task).filter(or_(Task.id == task_id, Task.task_number == int(task_id) if task_id.isdigit() else False)).first()
    if not task:
        raise HTTPException(status_code=404, detail="Ticket not found.")
    
    task.is_archived = True
    task.archived_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    task.archived_by = current_user.get("name") or current_user.get("username") or "IT Staff"
    task.archive_reason = (req.reason if req and req.reason else "Archived by IT staff")

    log_security_event(
        db, "TICKET_ARCHIVED", "Medium",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        resource_type="task",
        resource_id=task.id,
        action="archive_task",
        details=f"Ticket #{task.task_number} ({task.ticket_code or ''}) archived by {task.archived_by}. Reason: {task.archive_reason}"
    )

    db.commit()
    db.refresh(task)

    await manager.broadcast("task.archived", {
        "id": task.id,
        "task_number": task.task_number,
        "ticket_code": task.ticket_code,
        "archived_by": task.archived_by,
        "archived_at": task.archived_at
    })

    return task


@router.post("/api/tasks/{task_id}/restore", response_model=TaskOut)
async def restore_task_endpoint(
    task_id: str,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_it_staff)
):
    """
    IT Staff & Admin: Restore an archived ticket back to active operational tracking.
    """
    task = db.query(Task).filter(or_(Task.id == task_id, Task.task_number == int(task_id) if task_id.isdigit() else False)).first()
    if not task:
        raise HTTPException(status_code=404, detail="Ticket not found.")
    
    task.is_archived = False
    task.archive_reason = None

    log_security_event(
        db, "TICKET_RESTORED", "Medium",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        resource_type="task",
        resource_id=task.id,
        action="restore_task",
        details=f"Ticket #{task.task_number} ({task.ticket_code or ''}) restored from archive"
    )

    db.commit()
    db.refresh(task)

    await manager.broadcast("task.updated", {
        "id": task.id,
        "task_number": task.task_number,
        "is_archived": False
    })

    return task


@router.delete("/api/tasks/{task_id}")
async def delete_task(
    task_id: str,
    confirm_permanent_delete: bool = Query(False),
    reason: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_admin: Dict[str, Any] = Depends(get_current_admin_user)
):
    """
    Exceptional Administrative Deletion:
    Permanently deletes a ticket only with explicit confirmation and mandatory security audit logging.
    Ordinary users/staff cannot delete tickets (use /api/tasks/{task_id}/archive).
    """
    if not confirm_permanent_delete:
        raise HTTPException(
            status_code=400,
            detail="Permanent deletion requires explicit confirmation parameter 'confirm_permanent_delete=true'. "
                   "For safe preservation without data loss, please use the archive endpoint 'POST /api/tasks/{task_id}/archive'."
        )

    task = db.query(Task).filter(or_(Task.id == task_id, Task.task_number == int(task_id) if task_id.isdigit() else False)).first()
    if not task:
        raise HTTPException(status_code=404, detail="Ticket not found.")

    task_num = task.task_number
    task_code = task.ticket_code or f"#{task_num}"
    actual_task_id = task.id

    # Mandatory security audit logging before deletion
    log_security_event(
        db,
        event_type="ADMIN_PERMANENT_DELETE",
        action="Permanently Deleted Support Ticket",
        user_id=current_admin.get("user_id"),
        username=current_admin.get("name") or current_admin.get("username"),
        role=current_admin.get("role"),
        resource_type="task",
        resource_id=actual_task_id,
        status="SUCCESS",
        details=f"Administrator permanently deleted ticket {task_code} (Task #{task_num}). Reason: {reason or 'Administrative cleanup'}"
    )

    # Cascade delete records associated with this ticket
    db.query(WorkSession).filter(WorkSession.task_id == actual_task_id).delete(synchronize_session=False)
    db.query(ActivityLog).filter(ActivityLog.task_id == actual_task_id).delete(synchronize_session=False)
    db.query(WorkstationAcknowledgment).filter(WorkstationAcknowledgment.task_id == actual_task_id).delete(synchronize_session=False)
    db.query(NotificationEvent).filter(NotificationEvent.task_id == actual_task_id).delete(synchronize_session=False)
    db.query(TicketMessageAttachment).filter(TicketMessageAttachment.ticket_id == actual_task_id).delete(synchronize_session=False)
    db.query(TicketMessageReadReceipt).filter(TicketMessageReadReceipt.ticket_id == actual_task_id).delete(synchronize_session=False)
    db.query(TicketMessage).filter(TicketMessage.ticket_id == actual_task_id).delete(synchronize_session=False)
    db.query(EmailNotification).filter(EmailNotification.ticket_id == actual_task_id).delete(synchronize_session=False)

    db.delete(task)
    db.commit()

    await manager.broadcast("task.deleted", {
        "id": actual_task_id,
        "task_id": actual_task_id,
        "task_number": task_num,
        "ticket_code": task_code,
        "deleted_by": current_admin.get("name", "Administrator")
    })

    return {"success": True, "message": f"Ticket {task_code} permanently deleted under administrative authorization.", "task_id": actual_task_id}

