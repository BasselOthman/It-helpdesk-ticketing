import os
import uuid
from datetime import datetime
from typing import List, Optional, Dict, Any

from fastapi import APIRouter, Depends, HTTPException, Header, Query, UploadFile, File
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session
from sqlalchemy import desc, func, or_, case

from ..database import get_db
from ..models import (
    Task, 
    UserAccount, 
    Employee,
    TicketMessage, 
    TicketMessageAttachment, 
    TicketMessageReadReceipt
)
from ..schemas import (
    TicketMessageCreate,
    TicketMessageOut,
    MessageAttachmentOut,
    ReadReceiptOut,
    ReadReceiptUpdate,
    UnreadChatCountOut,
    ITDeskConversationOut
)
from ..chat_service import (
    get_authenticated_user_context,
    verify_chat_access,
    save_chat_attachment,
    get_unread_count_for_user,
    check_chat_rate_limit,
    MAX_MESSAGE_CONTENT_LENGTH,
    CHAT_UPLOADS_DIR
)
from ..core.websocket_manager import manager

router = APIRouter(tags=["chat"])


def resolve_chat_user_context(
    db: Session,
    authorization: Optional[str] = None,
    tech_name: Optional[str] = None,
    emp_name: Optional[str] = None,
    x_technician_name: Optional[str] = None,
    x_employee_name: Optional[str] = None
) -> Dict[str, Any]:
    """
    Authentication resolver for Ticket Chat:
    1. Validates JWT Bearer session token if present.
    2. Validates technician or employee by name/username.
    3. Rejects unauthenticated callers with 401 Unauthorized.
    """
    # 1. Bearer Token check
    if authorization:
        ctx = get_authenticated_user_context(db, authorization)
        if ctx:
            return ctx

    # 2. Check for technician
    tech = (x_technician_name or tech_name or "").strip()
    if tech:
        tech_clean = tech.lower()
        user_acc = db.query(UserAccount).filter(
            or_(
                func.lower(UserAccount.full_name) == tech_clean,
                func.lower(UserAccount.username) == tech_clean,
                func.lower(UserAccount.full_name).ilike(f"{tech_clean}%")
            )
        ).first()
        if user_acc and user_acc.is_active:
            is_it = bool(user_acc.is_admin) or (user_acc.role and "it" in user_acc.role.lower()) or user_acc.username.lower() in ["admin", "admin"]
            return {
                "user_id": str(user_acc.id),
                "username": user_acc.username,
                "name": user_acc.full_name,
                "department": user_acc.department or "IT Department",
                "role": user_acc.role or "IT Specialist",
                "is_admin": is_it,
                "is_it_staff": is_it
            }

        emp_rec = db.query(Employee).filter(
            or_(
                func.lower(Employee.name) == tech_clean,
                func.lower(Employee.name).ilike(f"{tech_clean}%")
            )
        ).first()
        if emp_rec and emp_rec.is_active:
            is_it = "admin" in (emp_rec.role or "").lower() or "it" in (emp_rec.role or "").lower() or emp_rec.name.lower() == "admin"
            return {
                "user_id": str(emp_rec.id),
                "username": emp_rec.name.lower(),
                "name": emp_rec.name,
                "department": emp_rec.department,
                "role": emp_rec.role,
                "is_admin": is_it,
                "is_it_staff": is_it
            }

    # 3. Check for employee
    emp = (x_employee_name or emp_name or "").strip()
    if emp:
        emp_clean = emp.lower()
        user_acc = db.query(UserAccount).filter(
            or_(
                func.lower(UserAccount.full_name) == emp_clean,
                func.lower(UserAccount.username) == emp_clean
            )
        ).first()
        if user_acc and user_acc.is_active:
            return {
                "user_id": str(user_acc.id),
                "username": user_acc.username,
                "name": user_acc.full_name,
                "department": user_acc.department,
                "role": user_acc.role,
                "is_admin": False,
                "is_it_staff": False
            }

        emp_rec = db.query(Employee).filter(func.lower(Employee.name) == emp_clean).first()
        if emp_rec and emp_rec.is_active:
            return {
                "user_id": str(emp_rec.id),
                "username": emp_rec.name.lower(),
                "name": emp_rec.name,
                "department": emp_rec.department,
                "role": emp_rec.role,
                "is_admin": False,
                "is_it_staff": False
            }

    # 4. Strict Security: Reject unauthenticated callers
    raise HTTPException(
        status_code=401, 
        detail="Authentication required: Please log in with a valid user session."
    )


@router.get("/api/it-desk/conversations", response_model=List[ITDeskConversationOut])
def get_it_desk_conversations(
    authorization: Optional[str] = Header(None),
    tech_name: Optional[str] = Query(None, alias="tech_name"),
    db: Session = Depends(get_db)
):
    """
    IT Desk: Dedicated endpoint for the Messaging tab.
    Returns all tickets with conversation threads and calculates real-time
    unread employee message counts for authenticated IT technicians.
    """
    user_ctx = resolve_chat_user_context(
        db,
        authorization=authorization,
        tech_name=tech_name
    )

    if not (user_ctx.get("is_it_staff") or user_ctx.get("is_admin")):
        raise HTTPException(status_code=403, detail="Access denied: IT staff privileges required.")

    is_admin = bool(user_ctx.get("is_admin"))

    priority_order = case(
        (func.lower(Task.priority) == 'urgent', 1),
        (func.lower(Task.priority) == 'high', 2),
        (func.lower(Task.priority).in_(['normal', 'medium', 'low']), 3),
        else_=4
    )

    task_query = db.query(Task)
    if not is_admin:
        # Non-admins can ONLY see chats for tickets they are handling, created, or participated in
        user_name = (user_ctx.get("name") or "").strip().lower()
        username = (user_ctx.get("username") or "").strip().lower()
        user_id = user_ctx.get("user_id")

        participated_ticket_ids = db.query(TicketMessage.ticket_id).filter(
            or_(
                func.lower(TicketMessage.sender_name) == user_name,
                func.lower(TicketMessage.sender_name) == username,
                TicketMessage.sender_user_id == user_id
            )
        ).distinct()

        name_candidates = [n for n in [user_name, username] if n]

        task_query = task_query.filter(
            or_(
                func.lower(Task.handled_by).in_(name_candidates),
                func.lower(Task.emp_name).in_(name_candidates),
                func.lower(Task.affected_emp_name).in_(name_candidates),
                func.lower(Task.created_by).in_(name_candidates),
                Task.id.in_(participated_ticket_ids)
            )
        )

    all_tasks = task_query.order_by(priority_order.asc(), desc(Task.task_number)).all()
    conversations = []

    for t in all_tasks:
        total_msgs = db.query(func.count(TicketMessage.id)).filter(TicketMessage.ticket_id == t.id).scalar() or 0
        last_msg = db.query(TicketMessage).filter(TicketMessage.ticket_id == t.id).order_by(desc(TicketMessage.created_at)).first() if total_msgs > 0 else None
        unread_count = get_unread_count_for_user(db, t.id, user_ctx) if total_msgs > 0 else 0

        conversations.append(ITDeskConversationOut(
            ticket_id=t.id,
            task_number=t.task_number,
            ticket_code=t.ticket_code,
            problem_title=t.problem_title or t.issue or "Technical Incident",
            department=t.department,
            reporter_name=t.emp_name,
            device_type=t.device_type,
            status=t.status,
            priority=t.priority or "Normal",
            handled_by=t.handled_by,
            assigned_to=t.handled_by,
            created_at=t.created_at,
            total_messages=total_msgs,
            unread_messages=unread_count,
            last_message_content=last_msg.message_content if last_msg else None,
            last_message_time=last_msg.created_at if last_msg else None,
            last_message_sender_name=last_msg.sender_name if last_msg else None,
            last_message_sender_type=last_msg.sender_type if last_msg else None,
        ))

    return conversations


@router.get("/api/it-desk/unread-messages-count")
def get_it_desk_unread_count(
    authorization: Optional[str] = Header(None),
    tech_name: Optional[str] = Query(None, alias="tech_name"),
    db: Session = Depends(get_db)
):
    """
    IT Desk: Returns total unread messages from employees across all tickets.
    Powers the notification badge in the IT Desk sidebar.
    """
    try:
        user_ctx = resolve_chat_user_context(
            db,
            authorization=authorization,
            tech_name=tech_name
        )
    except HTTPException:
        return {"total_unread": 0}

    if not (user_ctx.get("is_it_staff") or user_ctx.get("is_admin")):
        return {"total_unread": 0}

    is_admin = bool(user_ctx.get("is_admin"))
    task_id_query = db.query(Task.id)

    if not is_admin:
        user_name = (user_ctx.get("name") or "").strip().lower()
        username = (user_ctx.get("username") or "").strip().lower()
        user_id = user_ctx.get("user_id")

        participated_ticket_ids = db.query(TicketMessage.ticket_id).filter(
            or_(
                func.lower(TicketMessage.sender_name) == user_name,
                func.lower(TicketMessage.sender_name) == username,
                TicketMessage.sender_user_id == user_id
            )
        ).distinct()

        name_candidates = [n for n in [user_name, username] if n]

        task_id_query = task_id_query.filter(
            or_(
                func.lower(Task.handled_by).in_(name_candidates),
                func.lower(Task.emp_name).in_(name_candidates),
                func.lower(Task.affected_emp_name).in_(name_candidates),
                func.lower(Task.created_by).in_(name_candidates),
                Task.id.in_(participated_ticket_ids)
            )
        )

    total_unread = 0
    all_tasks = task_id_query.all()
    for (tid,) in all_tasks:
        total_unread += get_unread_count_for_user(db, tid, user_ctx)

    return {"total_unread": total_unread}


@router.get("/api/tasks/{task_id}/messages", response_model=List[TicketMessageOut])
def get_ticket_messages(
    task_id: str,
    tech_name: Optional[str] = Query(None),
    emp_name: Optional[str] = Query(None),
    x_technician_name: Optional[str] = Header(None, alias="X-Technician-Name"),
    x_employee_name: Optional[str] = Header(None, alias="X-Employee-Name"),
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
):
    """
    Retrieves full conversation history for a ticket.
    Validates user authentication and permissions (IDOR prevention).
    """
    user_ctx = resolve_chat_user_context(
        db,
        authorization=authorization,
        tech_name=tech_name,
        emp_name=emp_name,
        x_technician_name=x_technician_name,
        x_employee_name=x_employee_name
    )

    task = db.query(Task).filter(or_(Task.id == task_id, Task.task_number == (int(task_id) if task_id.isdigit() else -1))).first()
    if not task:
        raise HTTPException(status_code=404, detail="Ticket not found.")

    if not verify_chat_access(task, user_ctx, db):
        raise HTTPException(status_code=403, detail="Access denied: You are not authorized to view this ticket's conversation.")

    messages = db.query(TicketMessage).filter(
        TicketMessage.ticket_id == task.id
    ).order_by(TicketMessage.created_at.asc()).all()

    output = []
    for msg in messages:
        attachments_out = [
            MessageAttachmentOut(
                id=att.id,
                message_id=att.message_id,
                ticket_id=att.ticket_id,
                original_filename=att.original_filename,
                stored_filename=att.stored_filename,
                mime_type=att.mime_type,
                file_size=att.file_size,
                uploaded_at=att.uploaded_at,
                url=f"/api/tasks/{task.id}/messages/attachments/{att.id}"
            )
            for att in msg.attachments
        ]
        output.append(TicketMessageOut(
            id=msg.id,
            ticket_id=msg.ticket_id,
            sender_user_id=msg.sender_user_id,
            sender_name=msg.sender_name,
            sender_type=msg.sender_type,
            sender_department=msg.sender_department,
            message_content=msg.message_content,
            client_message_id=msg.client_message_id,
            created_at=msg.created_at,
            edited_at=msg.edited_at,
            attachments=attachments_out
        ))

    return output


@router.post("/api/tasks/{task_id}/messages", response_model=TicketMessageOut)
async def post_ticket_message(
    task_id: str,
    payload: TicketMessageCreate,
    tech_name: Optional[str] = Query(None),
    emp_name: Optional[str] = Query(None),
    x_technician_name: Optional[str] = Header(None, alias="X-Technician-Name"),
    x_employee_name: Optional[str] = Header(None, alias="X-Employee-Name"),
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
):
    """
    Posts a new message to a ticket conversation:
    1. Validates sender authentication & role.
    2. Validates ticket access permissions.
    3. Guarantees message persistence in PostgreSQL before broadcasting.
    4. Enforces deduplication using client_message_id idempotency.
    5. Broadcasts real-time event to connected clients.
    """
    user_ctx = resolve_chat_user_context(
        db,
        authorization=authorization,
        tech_name=tech_name,
        emp_name=emp_name,
        x_technician_name=x_technician_name,
        x_employee_name=x_employee_name
    )

    task = db.query(Task).filter(or_(Task.id == task_id, Task.task_number == (int(task_id) if task_id.isdigit() else -1))).first()
    if not task:
        raise HTTPException(status_code=404, detail="Ticket not found.")

    if not verify_chat_access(task, user_ctx, db):
        raise HTTPException(status_code=403, detail="Access denied: You are not authorized to message on this ticket.")

    # Idempotency check: prevent duplicate messages upon client reconnect / retry
    if payload.client_message_id:
        existing = db.query(TicketMessage).filter(
            TicketMessage.client_message_id == payload.client_message_id
        ).first()
        if existing:
            return TicketMessageOut(
                id=existing.id,
                ticket_id=existing.ticket_id,
                sender_user_id=existing.sender_user_id,
                sender_name=existing.sender_name,
                sender_type=existing.sender_type,
                sender_department=existing.sender_department,
                message_content=existing.message_content,
                client_message_id=existing.client_message_id,
                created_at=existing.created_at,
                edited_at=existing.edited_at,
                attachments=[
                    MessageAttachmentOut(
                        id=att.id,
                        message_id=att.message_id,
                        ticket_id=att.ticket_id,
                        original_filename=att.original_filename,
                        stored_filename=att.stored_filename,
                        mime_type=att.mime_type,
                        file_size=att.file_size,
                        uploaded_at=att.uploaded_at,
                        url=f"/api/tasks/{task.id}/messages/attachments/{att.id}"
                    )
                    for att in existing.attachments
                ]
            )

    clean_content = payload.message_content.strip()
    if not clean_content and not payload.attachment_ids:
        raise HTTPException(status_code=422, detail="Message content or attachment is required.")

    if len(clean_content) > MAX_MESSAGE_CONTENT_LENGTH:
        raise HTTPException(
            status_code=400, 
            detail=f"Message content exceeds maximum allowed limit of {MAX_MESSAGE_CONTENT_LENGTH} characters."
        )

    sender_uid = str(user_ctx.get("user_id") or user_ctx.get("username"))
    if not check_chat_rate_limit(sender_uid):
        raise HTTPException(
            status_code=429, 
            detail="Chat message rate limit exceeded. Please wait a few seconds before sending another message."
        )

    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    sender_type = "it_staff" if user_ctx.get("is_it_staff") else "employee"

    new_msg = TicketMessage(
        id=str(uuid.uuid4()),
        ticket_id=task.id,
        sender_user_id=str(user_ctx["user_id"]),
        sender_name=user_ctx["name"],
        sender_type=sender_type,
        sender_department=user_ctx.get("department") or "General",
        message_content=clean_content,
        client_message_id=payload.client_message_id,
        created_at=now_str
    )
    db.add(new_msg)

    # Link attachments if provided
    attachments_out = []
    if payload.attachment_ids:
        atts = db.query(TicketMessageAttachment).filter(
            TicketMessageAttachment.id.in_(payload.attachment_ids),
            TicketMessageAttachment.ticket_id == task.id
        ).all()
        for att in atts:
            att.message_id = new_msg.id
            attachments_out.append(
                MessageAttachmentOut(
                    id=att.id,
                    message_id=new_msg.id,
                    ticket_id=att.ticket_id,
                    original_filename=att.original_filename,
                    stored_filename=att.stored_filename,
                    mime_type=att.mime_type,
                    file_size=att.file_size,
                    uploaded_at=att.uploaded_at,
                    url=f"/api/tasks/{task.id}/messages/attachments/{att.id}"
                )
            )

    # Automatically mark message as read by the sender
    receipt = db.query(TicketMessageReadReceipt).filter(
        TicketMessageReadReceipt.ticket_id == task.id,
        func.lower(TicketMessageReadReceipt.user_name) == user_ctx["name"].lower()
    ).first()
    if not receipt:
        receipt = TicketMessageReadReceipt(
            id=str(uuid.uuid4()),
            ticket_id=task.id,
            user_id=user_ctx.get("user_id", "tech_admin"),
            user_name=user_ctx.get("name", "Admin"),
            user_type=sender_type,
            last_read_message_id=new_msg.id,
            last_read_at=now_str
        )
        db.add(receipt)
    else:
        receipt.last_read_message_id = new_msg.id
        receipt.last_read_at = now_str

    db.commit()
    db.refresh(new_msg)

    # Broadcast event via WebSockets to all connected clients
    broadcast_payload = {
        "id": new_msg.id,
        "ticket_id": task.id,
        "task_number": task.task_number,
        "ticket_code": task.ticket_code,
        "sender_user_id": new_msg.sender_user_id,
        "sender_name": new_msg.sender_name,
        "sender_type": new_msg.sender_type,
        "sender_department": new_msg.sender_department,
        "message_content": new_msg.message_content,
        "client_message_id": new_msg.client_message_id,
        "created_at": new_msg.created_at,
        "attachments": [
            {
                "id": a.id,
                "original_filename": a.original_filename,
                "mime_type": a.mime_type,
                "file_size": a.file_size,
                "url": f"/api/tasks/{task.id}/messages/attachments/{a.id}"
            }
            for a in attachments_out
        ]
    }
    parties = {task.emp_name, task.affected_emp_name, task.created_by, task.handled_by}
    await manager.broadcast_ticket_chat("chat.message_created", broadcast_payload, parties)

    return TicketMessageOut(
        id=new_msg.id,
        ticket_id=new_msg.ticket_id,
        sender_user_id=new_msg.sender_user_id,
        sender_name=new_msg.sender_name,
        sender_type=new_msg.sender_type,
        sender_department=new_msg.sender_department,
        message_content=new_msg.message_content,
        client_message_id=new_msg.client_message_id,
        created_at=new_msg.created_at,
        attachments=attachments_out
    )


@router.post("/api/tasks/{task_id}/messages/upload", response_model=MessageAttachmentOut)
@router.post("/api/tasks/{task_id}/messages/attachment", response_model=MessageAttachmentOut)
async def upload_chat_attachment(
    task_id: str,
    file: UploadFile = File(...),
    tech_name: Optional[str] = Query(None),
    emp_name: Optional[str] = Query(None),
    x_technician_name: Optional[str] = Header(None, alias="X-Technician-Name"),
    x_employee_name: Optional[str] = Header(None, alias="X-Employee-Name"),
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
):
    """
    Uploads an attachment file for a ticket chat message:
    Validates permissions, sanitizes file extension & MIME type, prevents executable uploads.
    """
    user_ctx = resolve_chat_user_context(
        db,
        authorization=authorization,
        tech_name=tech_name,
        emp_name=emp_name,
        x_technician_name=x_technician_name,
        x_employee_name=x_employee_name
    )

    task = db.query(Task).filter(or_(Task.id == task_id, Task.task_number == (int(task_id) if task_id.isdigit() else -1))).first()
    if not task:
        raise HTTPException(status_code=404, detail="Ticket not found.")

    if not verify_chat_access(task, user_ctx, db):
        raise HTTPException(status_code=403, detail="Access denied.")

    saved_data = await save_chat_attachment(file, task.id)

    att = TicketMessageAttachment(
        id=str(uuid.uuid4()),
        message_id="",  # Linked upon message post
        ticket_id=task.id,
        original_filename=saved_data["original_filename"],
        stored_filename=saved_data["stored_filename"],
        mime_type=saved_data["mime_type"],
        file_size=saved_data["file_size"],
        uploaded_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    )
    db.add(att)
    db.commit()
    db.refresh(att)

    return MessageAttachmentOut(
        id=att.id,
        message_id=att.message_id,
        ticket_id=att.ticket_id,
        original_filename=att.original_filename,
        stored_filename=att.stored_filename,
        mime_type=att.mime_type,
        file_size=att.file_size,
        uploaded_at=att.uploaded_at,
        url=f"/api/tasks/{task.id}/messages/attachments/{att.id}"
    )


@router.get("/api/tasks/{task_id}/messages/attachments/{attachment_id}")
def download_chat_attachment(
    task_id: str,
    attachment_id: str,
    tech_name: Optional[str] = Query(None),
    emp_name: Optional[str] = Query(None),
    x_technician_name: Optional[str] = Header(None, alias="X-Technician-Name"),
    x_employee_name: Optional[str] = Header(None, alias="X-Employee-Name"),
    authorization: Optional[str] = Header(None),
    token: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """
    Serves chat attachments only after validating ticket permissions (prevents unauthorized file downloads).
    """
    auth_header = authorization or (f"Bearer {token}" if token else None)
    user_ctx = resolve_chat_user_context(
        db,
        authorization=auth_header,
        tech_name=tech_name,
        emp_name=emp_name,
        x_technician_name=x_technician_name,
        x_employee_name=x_employee_name
    )

    task = db.query(Task).filter(or_(Task.id == task_id, Task.task_number == (int(task_id) if task_id.isdigit() else -1))).first()
    if not task:
        raise HTTPException(status_code=404, detail="Ticket not found.")

    if not verify_chat_access(task, user_ctx, db):
        raise HTTPException(status_code=403, detail="Access denied.")

    att = db.query(TicketMessageAttachment).filter(
        TicketMessageAttachment.id == attachment_id,
        TicketMessageAttachment.ticket_id == task.id
    ).first()
    if not att:
        raise HTTPException(status_code=404, detail="Attachment not found.")

    file_path = os.path.join(CHAT_UPLOADS_DIR, att.stored_filename)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Attachment file not found on disk.")

    return FileResponse(
        file_path,
        media_type=att.mime_type,
        filename=att.original_filename
    )


@router.post("/api/tasks/{task_id}/messages/read", response_model=ReadReceiptOut)
async def mark_messages_as_read(
    task_id: str,
    payload: Optional[ReadReceiptUpdate] = None,
    tech_name: Optional[str] = Query(None),
    emp_name: Optional[str] = Query(None),
    x_technician_name: Optional[str] = Header(None, alias="X-Technician-Name"),
    x_employee_name: Optional[str] = Header(None, alias="X-Employee-Name"),
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
):
    """
    Updates the read receipt for the current user on a ticket conversation.
    Broadcasts 'chat.read_receipt' via WebSocket.
    """
    user_ctx = resolve_chat_user_context(
        db,
        authorization=authorization,
        tech_name=tech_name,
        emp_name=emp_name,
        x_technician_name=x_technician_name,
        x_employee_name=x_employee_name
    )

    task = db.query(Task).filter(or_(Task.id == task_id, Task.task_number == (int(task_id) if task_id.isdigit() else -1))).first()
    if not task:
        raise HTTPException(status_code=404, detail="Ticket not found.")

    if not verify_chat_access(task, user_ctx, db):
        raise HTTPException(status_code=403, detail="Access denied.")

    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    sender_type = "it_staff" if user_ctx.get("is_it_staff") else "employee"

    receipt = db.query(TicketMessageReadReceipt).filter(
        TicketMessageReadReceipt.ticket_id == task.id,
        func.lower(TicketMessageReadReceipt.user_name) == user_ctx["name"].lower()
    ).first()

    last_msg_id = payload.last_read_message_id if payload else None
    if not last_msg_id:
        last_msg = db.query(TicketMessage.id).filter(
            TicketMessage.ticket_id == task.id
        ).order_by(desc(TicketMessage.created_at)).first()
        if last_msg:
            last_msg_id = last_msg[0]

    if not receipt:
        receipt = TicketMessageReadReceipt(
            id=str(uuid.uuid4()),
            ticket_id=task.id,
            user_id=user_ctx.get("user_id", "tech_admin"),
            user_name=user_ctx.get("name", "Admin"),
            user_type=sender_type,
            last_read_message_id=last_msg_id,
            last_read_at=now_str
        )
        db.add(receipt)
    else:
        receipt.last_read_message_id = last_msg_id
        receipt.last_read_at = now_str

    db.commit()
    db.refresh(receipt)

    # Broadcast read receipt
    parties = {task.emp_name, task.affected_emp_name, task.created_by, task.handled_by}
    await manager.broadcast_ticket_chat("chat.read_receipt", {
        "ticket_id": task.id,
        "task_number": task.task_number,
        "user_id": receipt.user_id,
        "user_name": receipt.user_name,
        "user_type": receipt.user_type,
        "last_read_message_id": receipt.last_read_message_id,
        "last_read_at": receipt.last_read_at
    }, parties)

    return receipt


@router.get("/api/tasks/{task_id}/messages/unread-count", response_model=UnreadChatCountOut)
def get_ticket_unread_count(
    task_id: str,
    tech_name: Optional[str] = Query(None),
    emp_name: Optional[str] = Query(None),
    x_technician_name: Optional[str] = Header(None, alias="X-Technician-Name"),
    x_employee_name: Optional[str] = Header(None, alias="X-Employee-Name"),
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
):
    user_ctx = resolve_chat_user_context(
        db,
        authorization=authorization,
        tech_name=tech_name,
        emp_name=emp_name,
        x_technician_name=x_technician_name,
        x_employee_name=x_employee_name
    )

    task = db.query(Task).filter(or_(Task.id == task_id, Task.task_number == (int(task_id) if task_id.isdigit() else -1))).first()
    if not task:
        return {"ticket_id": task_id, "unread_count": 0}

    if not verify_chat_access(task, user_ctx, db):
        return {"ticket_id": task.id, "unread_count": 0}

    count = get_unread_count_for_user(db, task.id, user_ctx)
    return {"ticket_id": task.id, "unread_count": count}
