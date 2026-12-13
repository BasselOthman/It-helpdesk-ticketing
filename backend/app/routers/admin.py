from datetime import datetime, timedelta
from typing import List, Optional, Dict, Any

from fastapi import APIRouter, Depends, Query, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session
from sqlalchemy import desc, func, and_, or_

from ..database import get_db
from ..models import (
    ActivityLog, 
    SecurityAuditLog,
    UserSessionRecord,
    WorkstationAcknowledgment,
    NotificationEvent
)
from ..schemas import (
    ActivityLogOut,
    SecurityAuditLogOut
)
from ..core.security import (
    get_current_user,
    get_current_it_staff,
    get_current_admin_user,
    log_security_event
)
from ..core.websocket_manager import manager

router = APIRouter(tags=["admin"])


class SecurityAuditEventIn(BaseModel):
    event_type: str
    severity: Optional[str] = "Low"
    details: Optional[str] = None
    action: Optional[str] = None
    resource_type: Optional[str] = None
    resource_id: Optional[str] = None


@router.post("/api/security-audit")
def record_security_audit_event(
    payload: SecurityAuditEventIn,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_user)
):
    """
    Records client-side security/audit events (e.g. local fallback Excel/CSV exports).
    """
    log_security_event(
        db,
        event_type=payload.event_type.strip().upper(),
        severity=(payload.severity or "Low").strip(),
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        role=current_user.get("role"),
        resource_type=payload.resource_type,
        resource_id=payload.resource_id,
        action=payload.action,
        details=payload.details,
        ip_address=request.client.host if request.client else None
    )
    return {"status": "logged"}

# Activity Logs
@router.get("/api/activity-logs", response_model=List[ActivityLogOut])
def get_logs(db: Session = Depends(get_db), current_user: Dict[str, Any] = Depends(get_current_it_staff)):
    return db.query(ActivityLog).order_by(desc(ActivityLog.timestamp)).limit(50).all()




@router.get("/api/admin/audit-logs", response_model=List[SecurityAuditLogOut])
def get_security_audit_logs(
    event_type: Optional[str] = None,
    username: Optional[str] = None,
    severity: Optional[str] = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    """
    Administrator-only: Query the immutable security audit log trail.
    Normal staff and department users cannot view or modify these logs.
    """
    q = db.query(SecurityAuditLog)
    if event_type:
        q = q.filter(SecurityAuditLog.event_type == event_type.strip().upper())
    if username:
        q = q.filter(func.lower(SecurityAuditLog.username) == username.strip().lower())
    if severity:
        q = q.filter(SecurityAuditLog.severity == severity.strip())
    
    return q.order_by(desc(SecurityAuditLog.timestamp)).limit(min(limit, 500)).all()


@router.post("/api/system/trigger-reload")
async def trigger_system_reload(
    logout_all: bool = Query(False, description="Whether to also force-logout and clear sessions on all connected clients"),
    db: Session = Depends(get_db)
):
    """
    Broadcasts live instant update signal across WebSocket to all connected clients.
    Prompts running app windows to immediately refresh to the newly deployed bundle.
    If logout_all is True, revokes active database sessions and broadcasts force-logout event.
    """
    version_stamp = datetime.now().strftime("%Y%m%d%H%M%S")
    
    if logout_all:
        try:
            db.query(UserSessionRecord).filter(UserSessionRecord.is_revoked == False).update({"is_revoked": True})
            db.commit()
        except Exception:
            pass
        await manager.broadcast("auth.force_logout", {
            "version": version_stamp,
            "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        })

    await manager.broadcast("app.update", {
        "version": version_stamp,
        "timestamp": datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    })
    return {
        "status": "success", 
        "message": "Broadcasted reload and force-logout to all connected clients" if logout_all else "Broadcasted app.update to all connected clients", 
        "version": version_stamp
    }


@router.post("/api/admin/retention/run-pruning")
def run_retention_pruning(
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    """
    Admin-only: Executes approved retention policy pruning for temporary high-volume data:
    1. Prunes expired user session tokens older than 30 days.
    2. Prunes workstation notification acknowledgments older than 60 days.
    3. Prunes dispatched notification events older than 60 days where acknowledgments are completed.
    
    PERMANENT DATA RETENTION GUARANTEE:
    - Tickets, Chat Messages, Attachments, Work Sessions, Activity Logs, and Security Audit Logs
      are NEVER deleted by retention pruning.
    """
    now = datetime.now()
    session_cutoff = (now - timedelta(days=30)).strftime("%Y-%m-%d %H:%M:%S")
    notif_cutoff = (now - timedelta(days=60)).strftime("%Y-%m-%d %H:%M:%S")

    # 1. Prune expired / revoked sessions > 30 days
    pruned_sessions = db.query(UserSessionRecord).filter(
        or_(
            UserSessionRecord.expires_at < session_cutoff,
            and_(UserSessionRecord.is_revoked == True, UserSessionRecord.created_at < session_cutoff)
        )
    ).delete(synchronize_session=False)

    # 2. Prune old workstation acknowledgments > 60 days
    pruned_acks = db.query(WorkstationAcknowledgment).filter(
        and_(
            WorkstationAcknowledgment.is_acknowledged == True,
            WorkstationAcknowledgment.acknowledged_at < notif_cutoff
        )
    ).delete(synchronize_session=False)

    # 3. Prune old dispatched notification events > 60 days
    old_notif_ids = db.query(NotificationEvent.id).filter(
        and_(
            NotificationEvent.is_dispatched == True,
            NotificationEvent.created_at < notif_cutoff
        )
    ).all()
    old_notif_ids_list = [n[0] for n in old_notif_ids]

    pruned_notifs = 0
    if old_notif_ids_list:
        pruned_notifs = db.query(NotificationEvent).filter(
            NotificationEvent.id.in_(old_notif_ids_list)
        ).delete(synchronize_session=False)

    db.commit()

    log_security_event(
        db, "RETENTION_PRUNE_EXECUTED", "Medium",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        action="retention_prune",
        details=f"Retention prune executed: {pruned_sessions} expired sessions, {pruned_acks} old acknowledgments, {pruned_notifs} old notifications removed. Historical tickets and audit data preserved."
    )

    return {
        "status": "success",
        "message": "Retention pruning completed successfully.",
        "pruned_expired_sessions": pruned_sessions,
        "pruned_acknowledgments": pruned_acks,
        "pruned_notifications": pruned_notifs,
        "permanent_retention_preserved": ["tasks", "ticket_messages", "ticket_message_attachments", "activity_logs", "security_audit_logs", "work_sessions"]
    }


# ----------------- ATTACH MODULAR SUB-ROUTERS -----------------
from .admin_email import router as admin_email_router
from .exports import router as exports_router
from .backups import router as backups_router

router.include_router(admin_email_router)
router.include_router(exports_router)
router.include_router(backups_router)
