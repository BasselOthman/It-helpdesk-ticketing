import uuid
from datetime import datetime
from typing import List, Dict, Any

from fastapi import APIRouter, Depends, HTTPException, Request, Query
from sqlalchemy.orm import Session
from sqlalchemy import desc, func, or_

from ..database import get_db
from ..models import (
    UserAccount, 
    UserSessionRecord, 
    Employee, 
    Department, 
    Task, 
    WorkSession, 
    TicketMessage, 
    DepartmentStaff, 
    AuthorizedDevice,
    DeviceAsset
)
from ..schemas import (
    UserAccountCreate,
    UserAccountUpdateRequest,
    UserAccountOut,
    PasswordResetRequest,
    UserStatusUpdateRequest,
    UserAdminRoleUpdateRequest
)
from ..auth import hash_password
from ..core.security import (
    is_mac_equivalent,
    log_security_event,
    get_current_admin_user,
    get_current_primary_admin
)
from ..core.websocket_manager import manager

router = APIRouter(tags=["admin-users"])

# ----------------- ADMIN USER ACCOUNT MANAGEMENT -----------------

@router.get("/api/admin/users", response_model=List[UserAccountOut])
async def list_admin_users(
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    """Lists all registered company user accounts. Administrator only."""
    return db.query(UserAccount).order_by(UserAccount.created_at.desc()).all()


@router.post("/api/admin/users", response_model=UserAccountOut)
async def create_admin_user(
    user_in: UserAccountCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    """
    Administrator-only: Create a new IT specialist or department employee account.
    System policy: Strictly 1 Admin (Admin). Secondary admin creation is forbidden.
    """
    uname = user_in.username.strip().lower()
    if not uname:
        raise HTTPException(status_code=400, detail="Username cannot be empty.")

    dept_val = user_in.department.strip()
    is_it_role = user_in.is_admin or (user_in.role and "it" in user_in.role.lower()) or (dept_val and "it" in dept_val.lower())
    password_val = (user_in.password or "").strip()

    if is_it_role:
        if len(password_val) < 4:
            raise HTTPException(status_code=400, detail="Password must be at least 4 characters for IT Specialist accounts.")
        final_hash = hash_password(password_val)
    else:
        # Regular employee: password is not required (employees log in via username only)
        final_hash = hash_password(password_val) if len(password_val) >= 4 else "EMPLOYEE_NO_PASSWORD"
    
    existing = db.query(UserAccount).filter(func.lower(UserAccount.username) == uname).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Username '{uname}' already exists.")
    
    dept_obj = db.query(Department).filter(func.lower(Department.name) == dept_val.lower()).first()
    dept_id = dept_obj.id if dept_obj else None

    grant_admin = False
    if user_in.is_admin:
        caller_uname = (current_user.get("username") or "").lower().strip()
        caller_name = (current_user.get("name") or "").lower().strip()
        if caller_uname == "admin" or "admin" in caller_name:
            primary_admin_devices = db.query(AuthorizedDevice).filter(
                func.lower(AuthorizedDevice.assigned_technician) == "admin",
                AuthorizedDevice.is_authorized == True
            ).all()
            authorized_primary_admin_macs = [d.mac_address for d in primary_admin_devices if d.mac_address]
            client_host = request.client.host if (request and request.client) else None
            is_localhost = client_host in ("127.0.0.1", "localhost", "::1")
            req_mac = request.headers.get("x-workstation-mac", "").strip()
            mac_matched = False
            if req_mac:
                for b_mac in authorized_primary_admin_macs:
                    if is_mac_equivalent(b_mac, req_mac):
                        mac_matched = True
                        break
            if is_localhost or mac_matched:
                grant_admin = True
            else:
                raise HTTPException(
                    status_code=403,
                    detail="Hardware Security Check Failed: Creating admin accounts is strictly restricted to Admin's verified physical workstation."
                )
        else:
            raise HTTPException(
                status_code=403,
                detail="Access denied: Only Admin has permission to create administrator accounts."
            )

    new_acc = UserAccount(
        username=uname,
        password_hash=final_hash,
        full_name=user_in.full_name.strip(),
        department=dept_val,
        department_id=dept_id,
        role=user_in.role.strip() if user_in.role else ("IT Administrator" if grant_admin else ("IT Support Specialist" if is_it_role else "Staff Member")),
        email=user_in.email.strip() if user_in.email else None,
        anydesk_id=user_in.anydesk_id.strip() if user_in.anydesk_id and user_in.anydesk_id.strip() else None,
        device_name=user_in.device_name.strip() if user_in.device_name and user_in.device_name.strip() else None,
        is_admin=grant_admin,
        is_active=True
    )
    db.add(new_acc)
    db.commit()
    db.refresh(new_acc)

    # Sync DepartmentStaff record so ticket creation and staff references link email cleanly
    staff_match = db.query(DepartmentStaff).filter(
        or_(
            func.lower(DepartmentStaff.name) == new_acc.full_name.lower(),
            func.lower(DepartmentStaff.name) == new_acc.username.lower()
        )
    ).first()
    if staff_match:
        staff_match.email = new_acc.email
        staff_match.department = new_acc.department
        staff_match.department_id = dept_id
        staff_match.title = new_acc.role
        if new_acc.anydesk_id:
            staff_match.anydesk_id = new_acc.anydesk_id
        staff_match.is_active = True
    else:
        new_staff = DepartmentStaff(
            name=new_acc.full_name,
            department=new_acc.department,
            department_id=dept_id,
            title=new_acc.role,
            email=new_acc.email,
            anydesk_id=new_acc.anydesk_id,
            is_active=True
        )
        db.add(new_staff)

    # Sync Employee record if user is an IT technician / specialist
    if is_it_role:
        initials = "".join([part[0].upper() for part in new_acc.full_name.split() if part])[:2] or "IT"
        emp_match = db.query(Employee).filter(func.lower(Employee.name) == new_acc.full_name.lower()).first()
        if emp_match:
            emp_match.role = new_acc.role
            emp_match.department = new_acc.department
            emp_match.is_active = True
        else:
            new_emp = Employee(
                id=str(uuid.uuid4()),
                name=new_acc.full_name,
                role=new_acc.role,
                department=new_acc.department,
                avatar_initials=initials,
                is_active=True,
                created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            )
            db.add(new_emp)

    # Sync or create DeviceAsset if AnyDesk ID or device name is specified
    if new_acc.anydesk_id or new_acc.device_name:
        existing_dev = db.query(DeviceAsset).filter(
            or_(
                func.lower(DeviceAsset.assigned_employee) == new_acc.full_name.lower(),
                func.lower(DeviceAsset.assigned_employee) == new_acc.username.lower()
            )
        ).first()
        if existing_dev:
            if new_acc.anydesk_id:
                existing_dev.anydesk_id = new_acc.anydesk_id
            if new_acc.device_name:
                existing_dev.device_name = new_acc.device_name
        else:
            asset_code = f"DEV-{uname[:8].upper()}-{str(uuid.uuid4())[:4].upper()}"
            new_dev = DeviceAsset(
                id=str(uuid.uuid4()),
                asset_id=asset_code,
                device_type="Desktop",
                device_name=new_acc.device_name or f"{new_acc.full_name}-PC",
                assigned_employee=new_acc.full_name,
                department=new_acc.department,
                department_id=dept_id,
                anydesk_id=new_acc.anydesk_id,
                remote_provider="anydesk",
                status="Active"
            )
            db.add(new_dev)
    db.commit()

    log_security_event(
        db, "USER_CREATED", "Medium",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        resource_type="user_account",
        resource_id=new_acc.id,
        action="create_user",
        details=f"Admin created account '{uname}' ({new_acc.full_name}) with role '{new_acc.role}'",
        ip_address=request.client.host if request.client else None
    )

    try:
        await manager.broadcast("employees.updated", {"name": new_acc.full_name, "is_active": True})
        await manager.broadcast("users.updated", {"username": new_acc.username, "is_active": True})
    except Exception:
        pass

    return new_acc


@router.delete("/api/admin/users/{user_id}")
async def delete_admin_user(
    user_id: str,
    request: Request,
    permanent: bool = Query(False),
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    """
    User & Employee Account Management:
    - Default: Soft-deletes / Deactivates the account (is_active = False), revokes active sessions,
      and preserves all historical tickets, work sessions, messages, and audit records with IDs and names intact.
    - If permanent=True: Checks whether any historical records reference this user.
      If historical records exist, PREVENTS deletion (400) and deactivates instead to maintain historical integrity.
    """
    user_obj = db.query(UserAccount).filter(UserAccount.id == user_id).first()
    if not user_obj:
        raise HTTPException(status_code=404, detail="User account not found.")
    if user_obj.username.lower() == "admin":
        raise HTTPException(status_code=403, detail="The primary administrator account ('Admin') cannot be deleted or deactivated.")
    
    uname = user_obj.username
    full_name = user_obj.full_name

    # Check for historical references across the entire system
    has_reported_tasks = db.query(Task).filter(
        or_(
            func.lower(Task.emp_name) == full_name.lower(),
            func.lower(Task.affected_emp_name) == full_name.lower(),
            Task.reporter_staff_id == user_id
        )
    ).count() > 0

    has_handled_tasks = db.query(Task).filter(
        or_(
            func.lower(Task.handled_by) == full_name.lower(),
            func.lower(Task.resolved_by) == full_name.lower(),
            Task.assigned_tech_id == user_id,
            Task.resolving_tech_id == user_id
        )
    ).count() > 0

    has_sessions = db.query(WorkSession).filter(
        or_(
            func.lower(WorkSession.technician_name) == full_name.lower(),
            WorkSession.technician_id == user_id
        )
    ).count() > 0

    has_messages = db.query(TicketMessage).filter(
        or_(
            TicketMessage.sender_user_id == user_id,
            func.lower(TicketMessage.sender_name) == full_name.lower()
        )
    ).count() > 0

    has_history = has_reported_tasks or has_handled_tasks or has_sessions or has_messages

    if permanent:
        if has_history:
            # Strictly prevent permanent deletion when historical references exist!
            user_obj.is_active = False
            db.query(UserSessionRecord).filter(UserSessionRecord.employee_name == full_name).update({"is_revoked": True})
            
            matching_emp = db.query(Employee).filter(func.lower(Employee.name) == full_name.lower()).first()
            if matching_emp:
                matching_emp.is_active = False
            matching_staff = db.query(DepartmentStaff).filter(func.lower(DepartmentStaff.name) == full_name.lower()).first()
            if matching_staff:
                matching_staff.is_active = False
                
            db.commit()

            log_security_event(
                db, "USER_DELETION_BLOCKED", "High",
                user_id=current_user.get("user_id"),
                username=current_user.get("username"),
                resource_type="user_account",
                resource_id=user_id,
                action="delete_user_blocked",
                details=f"Permanent deletion of user '{uname}' blocked due to historical ticket references. Account deactivated instead.",
                ip_address=request.client.host if request.client else None
            )

            raise HTTPException(
                status_code=400,
                detail=f"Cannot permanently delete user '{uname}' because historical tickets, work sessions, or chat records depend on this identity. The account has been deactivated instead to preserve historical integrity."
            )
        else:
            # Safe to hard-delete unreferenced account
            db.query(UserSessionRecord).filter(UserSessionRecord.employee_name == full_name).update({"is_revoked": True})
            matching_emp = db.query(Employee).filter(func.lower(Employee.name) == full_name.lower()).first()
            if matching_emp:
                db.delete(matching_emp)
            matching_staff = db.query(DepartmentStaff).filter(func.lower(DepartmentStaff.name) == full_name.lower()).first()
            if matching_staff:
                db.delete(matching_staff)
            db.delete(user_obj)
            db.commit()

            log_security_event(
                db, "USER_PERMANENTLY_DELETED", "High",
                user_id=current_user.get("user_id"),
                username=current_user.get("username"),
                resource_type="user_account",
                resource_id=user_id,
                action="permanent_delete_user",
                details=f"Admin permanently deleted unreferenced account '{uname}' (ID: {user_id})",
                ip_address=request.client.host if request.client else None
            )
            try:
                await manager.broadcast("employees.updated", {"name": full_name, "deleted": True})
                await manager.broadcast("users.updated", {"username": uname, "deleted": True})
            except Exception:
                pass
            return {"status": "success", "message": f"User account '{uname}' has been permanently deleted."}

    # Soft deletion / Deactivation (Default Safe Path)
    user_obj.is_active = False
    db.query(UserSessionRecord).filter(UserSessionRecord.employee_name == full_name).update({"is_revoked": True})

    # Also deactivate corresponding Employee (technician) and DepartmentStaff records
    matching_emp = db.query(Employee).filter(func.lower(Employee.name) == full_name.lower()).first()
    if matching_emp:
        matching_emp.is_active = False
    matching_staff = db.query(DepartmentStaff).filter(func.lower(DepartmentStaff.name) == full_name.lower()).first()
    if matching_staff:
        matching_staff.is_active = False

    db.commit()

    log_security_event(
        db, "USER_DEACTIVATED", "High",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        resource_type="user_account",
        resource_id=user_id,
        action="deactivate_user",
        details=f"Admin deactivated user account '{uname}' (ID: {user_id}). Historical tickets, assignments, and audit trails preserved intact.",
        ip_address=request.client.host if request.client else None
    )

    try:
        await manager.broadcast("employees.updated", {"name": full_name, "is_active": False})
        await manager.broadcast("users.updated", {"username": uname, "is_active": False})
    except Exception:
        pass

    return {
        "status": "success",
        "message": f"User account '{uname}' has been deactivated. Historical records and ticket assignments are preserved.",
        "is_active": False
    }


@router.put("/api/admin/users/{user_id}/password")
async def reset_admin_user_password(
    user_id: str, 
    req: PasswordResetRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    """Admin-only: Reset an employee password."""
    user_obj = db.query(UserAccount).filter(UserAccount.id == user_id).first()
    if not user_obj:
        raise HTTPException(status_code=404, detail="User account not found.")
    if len(req.new_password.strip()) < 4:
        raise HTTPException(status_code=400, detail="Password must be at least 4 characters.")
    
    user_obj.password_hash = hash_password(req.new_password.strip())
    user_obj.password_changed_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    user_obj.failed_login_attempts = 0
    user_obj.locked_until = None
    
    db.query(UserSessionRecord).filter(UserSessionRecord.employee_name == user_obj.full_name).update({"is_revoked": True})
    db.commit()

    log_security_event(
        db, "PASSWORD_RESET", "High",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        resource_type="user_account",
        resource_id=user_id,
        action="reset_password",
        details=f"Admin reset password for user '{user_obj.username}'",
        ip_address=request.client.host if request.client else None
    )

    return {"status": "success", "message": f"Password for '{user_obj.username}' successfully reset."}


@router.put("/api/admin/users/{user_id}/status")
async def update_admin_user_status(
    user_id: str,
    req: UserStatusUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    """Admin-only: Activate or deactivate an employee account."""
    user_obj = db.query(UserAccount).filter(UserAccount.id == user_id).first()
    if not user_obj:
        raise HTTPException(status_code=404, detail="User account not found.")
    if user_obj.username.lower() in ["admin", "admin"] or user_obj.is_admin:
        if not req.is_active:
            raise HTTPException(status_code=403, detail="The primary administrator account ('Admin') cannot be deactivated.")

    old_status = user_obj.is_active
    user_obj.is_active = req.is_active

    if req.is_active:
        # Reactivate corresponding Employee and DepartmentStaff records if present
        matching_emp = db.query(Employee).filter(func.lower(Employee.name) == user_obj.full_name.lower()).first()
        if matching_emp:
            matching_emp.is_active = True
        matching_staff = db.query(DepartmentStaff).filter(func.lower(DepartmentStaff.name) == user_obj.full_name.lower()).first()
        if matching_staff:
            matching_staff.is_active = True
    else:
        # Revoke sessions and deactivate corresponding Employee & DepartmentStaff records
        db.query(UserSessionRecord).filter(UserSessionRecord.employee_name == user_obj.full_name).update({"is_revoked": True})
        matching_emp = db.query(Employee).filter(func.lower(Employee.name) == user_obj.full_name.lower()).first()
        if matching_emp:
            matching_emp.is_active = False
        matching_staff = db.query(DepartmentStaff).filter(func.lower(DepartmentStaff.name) == user_obj.full_name.lower()).first()
        if matching_staff:
            matching_staff.is_active = False

    db.commit()

    log_security_event(
        db, "ACCOUNT_STATUS_CHANGED", "High",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        resource_type="user_account",
        resource_id=user_id,
        action="update_status",
        previous_value=str(old_status),
        new_value=str(req.is_active),
        details=f"Admin changed account '{user_obj.username}' active status to {req.is_active}",
        ip_address=request.client.host if request.client else None
    )

    try:
        await manager.broadcast("employees.updated", {"name": user_obj.full_name, "is_active": req.is_active})
        await manager.broadcast("users.updated", {"username": user_obj.username, "is_active": req.is_active})
    except Exception:
        pass

    return {"status": "success", "username": user_obj.username, "is_active": user_obj.is_active}


@router.put("/api/admin/users/{user_id}", response_model=UserAccountOut)
async def update_admin_user(
    user_id: str,
    req: UserAccountUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_admin_user)
):
    """
    Administrator-only: Edit an existing user account's username, password, email, full name, department, or role.
    """
    user_obj = db.query(UserAccount).filter(UserAccount.id == user_id).first()
    if not user_obj:
        raise HTTPException(status_code=404, detail="User account not found.")

    is_primary_admin_target = user_obj.username.lower() == "admin"
    changes = []

    # 1. Username edit
    if req.username is not None:
        new_uname = req.username.strip().lower()
        if not new_uname:
            raise HTTPException(status_code=400, detail="Username cannot be empty.")
        if new_uname != user_obj.username.lower():
            if is_primary_admin_target:
                raise HTTPException(status_code=403, detail="The primary administrator username ('admin') cannot be changed.")
            # Check collision
            existing = db.query(UserAccount).filter(
                func.lower(UserAccount.username) == new_uname,
                UserAccount.id != user_id
            ).first()
            if existing:
                raise HTTPException(status_code=400, detail=f"Username '{new_uname}' is already taken.")
            changes.append(f"username: '{user_obj.username}' -> '{new_uname}'")
            user_obj.username = new_uname

    # 2. Email edit (can be set to new email or cleared)
    if req.email is not None:
        clean_email = req.email.strip() if req.email.strip() else None
        if clean_email != user_obj.email:
            changes.append(f"email: '{user_obj.email}' -> '{clean_email}'")
            user_obj.email = clean_email
            
            # Sync DepartmentStaff record email
            staff_records = db.query(DepartmentStaff).filter(
                or_(
                    func.lower(DepartmentStaff.name) == user_obj.full_name.lower(),
                    func.lower(DepartmentStaff.name) == user_obj.username.lower()
                )
            ).all()
            for s in staff_records:
                s.email = clean_email

    # 3. Password edit
    if req.password is not None and req.password.strip():
        pwd_val = req.password.strip()
        if len(pwd_val) < 4:
            raise HTTPException(status_code=400, detail="Password must be at least 4 characters.")
        user_obj.password_hash = hash_password(pwd_val)
        user_obj.password_changed_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        user_obj.failed_login_attempts = 0
        user_obj.locked_until = None
        changes.append("password: reset/updated")

    # 4. Full name edit
    if req.full_name is not None and req.full_name.strip():
        new_name = req.full_name.strip()
        if new_name != user_obj.full_name:
            changes.append(f"full_name: '{user_obj.full_name}' -> '{new_name}'")
            user_obj.full_name = new_name

    # 5. Department edit
    if req.department is not None and req.department.strip():
        new_dept = req.department.strip()
        if new_dept != user_obj.department:
            dept_obj = db.query(Department).filter(func.lower(Department.name) == new_dept.lower()).first()
            user_obj.department = new_dept
            user_obj.department_id = dept_obj.id if dept_obj else None
            changes.append(f"department: '{user_obj.department}' -> '{new_dept}'")

    # 6. Role edit
    if req.role is not None and req.role.strip():
        new_role = req.role.strip()
        if new_role != user_obj.role:
            changes.append(f"role: '{user_obj.role}' -> '{new_role}'")
            user_obj.role = new_role

    # 7. AnyDesk ID edit
    if req.anydesk_id is not None:
        clean_anydesk = req.anydesk_id.strip() if req.anydesk_id.strip() else None
        if clean_anydesk != user_obj.anydesk_id:
            changes.append(f"anydesk_id: '{user_obj.anydesk_id}' -> '{clean_anydesk}'")
            user_obj.anydesk_id = clean_anydesk
            
            # Sync DepartmentStaff record anydesk_id
            staff_records = db.query(DepartmentStaff).filter(
                or_(
                    func.lower(DepartmentStaff.name) == user_obj.full_name.lower(),
                    func.lower(DepartmentStaff.name) == user_obj.username.lower()
                )
            ).all()
            for s in staff_records:
                s.anydesk_id = clean_anydesk
                
            # Sync DeviceAsset record anydesk_id
            devices = db.query(DeviceAsset).filter(
                or_(
                    func.lower(DeviceAsset.assigned_employee) == user_obj.full_name.lower(),
                    func.lower(DeviceAsset.assigned_employee) == user_obj.username.lower()
                )
            ).all()
            for dev in devices:
                dev.anydesk_id = clean_anydesk
            if not devices and clean_anydesk:
                dept_obj = db.query(Department).filter(func.lower(Department.name) == user_obj.department.lower()).first()
                asset_code = f"DEV-{user_obj.username[:8].upper()}-{str(uuid.uuid4())[:4].upper()}"
                new_dev = DeviceAsset(
                    id=str(uuid.uuid4()),
                    asset_id=asset_code,
                    device_type="Desktop",
                    device_name=user_obj.device_name or f"{user_obj.full_name}-PC",
                    assigned_employee=user_obj.full_name,
                    department=user_obj.department,
                    department_id=dept_obj.id if dept_obj else None,
                    anydesk_id=clean_anydesk,
                    remote_provider="anydesk",
                    status="Active"
                )
                db.add(new_dev)

    # 8. Device Name edit
    if req.device_name is not None:
        clean_dev_name = req.device_name.strip() if req.device_name.strip() else None
        if clean_dev_name != user_obj.device_name:
            changes.append(f"device_name: '{user_obj.device_name}' -> '{clean_dev_name}'")
            user_obj.device_name = clean_dev_name
            
            # Sync to DeviceAsset
            devices = db.query(DeviceAsset).filter(
                or_(
                    func.lower(DeviceAsset.assigned_employee) == user_obj.full_name.lower(),
                    func.lower(DeviceAsset.assigned_employee) == user_obj.username.lower()
                )
            ).all()
            for dev in devices:
                dev.device_name = clean_dev_name

    db.commit()
    db.refresh(user_obj)

    if changes:
        log_security_event(
            db, "USER_UPDATED", "Medium",
            user_id=current_user.get("user_id"),
            username=current_user.get("username"),
            resource_type="user_account",
            resource_id=user_obj.id,
            action="update_user",
            details=f"Admin updated user '{user_obj.username}': {', '.join(changes)}",
            ip_address=request.client.host if request.client else None
        )

    return user_obj


@router.put("/api/admin/users/{user_id}/admin-role")
async def update_admin_user_role(
    user_id: str,
    req: UserAdminRoleUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Dict[str, Any] = Depends(get_current_primary_admin)
):
    """
    Strictly Admin-only & MAC-verified: Grant or revoke administrator privileges for an account.
    Other admins cannot grant or revoke admin status.
    """
    user_obj = db.query(UserAccount).filter(UserAccount.id == user_id).first()
    if not user_obj:
        raise HTTPException(status_code=404, detail="User account not found.")

    if user_obj.username.lower() in ["admin"] and not req.is_admin:
        raise HTTPException(status_code=400, detail="Cannot revoke admin privileges from the primary administrator account ('Admin').")

    old_role_status = user_obj.is_admin
    user_obj.is_admin = req.is_admin

    # If granting admin role and role title doesn't reflect IT, update role title appropriately
    if req.is_admin and "admin" not in (user_obj.role or "").lower():
        user_obj.role = "IT Administrator"
    elif not req.is_admin and (user_obj.role or "").lower() == "it administrator":
        user_obj.role = "IT Support Specialist"

    db.commit()

    log_security_event(
        db, "ADMIN_PRIVILEGE_MODIFIED", "Critical",
        user_id=current_user.get("user_id"),
        username=current_user.get("username"),
        resource_type="user_account",
        resource_id=user_id,
        action="set_admin_privilege",
        previous_value=str(old_role_status),
        new_value=str(req.is_admin),
        details=f"Primary Admin (Admin, verified by MAC) {'granted' if req.is_admin else 'revoked'} administrator privileges for '{user_obj.username}' ({user_obj.full_name})",
        ip_address=request.client.host if request.client else None
    )

    return {
        "status": "success",
        "username": user_obj.username,
        "full_name": user_obj.full_name,
        "is_admin": user_obj.is_admin,
        "role": user_obj.role
    }

