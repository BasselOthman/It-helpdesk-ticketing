import os
import json
from typing import List, Optional, Dict, Any

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from ..database import get_db, SessionLocal, engine
from ..schemas import BackupOut, RestoreRequest
from ..backup_service import (
    perform_database_backup,
    restore_database_backup,
    sanitize_backup_filename,
    BACKUP_DIR
)
from ..core.security import get_current_admin_user, log_security_event
from ..core.websocket_manager import manager

router = APIRouter(tags=["backups"])

# ----------------- BACKUPS & RESTORATION (POSTGRESQL & EXCEL) -----------------

@router.get("/api/backups", response_model=List[BackupOut])
def get_backups(
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    """Admin-only: Retrieve list of encrypted database backups."""
    meta_path = os.path.join(BACKUP_DIR, "backups_manifest.json")
    if os.path.exists(meta_path):
        try:
            with open(meta_path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return []
    return []


@router.post("/api/backups/create", response_model=BackupOut)
async def create_manual_backup(
    request: Request,
    note: Optional[str] = "Manual Backup",
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    """Admin-only: Create an AES-256 encrypted database backup."""
    record = perform_database_backup(is_auto_5pm=False, note=note)
    log_security_event(
        db, "BACKUP_CREATED", "Medium",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        details=f"Admin created manual backup: {record.get('filename')} (encrypted AES-256)",
        ip_address=request.client.host if request.client else None
    )
    await manager.broadcast("backup.created", record)
    return record


@router.post("/api/backups/restore")
async def restore_from_backup_endpoint(
    req: RestoreRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    """Admin-only: Decrypt, verify, and restore database from backup."""
    safe_fn = sanitize_backup_filename(req.filename)
    
    # Close open session and dispose connection pool so PostgreSQL DROP TABLE does not block
    db.close()
    from ..database import engine
    engine.dispose()

    result = restore_database_backup(safe_fn)

    # Open fresh session for security audit logging
    audit_db = SessionLocal()
    try:
        log_security_event(
            audit_db, "BACKUP_RESTORED", "Critical",
            user_id=current_user.get("user_id"),
            username=current_user.get("username"),
            details=f"Admin restored database from {safe_fn}: {result.get('status', 'success')}",
            ip_address=request.client.host if request.client else None
        )
    finally:
        audit_db.close()

    await manager.broadcast("tasks.restored", {"filename": safe_fn})
    return {"status": "success", "message": f"Successfully restored tasks from {safe_fn}"}


@router.get("/api/backups/download/{filename}")
def download_backup_file(
    filename: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    """Admin-only: Download an encrypted backup file."""
    safe_fn = sanitize_backup_filename(filename)
    file_path = os.path.join(BACKUP_DIR, safe_fn)
    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Backup file not found")

    log_security_event(
        db, "BACKUP_DOWNLOADED", "Medium",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        details=f"Admin downloaded backup {safe_fn}",
        ip_address=request.client.host if request.client else None
    )
    return FileResponse(file_path, filename=safe_fn)


# ----------------- SECURITY AUDIT LOGS ENDPOINT -----------------
