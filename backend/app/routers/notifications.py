import uuid
import socket
import platform
import getpass
from datetime import datetime
from typing import List, Optional, Dict, Any

from fastapi import APIRouter, Depends, HTTPException, Header, Query, Request
from sqlalchemy.orm import Session
from sqlalchemy import desc, func

from ..database import get_db
from ..models import (
    Task, 
    NotificationEvent, 
    WorkstationAcknowledgment, 
    WorkstationRegistry
)
from ..schemas import (
    NotificationOut,
    NotificationAcknowledgeRequest,
    WorkstationRegisterRequest
)
from ..core.security import (
    is_workstation_authorized_or_it,
    get_current_it_staff
)
from ..core.websocket_manager import manager

router = APIRouter(tags=["notifications"])


@router.get("/api/notifications", response_model=List[NotificationOut])
def get_notifications(
    request: Request,
    workstation_id: Optional[str] = None,
    limit: int = 50,
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
):
    """
    Retrieves recent notifications.
    Enforces authorized IT workstation or IT staff credential verification.
    """
    client_ip = request.client.host if request.client else None
    if not is_workstation_authorized_or_it(db, workstation_id, authorization, client_ip):
        raise HTTPException(status_code=403, detail="Access restricted: Workstation is not authorized to receive IT notifications.")

    events = db.query(NotificationEvent).order_by(desc(NotificationEvent.created_at)).limit(limit).all()
    
    acks_map = {}
    if workstation_id:
        acks = db.query(WorkstationAcknowledgment).filter(
            WorkstationAcknowledgment.workstation_id == workstation_id
        ).all()
        acks_map = {a.notification_id: a for a in acks}

    results = []
    for ev in events:
        ack = acks_map.get(ev.id)
        results.append(NotificationOut(
            id=ev.id,
            task_id=ev.task_id,
            task_number=ev.task_number,
            ticket_code=ev.ticket_code,
            asset_id=ev.asset_id,
            event_type=ev.event_type,
            title=ev.title,
            description=ev.description,
            emp_name=ev.emp_name,
            department=ev.department,
            device_type=ev.device_type,
            device_name=ev.device_name,
            priority=ev.priority,
            source=ev.source,
            created_at=ev.created_at,
            is_acknowledged=ack.is_acknowledged if ack else False,
            acknowledged_at=ack.acknowledged_at if ack else None,
            acknowledged_by=ack.acknowledged_by if ack else None
        ))
    return results


@router.get("/api/notifications/pending", response_model=List[NotificationOut])
def get_pending_notifications(
    request: Request,
    workstation_id: str = Query(..., description="Unique workstation identifier for this IT computer"),
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
):
    """
    Retrieves all notifications that have NOT been acknowledged by this specific workstation.
    Enforces IT workstation verification.
    """
    client_ip = request.client.host if request.client else None
    if not is_workstation_authorized_or_it(db, workstation_id, authorization, client_ip):
        raise HTTPException(status_code=403, detail="Access restricted: Workstation is not authorized to receive IT notifications.")

    acknowledged_ids = [
        r[0] for r in db.query(WorkstationAcknowledgment.notification_id).filter(
            WorkstationAcknowledgment.workstation_id == workstation_id,
            WorkstationAcknowledgment.is_acknowledged == True
        ).all()
    ]

    query = db.query(NotificationEvent)
    completed_task_ids = [
        r[0] for r in db.query(Task.id).filter(Task.status == "Completed").all()
    ]
    if completed_task_ids:
        query = query.filter(~NotificationEvent.task_id.in_(completed_task_ids))

    if acknowledged_ids:
        query = query.filter(~NotificationEvent.id.in_(acknowledged_ids))

    pending_events = query.order_by(desc(NotificationEvent.created_at)).limit(50).all()

    return [
        NotificationOut(
            id=ev.id,
            task_id=ev.task_id,
            task_number=ev.task_number,
            ticket_code=ev.ticket_code,
            asset_id=ev.asset_id,
            event_type=ev.event_type,
            title=ev.title,
            description=ev.description,
            emp_name=ev.emp_name,
            department=ev.department,
            device_type=ev.device_type,
            device_name=ev.device_name,
            priority=ev.priority,
            source=ev.source,
            created_at=ev.created_at,
            is_acknowledged=False
        ) for ev in pending_events
    ]


@router.get("/api/notifications/unread-count")
def get_unread_count(
    request: Request,
    workstation_id: str = Query(..., description="Workstation identifier"),
    authorization: Optional[str] = Header(None),
    db: Session = Depends(get_db)
):
    client_ip = request.client.host if request.client else None
    if not is_workstation_authorized_or_it(db, workstation_id, authorization, client_ip):
        raise HTTPException(status_code=403, detail="Access restricted: Workstation is not authorized to receive IT notifications.")

    acknowledged_ids = [
        r[0] for r in db.query(WorkstationAcknowledgment.notification_id).filter(
            WorkstationAcknowledgment.workstation_id == workstation_id,
            WorkstationAcknowledgment.is_acknowledged == True
        ).all()
    ]

    query = db.query(func.count(NotificationEvent.id))
    completed_task_ids = [
        r[0] for r in db.query(Task.id).filter(Task.status == "Completed").all()
    ]
    if completed_task_ids:
        query = query.filter(~NotificationEvent.task_id.in_(completed_task_ids))

    if acknowledged_ids:
        query = query.filter(~NotificationEvent.id.in_(acknowledged_ids))

    count = query.scalar() or 0
    return {"workstation_id": workstation_id, "unread_count": count}


@router.post("/api/notifications/{notification_id}/acknowledge")
async def acknowledge_notification(
    notification_id: str,
    payload: NotificationAcknowledgeRequest,
    db: Session = Depends(get_db)
):
    """
    Acknowledges a notification specifically for this workstation.
    Does NOT dismiss notifications on other IT computers!
    Does NOT change ticket status!
    """
    notif = db.query(NotificationEvent).filter(NotificationEvent.id == notification_id).first()
    if not notif:
        raise HTTPException(status_code=404, detail="Notification event not found")

    ack = db.query(WorkstationAcknowledgment).filter(
        WorkstationAcknowledgment.notification_id == notification_id,
        WorkstationAcknowledgment.workstation_id == payload.workstation_id
    ).first()

    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    if not ack:
        ack = WorkstationAcknowledgment(
            id=str(uuid.uuid4()),
            workstation_id=payload.workstation_id,
            notification_id=notification_id,
            task_id=notif.task_id,
            task_number=notif.task_number,
            is_acknowledged=True,
            acknowledged_at=now_str,
            acknowledged_by=payload.acknowledged_by or "IT Staff"
        )
        db.add(ack)
    else:
        ack.is_acknowledged = True
        ack.acknowledged_at = now_str
        ack.acknowledged_by = payload.acknowledged_by or ack.acknowledged_by

    db.commit()

    await manager.broadcast("notification.acknowledged", {
        "notification_id": notification_id,
        "workstation_id": payload.workstation_id,
        "task_number": notif.task_number,
        "task_id": notif.task_id
    })

    return {
        "status": "success",
        "notification_id": notification_id,
        "workstation_id": payload.workstation_id,
        "is_acknowledged": True
    }


@router.post("/api/workstation/register")
def register_workstation(req: WorkstationRegisterRequest, db: Session = Depends(get_db)):
    ws = db.query(WorkstationRegistry).filter(WorkstationRegistry.workstation_id == req.workstation_id).first()
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    if not ws:
        ws = WorkstationRegistry(
            workstation_id=req.workstation_id,
            hostname=req.hostname,
            ip_address=req.ip_address,
            mac_address=req.mac_address,
            assigned_tech=req.assigned_tech,
            last_seen_at=now_str
        )
        db.add(ws)
    else:
        ws.hostname = req.hostname
        ws.ip_address = req.ip_address or ws.ip_address
        ws.mac_address = req.mac_address or ws.mac_address
        ws.assigned_tech = req.assigned_tech or ws.assigned_tech
        ws.last_seen_at = now_str
    db.commit()
    return {"status": "registered", "workstation_id": req.workstation_id}


@router.get("/api/workstation/info")
def get_workstation_info(current_user: Dict[str, Any] = Depends(get_current_it_staff)):
    mac = ':'.join(['{:02X}'.format((uuid.getnode() >> elements) & 0xff) for elements in range(0, 2*6, 2)][::-1])
    hostname = socket.gethostname()
    os_name = f"{platform.system()} {platform.release()}"
    username = getpass.getuser()
    
    ip_addr = "127.0.0.1"
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip_addr = s.getsockname()[0]
        s.close()
    except Exception:
        pass
        
    return {
        "hostname": hostname,
        "os": os_name,
        "ipAddress": ip_addr,
        "macAddress": mac,
        "username": username
    }
