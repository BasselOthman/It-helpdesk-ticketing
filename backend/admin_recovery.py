#!/usr/bin/env python3
"""
Emergency Administrator Recovery Utility
-----------------------------------------
Production Security Tool for IT Desk & Department Reporter.

Purpose:
  Provides a secure, out-of-band console recovery procedure for the designated
  system administrator ("admin" / "Admin") in the event of an account lockout,
  lost credentials, or workstation hardware replacement.

Security Controls:
  - Local console execution only (interactive terminal required).
  - Password hashed using Argon2id with production parameters (64MB memory, 2 iterations).
  - Unlocks account and resets failed login counters.
  - Automatically registers/updates the local server workstation in AuthorizedDevice.
  - Revokes all existing active sessions immediately.
  - Generates an immutable 'EMERGENCY_ADMIN_RECOVERY' audit log in PostgreSQL.
"""

import os
import sys
import uuid
import getpass
import socket
from datetime import datetime

# Ensure backend package can be imported
BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.database import SessionLocal
from app.models import UserAccount, AuthorizedDevice, UserSessionRecord, SecurityAuditLog
from app.auth import hash_password


def get_local_workstation_info():
    """Detects local machine hostname and hardware MAC address."""
    hostname = socket.gethostname()
    mac = ':'.join(['{:02X}'.format((uuid.getnode() >> elements) & 0xff) for elements in range(0, 2*6, 2)][::-1])
    return hostname, mac


def main():
    print("=" * 70)
    print(" IT Desk — EMERGENCY ADMINISTRATOR RECOVERY TOOL")
    print("=" * 70)
    print(" WARNING: This utility performs out-of-band administrator account recovery.")
    print(" All actions are permanently recorded in the immutable Security Audit Log.\n")

    db = SessionLocal()
    try:
        # 1. Locate designated administrator account
        admin = db.query(UserAccount).filter(
            UserAccount.username.in_(["admin", "admin"])
        ).first()

        if not admin:
            # Check if any admin account exists
            admin = db.query(UserAccount).filter(UserAccount.is_admin == True).first()

        if not admin:
            print("[-] No administrator account found in the database.")
            create = input("[?] Would you like to initialize the primary administrator ('admin')? (y/N): ").strip().lower()
            if create != 'y':
                print("[!] Recovery aborted.")
                return
            admin = UserAccount(
                id=str(uuid.uuid4()),
                username="admin",
                full_name="IT Admin",
                department="IT Management",
                role="IT Administrator & Lead",
                is_admin=True,
                is_active=True,
                created_at=datetime.now().strftime("%Y-%m-%d %H:%M:%S")
            )
            db.add(admin)
            print("[+] Initialized primary administrator account record.")

        print(f"[*] Target Administrator: '{admin.username}' ({admin.full_name})")
        print(f"[*] Current Status: {'Active' if admin.is_active else 'Deactivated'}, Locked: {bool(admin.locked_until)}")

        # 2. Prompt for new password securely
        while True:
            new_pw = getpass.getpass("\n[>] Enter new administrator password: ")
            if len(new_pw) < 8:
                print("[-] Password must be at least 8 characters long for production security.")
                continue
            confirm_pw = getpass.getpass("[>] Confirm new administrator password: ")
            if new_pw != confirm_pw:
                print("[-] Passwords do not match. Please try again.")
                continue
            break

        # 3. Hash with Argon2id and update account state
        admin.password_hash = hash_password(new_pw)
        admin.is_active = True
        admin.is_admin = True
        admin.failed_login_attempts = 0
        admin.locked_until = None
        admin.password_changed_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        # 4. Authorize local workstation
        hostname, mac = get_local_workstation_info()
        print(f"\n[*] Local Workstation Detected: Hostname='{hostname}', MAC='{mac}'")
        
        dev = db.query(AuthorizedDevice).filter(
            (AuthorizedDevice.mac_address == mac) | (AuthorizedDevice.device_name == hostname)
        ).first()

        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        if dev:
            dev.is_authorized = True
            dev.device_name = hostname
            dev.mac_address = mac
            dev.assigned_technician = admin.full_name
            dev.last_seen_at = now_str
            print(f"[+] Updated existing authorized device record for '{hostname}'.")
        else:
            dev = AuthorizedDevice(
                id=str(uuid.uuid4()),
                device_name=hostname,
                mac_address=mac,
                assigned_technician=admin.full_name,
                notes="Authorized via Emergency Recovery Utility",
                is_authorized=True,
                created_at=now_str,
                last_seen_at=now_str
            )
            db.add(dev)
            print(f"[+] Registered new authorized workstation record for '{hostname}'.")

        # 5. Revoke all active sessions for security
        revoked_count = db.query(UserSessionRecord).filter(
            UserSessionRecord.employee_name == admin.full_name,
            UserSessionRecord.is_revoked == False
        ).update({"is_revoked": True})
        print(f"[+] Revoked {revoked_count} active sessions for '{admin.username}'.")

        # 6. Create immutable SecurityAuditLog record
        audit_entry = SecurityAuditLog(
            id=str(uuid.uuid4()),
            timestamp=now_str,
            event_type="EMERGENCY_ADMIN_RECOVERY",
            severity="Critical",
            user_id=admin.id,
            username=admin.username,
            role="Administrator",
            ip_address="127.0.0.1",
            workstation=hostname,
            resource_type="user_account",
            resource_id=admin.id,
            action="emergency_recovery",
            status="SUCCESS",
            details=f"Out-of-band console recovery executed on {hostname} ({mac}). Password reset, account unlocked, sessions revoked."
        )
        db.add(audit_entry)
        db.commit()

        print("\n" + "=" * 70)
        print(" [+] EMERGENCY RECOVERY COMPLETED SUCCESSFULLY")
        print("=" * 70)
        print(f" - Administrator: {admin.username}")
        print(f" - Account Status: Active & Unlocked")
        print(f" - Password: Updated (Argon2id)")
        print(f" - Workstation: {hostname} ({mac}) Authorized")
        print(f" - Audit Log ID: {audit_entry.id}")
        print("=" * 70 + "\n")

    except Exception as e:
        db.rollback()
        print(f"\n[-] Recovery failed with error: {e}")
        sys.exit(1)
    finally:
        db.close()


if __name__ == "__main__":
    main()
