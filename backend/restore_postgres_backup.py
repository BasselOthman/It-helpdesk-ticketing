"""
IT Desk - Standalone PostgreSQL Database Restore Utility
Usage:
    python restore_postgres_backup.py [backup_filename]

If no backup_filename is specified, lists all available backups and prompts for selection.
"""

import os
import sys
import json

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from app.backup_service import restore_database_backup, BACKUP_DIR

def main():
    print("=" * 60)
    print("    IT Desk - PostgreSQL Database Restoration Utility")
    print("=" * 60)

    # 1. Check if argument provided
    if len(sys.argv) > 1:
        target_file = sys.argv[1]
    else:
        # List available backups from manifest
        manifest_path = os.path.join(BACKUP_DIR, "backups_manifest.json")
        if not os.path.exists(manifest_path):
            print(f"No backups found in {BACKUP_DIR}")
            sys.exit(1)

        with open(manifest_path, "r", encoding="utf-8") as f:
            backups = json.load(f)

        if not backups:
            print("No backups recorded in manifest.")
            sys.exit(1)

        print("\nAvailable Backups:")
        for idx, b in enumerate(backups[:10], 1):
            print(f"  [{idx}] {b.get('timestamp')} - {b.get('db_file')} ({b.get('size_kb')} KB) - {b.get('note')}")

        try:
            choice = input(f"\nSelect a backup to restore [1-{min(len(backups), 10)}]: ").strip()
            idx = int(choice) - 1
            if idx < 0 or idx >= len(backups):
                print("Invalid selection.")
                sys.exit(1)
            target_file = backups[idx]["db_file"]
        except (ValueError, KeyboardInterrupt):
            print("\nRestoration cancelled.")
            sys.exit(0)

    print(f"\nRestoring database from: {target_file} ...")
    confirm = input("Are you sure you want to proceed with restore? (yes/no): ").strip().lower()
    if confirm not in ["yes", "y"]:
        print("Restoration aborted.")
        sys.exit(0)

    try:
        res = restore_database_backup(target_file)
        print("\n" + "=" * 60)
        print("RESTORE COMPLETED SUCCESSFULLY!")
        print(f"  Status: {res.get('status')}")
        print(f"  Message: {res.get('message')}")
        print(f"  Safety snapshot saved at: {res.get('pre_restore_safety_file')}")
        print("=" * 60)
    except Exception as e:
        print(f"\n[ERROR] Restoration failed: {e}")
        sys.exit(1)

if __name__ == "__main__":
    main()
