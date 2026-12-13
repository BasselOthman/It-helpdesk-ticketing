import uuid
from datetime import datetime
from typing import List, Dict, Any

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session
from sqlalchemy import desc, func

from ..database import get_db
from ..models import AuthorizedDevice, Employee
from ..schemas import (
    AuthorizedDeviceCreate,
    AuthorizedDeviceOut,
    DeviceVerifyRequest,
    DeviceVerifyResponse
)
from ..auth import hash_password
from ..core.security import (
    normalize_mac_address,
    is_mac_equivalent,
    is_hostname_equivalent,
    log_security_event,
    get_current_admin_user
)
from ..core.websocket_manager import manager

router = APIRouter(tags=["authorized-devices"])

# ----------------- AUTHORIZED IT DEVICES & WORKSTATION ACCESS CONTROL -----------------

@router.get("/api/authorized-devices", response_model=List[AuthorizedDeviceOut])
def get_authorized_devices(
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    return db.query(AuthorizedDevice).order_by(desc(AuthorizedDevice.created_at)).all()


@router.post("/api/authorized-devices", response_model=AuthorizedDeviceOut)
async def register_authorized_device(
    req: AuthorizedDeviceCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    dev_name = (req.device_name or "").strip()
    mac_addr = normalize_mac_address(req.mac_address)
    assigned_tech = (req.assigned_technician or "").strip()
    notes = (req.notes or "").strip()

    if not dev_name and not mac_addr:
        raise HTTPException(status_code=400, detail="Must provide at least Device Name (Hostname) or MAC Address.")

    existing_by_mac = db.query(AuthorizedDevice).filter(AuthorizedDevice.mac_address == mac_addr).first() if mac_addr else None
    existing_by_host = db.query(AuthorizedDevice).filter(func.lower(AuthorizedDevice.device_name) == dev_name.lower()).first() if dev_name else None
    device = existing_by_mac or existing_by_host

    if device:
        if dev_name:
            device.device_name = dev_name
        if mac_addr:
            device.mac_address = mac_addr
        if assigned_tech:
            device.assigned_technician = assigned_tech
        if notes:
            device.notes = notes
        device.is_authorized = True
    else:
        device = AuthorizedDevice(
            id=str(uuid.uuid4()),
            device_name=dev_name or None,
            mac_address=mac_addr or None,
            assigned_technician=assigned_tech or None,
            notes=notes or None,
            is_authorized=True,
            created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        )
        db.add(device)

    # Sync technician to Employee table
    if assigned_tech:
        emp = db.query(Employee).filter(func.lower(Employee.name) == assigned_tech.lower()).first()
        if not emp:
            initials = "".join([part[0].upper() for part in assigned_tech.split() if part])[:2] or "IT"
            emp = Employee(
                id=str(uuid.uuid4()),
                name=assigned_tech,
                role="IT Support Specialist",
                department="IT Department",
                avatar_initials=initials,
                mac_address=mac_addr,
                password_hash=hash_password("ITSupport2026!"),
                is_active=True,
                created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            )
            db.add(emp)
        elif mac_addr and not emp.mac_address:
            emp.mac_address = mac_addr

    db.commit()
    db.refresh(device)

    log_security_event(
        db, "DEVICE_AUTHORIZED", "Medium",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        resource_type="authorized_device",
        resource_id=device.id,
        action="authorize_device",
        details=f"Admin authorized device: Hostname='{device.device_name}', MAC='{device.mac_address}' for '{assigned_tech or 'Unassigned'}'",
        ip_address=request.client.host if request.client else None
    )

    await manager.broadcast("authorized_devices.updated", {
        "action": "added",
        "device_id": device.id,
        "device_name": device.device_name,
        "mac_address": device.mac_address
    })

    return device


@router.delete("/api/authorized-devices/{device_id}")
async def remove_authorized_device(
    device_id: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    device = db.query(AuthorizedDevice).filter(AuthorizedDevice.id == device_id).first()
    if not device:
        raise HTTPException(status_code=404, detail="Device not found")

    dev_name = device.device_name or "Unknown"
    dev_mac = device.mac_address or "Unknown"
    dev_tech = device.assigned_technician

    if dev_tech and dev_tech.lower() == "admin":
        raise HTTPException(
            status_code=403,
            detail="Cannot remove the Primary IT Administrator device (Admin)."
        )

    if dev_tech and dev_tech != "Admin":
        tech_emp = db.query(Employee).filter(Employee.name == dev_tech).first()
        if tech_emp:
            db.delete(tech_emp)
            db.commit()
            await manager.broadcast("employees.updated", {
                "action": "removed",
                "employee_name": dev_tech
            })

    db.delete(device)
    db.commit()

    log_security_event(
        db, "DEVICE_REVOKED", "High",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        resource_type="authorized_device",
        resource_id=device_id,
        action="revoke_device",
        details=f"Admin revoked authorized IT device: Hostname='{dev_name}', MAC='{dev_mac}'",
        ip_address=request.client.host if request.client else None
    )

    await manager.broadcast("authorized_devices.updated", {
        "action": "removed",
        "device_id": device_id
    })

    return {"status": "success", "message": f"Device '{dev_name}' successfully removed."}


@router.post("/api/authorized-devices/verify", response_model=DeviceVerifyResponse)
def verify_device_access(payload: DeviceVerifyRequest, request: Request, db: Session = Depends(get_db)):
    active_devices = db.query(AuthorizedDevice).filter(AuthorizedDevice.is_authorized == True).all()

    if len(active_devices) == 0:
        return DeviceVerifyResponse(
            is_authorized=True,
            status="bootstrap",
            matched_by="bootstrap",
            message="Bootstrap Mode: No authorized devices registered yet. Access granted for initial configuration."
        )

    req_host = (payload.hostname or "").strip()
    req_mac = (payload.mac_address or "").strip()
    client_ip = request.client.host if request.client else None

    # Check registered devices by MAC address
    if req_mac:
        for d in active_devices:
            if is_mac_equivalent(d.mac_address, req_mac):
                d.last_seen_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                db.commit()
                return DeviceVerifyResponse(
                    is_authorized=True,
                    status="authorized",
                    matched_by="mac_address",
                    message="Workstation authorized via hardware MAC address.",
                    device=d
                )

    # Check registered devices by Hostname
    if req_host:
        for d in active_devices:
            if is_hostname_equivalent(d.device_name, req_host):
                d.last_seen_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
                db.commit()
                return DeviceVerifyResponse(
                    is_authorized=True,
                    status="authorized",
                    matched_by="device_name",
                    message="Workstation authorized via Device Name (Hostname).",
                    device=d
                )

    # Workstation verification failed
    log_security_event(
        db, "WORKSTATION_VERIFICATION_FAILED", "Medium",
        workstation=req_host or req_mac or "Unknown",
        details=f"Unrecognized device attempted IT Desk workstation access: Hostname='{req_host}', MAC='{req_mac}'",
        ip_address=client_ip
    )

    return DeviceVerifyResponse(
        is_authorized=False,
        status="unauthorized",
        matched_by=None,
        message="Access Restricted: This computer is not authorized to access IT Desk."
    )
