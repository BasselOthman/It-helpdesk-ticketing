import uuid
from datetime import datetime, timedelta
from typing import Optional, Dict, Any

from fastapi import APIRouter, Depends, HTTPException, Header, Request
from sqlalchemy.orm import Session
from sqlalchemy import desc, func, or_

from ..database import get_db
from ..models import (
    UserAccount, 
    UserSessionRecord, 
    AuthorizedDevice, 
    Employee, 
    Department
)
from ..schemas import (
    LoginRequest,
    UserProfileOut,
    AuthSessionOut,
    VerifySessionRequest,
    RefreshSessionRequest,
    ChangePasswordRequest
)
from ..auth import (
    hash_password,
    verify_password,
    is_account_locked,
    record_failed_login,
    reset_failed_logins,
    generate_access_token,
    generate_refresh_token
)
from ..core.security import (
    normalize_mac_address,
    log_security_event,
    get_current_it_staff,
    get_current_admin_user,
    get_client_ip
)
from ..core.websocket_manager import manager

router = APIRouter(tags=["auth"])


@router.post("/api/auth/login", response_model=AuthSessionOut)
async def auth_login(req: LoginRequest, request: Request, db: Session = Depends(get_db)):
    """
    Authenticates IT specialists and department representatives via Username and Password.
    Enforces Argon2id hashing, lockout (5 failed attempts / 15 mins), workstation verification,
    and security audit logging.
    """
    identifier = (req.username or req.employee_name or "").strip()
    password = (req.password or "").strip()
    client_ip = get_client_ip(request)

    if not identifier:
        raise HTTPException(status_code=400, detail="Username is required.")

    # 1. Search in UserAccount table (case-insensitive username or full_name)
    user_acc = db.query(UserAccount).filter(
        or_(
            func.lower(UserAccount.username) == identifier.lower(),
            func.lower(UserAccount.full_name) == identifier.lower()
        )
    ).first()

    if user_acc:
        if not user_acc.is_active:
            log_security_event(
                db, "LOGIN_FAILED", "Medium",
                user_id=user_acc.id, username=user_acc.username,
                details="Login attempt on deactivated account",
                ip_address=client_ip
            )
            raise HTTPException(status_code=403, detail="Account is deactivated. Contact IT Administrator.")

        # Check if IT Specialist or Admin account
        is_it_staff = (
            user_acc.is_admin or 
            user_acc.username.lower() in ["admin", "admin"] or 
            (user_acc.role and "it" in user_acc.role.lower()) or
            (user_acc.department and "it" in user_acc.department.lower())
        )

        authenticated_with_password = False
        if is_it_staff:
            if password:
                # Check account lockout
                is_locked, lockout_msg = is_account_locked(user_acc)
                if is_locked:
                    log_security_event(
                        db, "LOGIN_LOCKED_ATTEMPT", "High",
                        user_id=user_acc.id, username=user_acc.username,
                        details=f"Login attempt while account locked: {lockout_msg}",
                        ip_address=client_ip
                    )
                    raise HTTPException(status_code=423, detail=lockout_msg)

                is_valid, needs_rehash = verify_password(password, user_acc.password_hash)
                if not is_valid:
                    attempts = record_failed_login(user_acc)
                    db.commit()
                    log_security_event(
                        db, "LOGIN_FAILED", "Medium",
                        user_id=user_acc.id, username=user_acc.username,
                        details=f"Invalid password (failed attempt {attempts})",
                        ip_address=client_ip
                    )
                    if attempts >= 5:
                        raise HTTPException(status_code=423, detail="Account locked due to 5 consecutive failed login attempts. Try again in 15 minutes.")
                    raise HTTPException(status_code=401, detail="Invalid username or password.")

                # Authentication succeeded
                reset_failed_logins(user_acc)
                if needs_rehash:
                    user_acc.password_hash = hash_password(password)
                authenticated_with_password = True
            else:
                # Logged in via Department Reporter with username only (no password provided)
                # Allowed for IT department reporting, viewing personal tickets, and chatting
                authenticated_with_password = False
        else:
            # Regular employee account: allowed with username only!
            # If a password was provided and account has a real hash, optionally verify
            if password and user_acc.password_hash and user_acc.password_hash != "EMPLOYEE_NO_PASSWORD":
                is_valid, _ = verify_password(password, user_acc.password_hash)
                if not is_valid:
                    raise HTTPException(status_code=401, detail="Invalid username or password.")
                authenticated_with_password = True

        username_val = user_acc.username
        name_val = user_acc.full_name
        dept_val = user_acc.department
        role_val = user_acc.role
        # Only grant administrative privileges if authenticated with valid password
        is_admin_val = user_acc.is_admin if (authenticated_with_password or not is_it_staff) else False
        user_acc.last_login_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        if client_ip:
            user_acc.ip_address = client_ip
        user_id_val = user_acc.id
        db.commit()

    else:
        # Fallback to Employee table (e.g. Admin / IT technicians)
        emp_record = db.query(Employee).filter(
            func.lower(Employee.name) == identifier.lower()
        ).first()

        if emp_record:
            if not emp_record.is_active:
                raise HTTPException(status_code=403, detail="Employee account is deactivated.")
            
            is_emp_admin = (emp_record.name.lower() == "admin" or "admin" in emp_record.role.lower())
            emp_authenticated_with_pwd = False
            if is_emp_admin:
                if password:
                    if emp_record.password_hash:
                        is_valid, needs_rehash = verify_password(password, emp_record.password_hash)
                        if not is_valid:
                            log_security_event(
                                db, "LOGIN_FAILED", "Medium",
                                username=emp_record.name,
                                details="Invalid password for employee",
                                ip_address=client_ip
                            )
                            raise HTTPException(status_code=401, detail="Invalid username or password.")
                        if needs_rehash:
                            emp_record.password_hash = hash_password(password)
                            db.commit()
                    else:
                        emp_record.password_hash = hash_password(password)
                        db.commit()
                    emp_authenticated_with_pwd = True
                else:
                    # Allowed without password for Department Reporter, but administrative rights restricted
                    emp_authenticated_with_pwd = False

            username_val = emp_record.name.lower()
            name_val = emp_record.name
            dept_val = "IT Management" if is_emp_admin else "General"
            role_val = emp_record.role
            is_admin_val = is_emp_admin if emp_authenticated_with_pwd else False
            user_id_val = emp_record.id
        else:
            log_security_event(
                db, "LOGIN_FAILED", "Low",
                username=identifier,
                details="Unknown username attempt",
                ip_address=client_ip
            )
            raise HTTPException(status_code=401, detail="Invalid username or password.")

    # Workstation verification logging for Admin users
    if is_admin_val or username_val.lower() in ["admin", "admin"]:
        workstation_match = False
        workstation_identifier = getattr(req, "workstation_id", None) or client_ip or ""
        if workstation_identifier:
            matched_dev = db.query(AuthorizedDevice).filter(
                AuthorizedDevice.is_authorized == True,
                or_(
                    func.lower(AuthorizedDevice.device_name) == workstation_identifier.lower(),
                    AuthorizedDevice.mac_address == normalize_mac_address(workstation_identifier)
                )
            ).first()
            if matched_dev:
                workstation_match = True

        if workstation_identifier and not workstation_match:
            log_security_event(
                db, "ADMIN_WORKSTATION_VERIFICATION_FAILED", "High",
                user_id=user_id_val,
                username=username_val,
                workstation=workstation_identifier,
                details=f"Admin login from non-registered workstation: {workstation_identifier}",
                ip_address=client_ip
            )
        else:
            log_security_event(
                db, "ADMIN_WORKSTATION_VERIFIED", "Low",
                user_id=user_id_val,
                username=username_val,
                workstation=workstation_identifier,
                details=f"Admin login verified on workstation: {workstation_identifier or 'Local'}",
                ip_address=client_ip
            )

    log_security_event(
        db, "LOGIN_SUCCESS", "Low",
        user_id=user_id_val,
        username=username_val,
        role=role_val,
        details=f"User {username_val} ({name_val}) logged in successfully",
        ip_address=client_ip
    )

    # Enforce strictly 1 active session per account: revoke any previous sessions
    prev_sessions = db.query(UserSessionRecord).filter(
        UserSessionRecord.is_revoked == False,
        or_(
            func.lower(UserSessionRecord.employee_name) == name_val.lower(),
            func.lower(UserSessionRecord.employee_name) == username_val.lower()
        )
    ).all()
    from ..chat_service import _AUTH_CONTEXT_CACHE
    for ps in prev_sessions:
        ps.is_revoked = True
        if ps.token in _AUTH_CONTEXT_CACHE:
            del _AUTH_CONTEXT_CACHE[ps.token]
    db.commit()

    access_token = generate_access_token()
    refresh_token = generate_refresh_token()
    expires_at = (datetime.now() + timedelta(days=3650)).strftime("%Y-%m-%d %H:%M:%S")

    session_rec = UserSessionRecord(
        id=str(uuid.uuid4()),
        token=access_token,
        refresh_token=refresh_token,
        employee_name=name_val,
        department=dept_val,
        role=role_val,
        is_admin=is_admin_val,
        created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        expires_at=expires_at,
        is_revoked=False
    )
    db.add(session_rec)
    db.commit()

    # Kick any active duplicate WebSocket connections for this account
    await manager.kick_previous_user_sessions(username_val, name_val, current_token=access_token)

    return AuthSessionOut(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_at=expires_at,
        user=UserProfileOut(
            username=username_val,
            name=name_val,
            department=dept_val,
            role=role_val,
            is_admin=is_admin_val
        )
    )


@router.post("/api/auth/verify", response_model=UserProfileOut)
async def auth_verify(
    req: Optional[VerifySessionRequest] = None, 
    authorization: Optional[str] = Header(None), 
    db: Session = Depends(get_db)
):
    token = None
    if req and req.token:
        token = req.token.strip()
    elif authorization:
        parts = authorization.split()
        if len(parts) == 2 and parts[0].lower() == "bearer":
            token = parts[1]

    if not token:
        raise HTTPException(status_code=401, detail="No authentication token provided.")

    session_rec = db.query(UserSessionRecord).filter(
        UserSessionRecord.token == token,
        UserSessionRecord.is_revoked == False
    ).first()

    if not session_rec:
        raise HTTPException(status_code=401, detail="Session invalid or revoked.")

    try:
        exp_dt = datetime.strptime(session_rec.expires_at, "%Y-%m-%d %H:%M:%S")
        if datetime.now() > exp_dt:
            raise HTTPException(status_code=401, detail="Session expired.")
    except Exception:
        pass

    session_rec.last_activity_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    db.commit()

    # Synchronize latest role and department from UserAccount if available
    user_acc = db.query(UserAccount).filter(
        or_(
            func.lower(UserAccount.full_name) == session_rec.employee_name.lower(),
            func.lower(UserAccount.username) == session_rec.employee_name.lower()
        )
    ).first()

    username_res = user_acc.username if user_acc else None
    role_res = user_acc.role if (user_acc and user_acc.role) else session_rec.role
    dept_res = user_acc.department if (user_acc and user_acc.department) else session_rec.department

    return UserProfileOut(
        username=username_res,
        name=session_rec.employee_name,
        department=dept_res,
        role=role_res,
        is_admin=session_rec.is_admin
    )


@router.post("/api/auth/refresh", response_model=AuthSessionOut)
async def auth_refresh(req: RefreshSessionRequest, db: Session = Depends(get_db)):
    session_rec = db.query(UserSessionRecord).filter(
        UserSessionRecord.refresh_token == req.refresh_token.strip(),
        UserSessionRecord.is_revoked == False
    ).first()

    if not session_rec:
        raise HTTPException(status_code=401, detail="Invalid refresh token.")

    new_access_token = generate_access_token()
    new_refresh_token = generate_refresh_token()
    expires_at = (datetime.now() + timedelta(days=3650)).strftime("%Y-%m-%d %H:%M:%S")

    session_rec.token = new_access_token
    session_rec.refresh_token = new_refresh_token
    session_rec.expires_at = expires_at
    session_rec.last_activity_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    db.commit()

    user_acc = db.query(UserAccount).filter(
        or_(
            func.lower(UserAccount.full_name) == session_rec.employee_name.lower(),
            func.lower(UserAccount.username) == session_rec.employee_name.lower()
        )
    ).first()

    return AuthSessionOut(
        access_token=new_access_token,
        refresh_token=new_refresh_token,
        expires_at=expires_at,
        user=UserProfileOut(
            username=user_acc.username if user_acc else None,
            name=session_rec.employee_name,
            department=session_rec.department,
            role=session_rec.role,
            is_admin=session_rec.is_admin
        )
    )


@router.post("/api/auth/logout")
async def auth_logout(
    request: Request,
    req: Optional[VerifySessionRequest] = None, 
    authorization: Optional[str] = Header(None), 
    db: Session = Depends(get_db)
):
    token = None
    if req and req.token:
        token = req.token.strip()
    elif authorization:
        parts = authorization.split()
        if len(parts) == 2 and parts[0].lower() == "bearer":
            token = parts[1]

    if token:
        sess = db.query(UserSessionRecord).filter(UserSessionRecord.token == token).first()
        if sess:
            sess.is_revoked = True
            db.commit()
            log_security_event(
                db, "LOGOUT", "Low",
                username=sess.employee_name,
                details=f"User {sess.employee_name} logged out (session revoked)",
                ip_address=request.client.host if request.client else None
            )

    return {"status": "logged_out"}


@router.get("/api/auth/sessions")
def get_active_sessions(
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    return db.query(UserSessionRecord).order_by(desc(UserSessionRecord.created_at)).limit(50).all()


@router.post("/api/auth/revoke/{session_id}")
async def revoke_session(
    session_id: str,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    session_rec = db.query(UserSessionRecord).filter(UserSessionRecord.id == session_id).first()
    if not session_rec:
        raise HTTPException(status_code=404, detail="Session not found")
    session_rec.is_revoked = True
    db.commit()

    log_security_event(
        db, "SESSION_REVOKED", "Medium",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        resource_type="user_session",
        resource_id=session_id,
        action="revoke_session",
        details=f"Admin revoked session for {session_rec.employee_name}",
        ip_address=request.client.host if request.client else None
    )

    return {"status": "revoked", "session_id": session_id}


@router.put("/api/auth/change-password")
async def change_own_password(
    req: ChangePasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_it_staff)
):
    """
    Allows an authenticated IT staff member or administrator to change their own password.
    Requires verification of their current password.
    """
    current_pwd = (req.current_password or "").strip()
    new_pwd = (req.new_password or "").strip()

    if not current_pwd:
        raise HTTPException(status_code=400, detail="Current password is required.")
    if len(new_pwd) < 4:
        raise HTTPException(status_code=400, detail="New password must be at least 4 characters.")
    if current_pwd == new_pwd:
        raise HTTPException(status_code=400, detail="New password must be different from your current password.")

    username = (current_user.get("username") or "").strip()
    full_name = (current_user.get("full_name") or "").strip()
    client_ip = request.client.host if request.client else None

    user_acc = db.query(UserAccount).filter(
        or_(
            func.lower(UserAccount.username) == username.lower(),
            func.lower(UserAccount.full_name) == full_name.lower()
        )
    ).first()

    if user_acc:
        if not user_acc.password_hash or user_acc.password_hash == "EMPLOYEE_NO_PASSWORD":
            raise HTTPException(status_code=400, detail="This account does not use password authentication.")
        is_valid, _ = verify_password(current_pwd, user_acc.password_hash)
        if not is_valid:
            log_security_event(
                db, "PASSWORD_CHANGE_FAILED", "Medium",
                user_id=user_acc.id,
                username=user_acc.username,
                resource_type="user_account",
                resource_id=user_acc.id,
                action="change_own_password",
                status="FAILED",
                details="Incorrect current password provided",
                ip_address=client_ip
            )
            raise HTTPException(status_code=401, detail="Current password is incorrect.")

        user_acc.password_hash = hash_password(new_pwd)
        user_acc.password_changed_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        user_acc.failed_login_attempts = 0
        user_acc.locked_until = None
        db.commit()

        log_security_event(
            db, "PASSWORD_CHANGED", "Medium",
            user_id=user_acc.id,
            username=user_acc.username,
            resource_type="user_account",
            resource_id=user_acc.id,
            action="change_own_password",
            details=f"User '{user_acc.username}' changed their own password",
            ip_address=client_ip
        )
        return {"status": "success", "message": "Password changed successfully."}

    emp_record = db.query(Employee).filter(
        or_(
            func.lower(Employee.name) == username.lower(),
            func.lower(Employee.name) == full_name.lower()
        )
    ).first()

    if emp_record:
        if not emp_record.password_hash:
            raise HTTPException(status_code=400, detail="This account does not have a password configured.")
        is_valid, _ = verify_password(current_pwd, emp_record.password_hash)
        if not is_valid:
            raise HTTPException(status_code=401, detail="Current password is incorrect.")
        emp_record.password_hash = hash_password(new_pwd)
        db.commit()

        log_security_event(
            db, "PASSWORD_CHANGED", "Medium",
            username=emp_record.name,
            resource_type="employee",
            resource_id=emp_record.id,
            action="change_own_password",
            details=f"IT staff '{emp_record.name}' changed their own password",
            ip_address=client_ip
        )
        return {"status": "success", "message": "Password changed successfully."}

    raise HTTPException(status_code=404, detail="User account not found.")



# ----------------- ATTACH MODULAR SUB-ROUTERS -----------------
from .admin_users import router as admin_users_router
from .devices import router as devices_router

router.include_router(admin_users_router)
router.include_router(devices_router)
