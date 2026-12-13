import os
import time
import mimetypes
import secrets
from collections import defaultdict
from datetime import datetime
from typing import List, Optional, Tuple, Dict, Any

from fastapi import HTTPException, UploadFile
from sqlalchemy.orm import Session
from sqlalchemy import func, or_

from .models import (
    Task, 
    UserAccount, 
    UserSessionRecord, 
    TicketMessage, 
    TicketMessageReadReceipt
)

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHAT_UPLOADS_DIR = os.path.join(BACKEND_DIR, "uploads", "chat")
os.makedirs(CHAT_UPLOADS_DIR, exist_ok=True)

# Whitelist of strictly permitted file extensions
ALLOWED_EXTENSIONS = {
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp",
    ".pdf", ".docx", ".doc", ".xlsx", ".xls", ".csv",
    ".txt", ".log", ".json", ".xml", ".zip", ".rar", ".7z"
}

# Dangerous executable, script, and markup extensions strictly prohibited
FORBIDDEN_EXTENSIONS = {
    ".exe", ".bat", ".cmd", ".sh", ".vbs", ".ps1", ".msi", 
    ".dll", ".scr", ".com", ".pif", ".jar", ".js", ".vbe", 
    ".wsf", ".html", ".htm", ".svg", ".php", ".asp", ".aspx", 
    ".py", ".reg", ".cgi", ".pl", ".hta", ".cpl"
}

MAX_FILE_SIZE = 20 * 1024 * 1024  # 20 MB limit
MAX_MESSAGE_CONTENT_LENGTH = 4000  # 4,000 characters limit

# Sliding window rate limiter: max 15 messages per 60 seconds per user
_CHAT_RATE_LIMITS: Dict[str, List[float]] = defaultdict(list)
CHAT_MAX_MESSAGES_PER_MINUTE = 15
CHAT_WINDOW_SECONDS = 60

def check_chat_rate_limit(user_id: str) -> bool:
    """
    Enforces chat message rate limiting per authenticated user.
    Returns True if allowed; False if exceeded.
    """
    now = time.time()
    user_timestamps = _CHAT_RATE_LIMITS[user_id]
    _CHAT_RATE_LIMITS[user_id] = [t for t in user_timestamps if now - t < CHAT_WINDOW_SECONDS]
    if len(_CHAT_RATE_LIMITS[user_id]) >= CHAT_MAX_MESSAGES_PER_MINUTE:
        return False
    _CHAT_RATE_LIMITS[user_id].append(now)
    return True


# In-Memory Token Cache with 30s TTL to eliminate connection contention on concurrent reads
_AUTH_CONTEXT_CACHE: Dict[str, Tuple[float, Dict[str, Any]]] = {}
_CACHE_TTL = 30.0

def invalidate_user_context_cache(token: Optional[str] = None):
    if token:
        clean = token.replace("Bearer ", "").strip()
        _AUTH_CONTEXT_CACHE.pop(clean, None)
    else:
        _AUTH_CONTEXT_CACHE.clear()

def get_authenticated_user_context(
    db: Session, 
    token: Optional[str]
) -> Optional[Dict[str, Any]]:
    """
    Validates token and returns authenticated context:
    {
      "user_id": str,
      "username": str,
      "name": str,
      "department": str,
      "role": str,
      "is_admin": bool,
      "is_it_staff": bool
    }
    Strictly checks token revocation, expiration, and user account status.
    """
    if not token:
        return None

    clean_token = token.replace("Bearer ", "").strip()
    now_ts = time.time()
    cached = _AUTH_CONTEXT_CACHE.get(clean_token)
    if cached and (now_ts - cached[0]) < _CACHE_TTL:
        return cached[1]

    session_rec = db.query(UserSessionRecord).filter(
        UserSessionRecord.token == clean_token,
        UserSessionRecord.is_revoked == False
    ).first()

    if not session_rec:
        return None

    try:
        exp_dt = datetime.strptime(session_rec.expires_at, "%Y-%m-%d %H:%M:%S")
        if datetime.now() > exp_dt:
            return None
    except Exception:
        pass

    # Update session activity timestamp
    session_rec.last_activity_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    # Determine if user is IT Personnel
    role_lower = (session_rec.role or "").lower()
    dept_lower = (session_rec.department or "").lower()
    name_lower = (session_rec.employee_name or "").lower()

    is_it_staff = (
        bool(session_rec.is_admin) or
        "it" in dept_lower or
        "administrator" in role_lower or
        "it support" in role_lower or
        "technician" in role_lower
    )

    # Resolve username from UserAccount if available
    user_acc = db.query(UserAccount).filter(func.lower(UserAccount.full_name) == name_lower).first()
    if not user_acc:
        user_acc = db.query(UserAccount).filter(func.lower(UserAccount.username) == name_lower).first()

    # If associated account is deactivated, reject session
    if user_acc and not user_acc.is_active:
        return None

    username_val = user_acc.username if user_acc else name_lower.replace(" ", ".")

    ctx = {
        "user_id": session_rec.id,
        "username": username_val,
        "name": session_rec.employee_name,
        "department": session_rec.department,
        "role": session_rec.role,
        "is_admin": bool(session_rec.is_admin),
        "is_it_staff": is_it_staff
    }
    _AUTH_CONTEXT_CACHE[clean_token] = (now_ts, ctx)
    return ctx


def verify_ticket_access(task: Task, user_ctx: Dict[str, Any]) -> bool:
    """
    Enforces Role-Based Access Control (RBAC) and privacy isolation:
    - IT personnel and administrators can access tickets to handle support.
    - Regular employees can ONLY access tickets where they are the sender, recipient, or creator.
    - Department-wide access is strictly excluded to keep conversations private.
    """
    if not user_ctx:
        return False

    if user_ctx.get("is_it_staff") or user_ctx.get("is_admin"):
        return True

    user_name = (user_ctx.get("name") or "").strip().lower()
    username = (user_ctx.get("username") or "").strip().lower()
    emp_name = (task.emp_name or "").strip().lower()
    affected_name = (task.affected_emp_name or "").strip().lower()
    created_by = (task.created_by or "").strip().lower()

    # Private match: only the specific employee involved in this ticket
    return (
        user_name == emp_name or 
        user_name == affected_name or 
        user_name == created_by or
        (bool(username) and (username == emp_name or username == created_by))
    )


def verify_chat_access(task: Task, user_ctx: Dict[str, Any], db: Optional[Session] = None) -> bool:
    """
    Enforces strict Role-Based Access Control (RBAC) specifically for ticket chats:
    - Only administrators (is_admin=True) have access to ALL chats across the entire system.
    - Non-admin IT specialists can ONLY access chats for tickets assigned to / handled by them,
      or where they participated in the conversation.
    - Regular employees can ONLY access chats for tickets where they are the reporter, affected person, or creator.
    - All other staff members and specialists are strictly forbidden from viewing or messaging in the chat.
    """
    if not user_ctx:
        return False

    if user_ctx.get("is_admin"):
        return True

    user_name = (user_ctx.get("name") or "").strip().lower()
    username = (user_ctx.get("username") or "").strip().lower()
    emp_name = (task.emp_name or "").strip().lower()
    affected_name = (task.affected_emp_name or "").strip().lower()
    created_by = (task.created_by or "").strip().lower()
    handled_by = (task.handled_by or "").strip().lower()

    # Direct party match: assigned specialist, reporter, affected employee, or creator
    if (
        (user_name and user_name in (emp_name, affected_name, created_by, handled_by)) or
        (username and username in (emp_name, created_by, handled_by))
    ):
        return True

    # Check if this user previously sent a message in this ticket
    if db is not None:
        user_id = user_ctx.get("user_id")
        has_msg = db.query(TicketMessage.id).filter(
            TicketMessage.ticket_id == task.id,
            or_(
                func.lower(TicketMessage.sender_name) == user_name,
                func.lower(TicketMessage.sender_name) == username,
                TicketMessage.sender_user_id == user_id
            )
        ).first()
        if has_msg:
            return True

    return False


async def save_chat_attachment(
    file: UploadFile, 
    ticket_id: str
) -> Dict[str, Any]:
    """
    Validates and securely stores an attachment for a ticket chat message:
    - Size validation (<= 20MB)
    - Strict extension whitelist (rejects executables, scripts, html, svg)
    - Secret randomized filename to prevent directory traversal
    """
    contents = await file.read()
    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(status_code=413, detail="Attachment exceeds maximum allowed 20 MB size limit.")

    orig_filename = os.path.basename(file.filename or "attachment.bin")
    ext = os.path.splitext(orig_filename)[1].lower() if orig_filename else ""

    if ext in FORBIDDEN_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Executable, script, or markup file uploads are strictly prohibited.")
    if ext and ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"File extension '{ext}' is not supported.")

    guessed_mime, _ = mimetypes.guess_type(orig_filename)
    mime_type = file.content_type or guessed_mime or "application/octet-stream"

    # Save with random secret token filename to prevent directory traversal
    stored_name = f"{secrets.token_hex(16)}_{secrets.token_hex(4)}{ext}"
    dest_path = os.path.join(CHAT_UPLOADS_DIR, stored_name)

    with open(dest_path, "wb") as f:
        f.write(contents)

    return {
        "original_filename": orig_filename,
        "stored_filename": stored_name,
        "mime_type": mime_type,
        "file_size": len(contents)
    }


def get_unread_count_for_user(
    db: Session, 
    ticket_id: str, 
    user_ctx: Dict[str, Any]
) -> int:
    """
    Calculates unread message count for this user on a ticket.
    - If user is employee: counts unread messages sent by IT.
    - If user is IT: counts unread messages sent by employees.
    """
    user_name = user_ctx.get("name", "").strip()
    is_it = user_ctx.get("is_it_staff", False)
    target_sender_type = "employee" if is_it else "it_staff"

    # Fetch last read timestamp for this user
    receipt = db.query(TicketMessageReadReceipt).filter(
        TicketMessageReadReceipt.ticket_id == ticket_id,
        func.lower(TicketMessageReadReceipt.user_name) == user_name.lower()
    ).first()

    last_read_time = receipt.last_read_at if receipt else "1970-01-01 00:00:00"

    unread = db.query(TicketMessage).filter(
        TicketMessage.ticket_id == ticket_id,
        TicketMessage.sender_type == target_sender_type,
        TicketMessage.created_at > last_read_time
    ).count()

    return unread
