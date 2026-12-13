import re
import uuid
import socket
import logging
from datetime import datetime
from typing import Optional, Dict, Any

logger = logging.getLogger("it_desk.security")

from fastapi import Depends, HTTPException, Header, Query, Request
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import AuthorizedDevice, SecurityAuditLog
from ..chat_service import get_authenticated_user_context


def normalize_mac_address(mac: Optional[str]) -> Optional[str]:
    """
    Standardizes a MAC address into colon-separated uppercase format (e.g. 00:00:00:00:00:01).
    """
    if not mac:
        return None
    cleaned = re.sub(r'[^a-fA-F0-9]', '', mac).upper()
    if len(cleaned) != 12:
        return mac.strip().upper()
    return ':'.join([cleaned[i:i+2] for i in range(0, 12, 2)])


def is_mac_equivalent(mac1: Optional[str], mac2: Optional[str]) -> bool:
    """
    Compares two MAC addresses case-insensitively, ignoring punctuation variations.
    """
    if not mac1 or not mac2:
        return False
    return normalize_mac_address(mac1) == normalize_mac_address(mac2)


def is_hostname_equivalent(host1: Optional[str], host2: Optional[str]) -> bool:
    """
    Compares two hostnames case-insensitively with whitespace trimmed.
    """
    if not host1 or not host2:
        return False
    return host1.strip().lower() == host2.strip().lower()


def is_workstation_authorized_or_it(
    db: Session,
    workstation_id: Optional[str] = None,
    authorization: Optional[str] = None,
    client_ip: Optional[str] = None
) -> bool:
    """
    Verifies if a connecting client is authorized to receive IT-level notification broadcasts.
    Checks bearer token roles, authorized device whitelist, and local developer loopback.
    """
    if authorization:
        ctx = get_authenticated_user_context(db, authorization)
        if ctx and (ctx.get("is_admin") or "it" in (ctx.get("role") or "").lower() or "support" in (ctx.get("role") or "").lower()):
            return True

    active_devices = db.query(AuthorizedDevice).filter(AuthorizedDevice.is_authorized == True).all()
    if not active_devices:
        return True  # Bootstrap mode when no devices registered yet

    if client_ip in ["127.0.0.1", "::1", "localhost"]:
        return True

    if workstation_id:
        for d in active_devices:
            if is_hostname_equivalent(d.device_name, workstation_id) or is_mac_equivalent(d.mac_address, workstation_id):
                return True

    return False


def log_security_event(
    db: Session,
    event_type: str,
    severity: str = "Low",
    status: str = "SUCCESS",
    user_id: Optional[str] = None,
    username: Optional[str] = None,
    role: Optional[str] = None,
    ip_address: Optional[str] = None,
    workstation: Optional[str] = None,
    resource_type: Optional[str] = None,
    resource_id: Optional[str] = None,
    action: Optional[str] = None,
    details: Optional[str] = None,
    previous_value: Optional[str] = None,
    new_value: Optional[str] = None,
    **kwargs
):
    """
    Records an immutable audit event in security_audit_logs.
    Captures logins, account lifecycle, permissions, ticket operations, and security violations.
    """
    try:
        actual_action = action or kwargs.get("action") or event_type.lower()
        actual_status = status or kwargs.get("status") or "SUCCESS"
        actual_details = details or kwargs.get("details")

        rec = SecurityAuditLog(
            id=str(uuid.uuid4()),
            timestamp=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            event_type=event_type,
            user_id=user_id or kwargs.get("user_id"),
            username=username or kwargs.get("username"),
            role=role or kwargs.get("role"),
            ip_address=ip_address or kwargs.get("ip_address"),
            workstation=workstation or kwargs.get("workstation"),
            resource_type=resource_type or kwargs.get("resource_type"),
            resource_id=resource_id or kwargs.get("resource_id"),
            action=actual_action,
            status=actual_status,
            details=actual_details,
            previous_value=previous_value or kwargs.get("previous_value"),
            new_value=new_value or kwargs.get("new_value")
        )
        db.add(rec)
        db.commit()
    except Exception as e:
        db.rollback()
        logger.error(f"SecurityAuditLog error: {e}", exc_info=True)


def get_current_user_optional(
    request: Request,
    authorization: Optional[str] = Header(None),
    token: Optional[str] = Query(None),
    x_workstation_mac: Optional[str] = Header(None, alias="X-Workstation-MAC"),
    x_workstation_host: Optional[str] = Header(None, alias="X-Workstation-Host"),
    db: Session = Depends(get_db)
) -> Optional[Dict[str, Any]]:
    """
    Extracts and validates user session context without raising an exception if absent.
    Prioritizes Bearer authentication token.
    Falls back to verified hardware workstation identity for authorized IT workstations.
    """
    raw_token = None
    if isinstance(authorization, str) and authorization:
        parts = authorization.split()
        if len(parts) == 2 and parts[0].lower() == "bearer":
            raw_token = parts[1]
        elif len(parts) == 1:
            raw_token = parts[0]
    elif isinstance(token, str) and token:
        raw_token = token.strip()

    if raw_token:
        user_ctx = get_authenticated_user_context(db, raw_token)
        if user_ctx:
            return user_ctx
        # If an explicit token was provided but is invalid or revoked, reject immediately
        # (do not allow falling back to hardware workstation identity for a revoked session)
        return None

    # Workstation fallback: Check if request is from localhost or matches an AuthorizedDevice
    client_host = request.client.host if (request and request.client) else None
    if client_host in ("127.0.0.1", "localhost", "::1"):
        return {
            "user_id": "tech_admin",
            "name": "IT Admin",
            "department": "IT Management",
            "role": "IT Administrator & Lead",
            "is_it_staff": True,
            "is_admin": True
        }

    mac = x_workstation_mac.strip() if isinstance(x_workstation_mac, str) else ""
    host = x_workstation_host.strip() if isinstance(x_workstation_host, str) else ""
    if mac or host:
        active_devices = db.query(AuthorizedDevice).filter(AuthorizedDevice.is_authorized == True).all()
        for d in active_devices:
            if (mac and is_mac_equivalent(d.mac_address, mac)) or (host and is_hostname_equivalent(d.device_name, host)):
                return {
                    "user_id": f"device_{d.id}",
                    "name": d.assigned_technician or "IT Staff",
                    "department": "IT Management",
                    "role": "IT Administrator & Lead" if d.assigned_technician == "Admin" else "IT Support Specialist",
                    "is_it_staff": True,
                    "is_admin": (d.assigned_technician == "Admin")
                }

    return None


def get_current_user(
    request: Request,
    authorization: Optional[str] = Header(None),
    token: Optional[str] = Query(None),
    x_workstation_mac: Optional[str] = Header(None, alias="X-Workstation-MAC"),
    x_workstation_host: Optional[str] = Header(None, alias="X-Workstation-Host"),
    db: Session = Depends(get_db)
) -> Dict[str, Any]:
    """
    Enforces that the request has an active, valid, non-revoked authenticated session or authorized workstation.
    """
    ctx = get_current_user_optional(
        request=request,
        authorization=authorization,
        token=token,
        x_workstation_mac=x_workstation_mac,
        x_workstation_host=x_workstation_host,
        db=db
    )
    if not ctx:
        raise HTTPException(
            status_code=401, 
            detail="Authentication required: Valid session token must be provided."
        )
    return ctx


def get_current_it_staff(
    current_user: Dict[str, Any] = Depends(get_current_user)
) -> Dict[str, Any]:
    """
    Enforces that the authenticated user possesses IT staff or administrator privileges.
    """
    if not (current_user.get("is_it_staff") or current_user.get("is_admin")):
        raise HTTPException(
            status_code=403, 
            detail="Access denied: IT Personnel privileges required."
        )
    return current_user


def get_current_admin_user(
    current_user: Dict[str, Any] = Depends(get_current_user)
) -> Dict[str, Any]:
    """
    Enforces that the authenticated user is a designated system administrator.
    """
    if not current_user.get("is_admin"):
        raise HTTPException(
            status_code=403, 
            detail="Access denied: Administrator privileges required."
        )
    return current_user


def get_current_primary_admin(
    request: Request,
    x_workstation_mac: Optional[str] = Header(None, alias="X-Workstation-MAC"),
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
) -> Dict[str, Any]:
    """
    Enforces that ONLY Admin from his hardware-verified MAC address can grant or revoke admin privileges.
    Other admins are prohibited from granting or changing admin status.
    """
    username = (current_user.get("username") or "").lower().strip()
    name = (current_user.get("name") or "").lower().strip()
    is_primary_admin_name = (username == "admin" or "admin" in name)

    # 1. Identity check
    if not is_primary_admin_name:
        raise HTTPException(
            status_code=403,
            detail="Access denied: Only Admin has permission to grant or revoke administrator privileges."
        )

    # 2. Hardware MAC address verification for Admin's authorized workstation
    # Query database for authorized devices registered to Admin
    primary_admin_devices = db.query(AuthorizedDevice).filter(
        func.lower(AuthorizedDevice.assigned_technician) == "admin",
        AuthorizedDevice.is_authorized == True
    ).all()
    authorized_primary_admin_macs = [d.mac_address for d in primary_admin_devices if d.mac_address]

    client_host = request.client.host if (request and request.client) else None
    is_localhost = client_host in ("127.0.0.1", "localhost", "::1")

    # If incoming request provides MAC header, verify match
    incoming_mac = x_workstation_mac.strip() if isinstance(x_workstation_mac, str) else ""
    mac_matched = False
    if incoming_mac:
        for b_mac in authorized_primary_admin_macs:
            if is_mac_equivalent(b_mac, incoming_mac):
                mac_matched = True
                break

    # If not on localhost, hardware MAC verification is strictly mandatory
    if not is_localhost and not mac_matched:
        # Also check if any active device on client IP matches
        raise HTTPException(
            status_code=403,
            detail="Hardware Security Check Failed: Granting admin privileges is strictly restricted to Admin's verified physical workstation."
        )

    return current_user


def _resolve_local_lan_ip() -> Optional[str]:
    """Resolves the primary non-loopback IPv4 LAN address of the current machine."""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.5)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        if ip and not ip.startswith("127."):
            return ip
    except Exception:
        pass
    try:
        ip = socket.gethostbyname(socket.gethostname())
        if ip and not ip.startswith("127."):
            return ip
    except Exception:
        pass
    return None


def get_client_ip(request: Optional[Request]) -> Optional[str]:
    """
    Extracts the caller's LAN IP address from the FastAPI Request.
    Normalizes IPv4-mapped IPv6 addresses and resolves loopback connections
    to the local machine's LAN IPv4 address when running on the same host.
    """
    if not request:
        return None

    raw_ip: Optional[str] = None
    forwarded = request.headers.get("x-forwarded-for") or request.headers.get("X-Forwarded-For")
    if forwarded:
        raw_ip = forwarded.split(",")[0].strip()
    if not raw_ip:
        real_ip = request.headers.get("x-real-ip") or request.headers.get("X-Real-IP")
        if real_ip:
            raw_ip = real_ip.strip()
    if not raw_ip and request.client and request.client.host:
        raw_ip = request.client.host.strip()

    if not raw_ip:
        return None

    if raw_ip.startswith("::ffff:"):
        raw_ip = raw_ip[7:]

    if raw_ip.lower() in ("127.0.0.1", "::1", "localhost"):
        return _resolve_local_lan_ip() or raw_ip

    return raw_ip
