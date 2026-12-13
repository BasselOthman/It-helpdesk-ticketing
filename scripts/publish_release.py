#!/usr/bin/env python3
"""
Enterprise IT Application Publisher
Single-command, safe, atomic release packaging and distribution tool.

Publishes:
- IT Desk Frontend
- Department Reporter Frontend
- IT Desk Launcher (IT_Desk.exe)
- Department Reporter Launcher (Department_Reporter.exe)
- Notification Agent (IT_Desk_NotificationAgent.exe)
- Standalone Updater (AppUpdater.exe)
- Central Release Manifest (release_manifest.json with SHA-256 integrity)
"""

import os
import sys
import json
import time
import shutil
import hashlib
import zipfile
import argparse
import subprocess
from datetime import datetime

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
DEFAULT_TEST_DIST = os.path.join(REPO_ROOT, 'test_environment', 'test_distribution', 'System_Resources')
PROD_SHARE_PRIMARY = r'\\127.0.0.1\c$\IT_Support_Share\System_Resources'
PROD_SHARE_FALLBACK = r'\\127.0.0.1\IT_Support_Share\System_Resources'

def compute_sha256(file_path):
    h = hashlib.sha256()
    with open(file_path, 'rb') as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()

def find_csc():
    candidates = [
        r'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe',
        r'C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe'
    ]
    for c in candidates:
        if os.path.exists(c):
            return c
    return None

def build_frontends():
    print('[1/5] Building Web Frontends (Vite)...')
    
    # 1. Desktop
    print('  -> Building IT Desk frontend...')
    cmd_desktop = 'npm --prefix desktop run build'
    res_d = subprocess.run(cmd_desktop, shell=True, cwd=REPO_ROOT, capture_output=True, text=True)
    if res_d.returncode != 0:
        print('ERROR building desktop frontend:\n', res_d.stderr)
        return False
    
    # 2. Department Reporter
    print('  -> Building Department Reporter frontend...')
    cmd_reporter = 'npm --prefix department-reporter run build'
    res_r = subprocess.run(cmd_reporter, shell=True, cwd=REPO_ROOT, capture_output=True, text=True)
    if res_r.returncode != 0:
        print('ERROR building department reporter frontend:\n', res_r.stderr)
        return False
        
    return True

def compile_binaries():
    print('[2/5] Compiling Native C# Executables (csc.exe)...')
    csc = find_csc()
    if not csc:
        print('ERROR: csc.exe compiler not found.')
        return False

    icon_flag = f'/win32icon:"{os.path.join(REPO_ROOT, "app_icon.ico")}"'
    
    binaries = [
        ('AppUpdater.exe', 'AppUpdater.cs', '/target:winexe'),
        ('IT_Desk.exe', 'Launcher.cs', f'/target:winexe {icon_flag} /r:System.Security.dll,System.IO.Compression.FileSystem.dll,System.Web.Extensions.dll'),
        ('Department_Reporter.exe', 'DepartmentReporterLauncher.cs', f'/target:winexe {icon_flag} /r:System.IO.Compression.FileSystem.dll,System.Web.Extensions.dll'),
        ('IT_Desk_NotificationAgent.exe', 'ITDeskNotificationAgent.cs', f'/target:winexe {icon_flag} /r:System.Web.Extensions.dll')
    ]
    
    for out_name, src_name, flags in binaries:
        out_path = os.path.join(REPO_ROOT, out_name)
        src_path = os.path.join(REPO_ROOT, src_name)
        cmd = f'"{csc}" /nologo {flags} /out:"{out_path}" "{src_path}"'
        res = subprocess.run(cmd, shell=True, capture_output=True, text=True)
        if res.returncode != 0:
            print(f'ERROR compiling {out_name}:\n', res.stderr)
            return False
        print(f'  -> Compiled {out_name} ({os.path.getsize(out_path):,} bytes)')
        
    # Also create DepartmentReporterLauncher.exe alias
    shutil.copy2(os.path.join(REPO_ROOT, 'Department_Reporter.exe'), os.path.join(REPO_ROOT, 'DepartmentReporterLauncher.exe'))
    return True

def create_zip(source_dir, output_zip, prefix=''):
    if os.path.exists(output_zip):
        os.remove(output_zip)
    with zipfile.ZipFile(output_zip, 'w', zipfile.ZIP_DEFLATED) as zf:
        for root, dirs, files in os.walk(source_dir):
            for file in files:
                file_path = os.path.join(root, file)
                rel_path = os.path.relpath(file_path, source_dir)
                arc_name = os.path.join(prefix, rel_path).replace('\\', '/')
                zf.write(file_path, arc_name)

def package_and_stage(target_dir, mirror_to_local=False):
    print(f'[3/5] Packaging and Staging Release Assets to {target_dir}...')
    staging_dir = os.path.join(os.path.dirname(target_dir.rstrip('\\/')), f'staging_{int(time.time())}')
    os.makedirs(staging_dir, exist_ok=True)
    
    # Read versions
    it_ver_file = os.path.join(REPO_ROOT, 'desktop', 'dist', 'version.json')
    dept_ver_file = os.path.join(REPO_ROOT, 'department-reporter', 'dist', 'version.json')
    
    it_ver_info = json.load(open(it_ver_file)) if os.path.exists(it_ver_file) else {'version': int(time.time() * 1000), 'semver': '2.0.9'}
    dept_ver_info = json.load(open(dept_ver_file)) if os.path.exists(dept_ver_file) else {'version': int(time.time() * 1000), 'semver': '1.0.17'}
    
    it_semver = str(it_ver_info.get('semver', '2.0.9'))
    dept_semver = str(dept_ver_info.get('semver', '1.0.17'))

    # Create component zip archives
    it_dist_zip = os.path.join(staging_dir, 'it_desk_dist.zip')
    dept_dist_zip = os.path.join(staging_dir, 'department_reporter_dist.zip')
    
    create_zip(os.path.join(REPO_ROOT, 'desktop', 'dist'), it_dist_zip)
    create_zip(os.path.join(REPO_ROOT, 'department-reporter', 'dist'), dept_dist_zip)
    print(f'  -> Created it_desk_dist.zip ({os.path.getsize(it_dist_zip):,} bytes)')
    print(f'  -> Created department_reporter_dist.zip ({os.path.getsize(dept_dist_zip):,} bytes)')

    # Copy individual binaries & assets
    binaries_to_copy = [
        'IT_Desk.exe',
        'Department_Reporter.exe',
        'DepartmentReporterLauncher.exe',
        'IT_Desk_NotificationAgent.exe',
        'AppUpdater.exe',
        'app_icon.ico',
        'server_config.json'
    ]
    for b in binaries_to_copy:
        src = os.path.join(REPO_ROOT, b)
        if os.path.exists(src):
            shutil.copy2(src, os.path.join(staging_dir, b))

    # Copy unpacked dist folders for HTTP direct static hosting
    os.makedirs(os.path.join(staging_dir, 'desktop', 'dist'), exist_ok=True)
    os.makedirs(os.path.join(staging_dir, 'department-reporter', 'dist'), exist_ok=True)
    shutil.copytree(os.path.join(REPO_ROOT, 'desktop', 'dist'), os.path.join(staging_dir, 'desktop', 'dist'), dirs_exist_ok=True)
    shutil.copytree(os.path.join(REPO_ROOT, 'department-reporter', 'dist'), os.path.join(staging_dir, 'department-reporter', 'dist'), dirs_exist_ok=True)

    # Legacy package.zip for backward compatibility
    pkg_zip = os.path.join(staging_dir, 'package.zip')
    with zipfile.ZipFile(pkg_zip, 'w', zipfile.ZIP_DEFLATED) as zf:
        for b in binaries_to_copy:
            fp = os.path.join(staging_dir, b)
            if os.path.exists(fp):
                zf.write(fp, b)
        for sub_dir, prefix in [(os.path.join(REPO_ROOT, 'desktop', 'dist'), 'desktop/dist'),
                                (os.path.join(REPO_ROOT, 'department-reporter', 'dist'), 'department-reporter/dist')]:
            for root, dirs, files in os.walk(sub_dir):
                for f in files:
                    fp = os.path.join(root, f)
                    rel = os.path.relpath(fp, sub_dir).replace('\\', '/')
                    zf.write(fp, f'{prefix}/{rel}')
    print(f'  -> Created legacy package.zip ({os.path.getsize(pkg_zip):,} bytes)')

    # Generate Manifest
    print('[4/5] Computing SHA-256 Hashes and Generating Release Manifest...')
    manifest = {
        "schema_version": "1.0",
        "release_id": f"REL-{datetime.utcnow().strftime('%Y%m%d-%H%M%S')}",
        "published_at": datetime.utcnow().isoformat() + "Z",
        "min_backend_version": "2.0.0",
        "components": {
            "it_desk_frontend": {
                "version": it_semver,
                "timestamp": it_ver_info.get('version', int(time.time() * 1000)),
                "archive": "it_desk_dist.zip",
                "archive_size": os.path.getsize(it_dist_zip),
                "archive_sha256": compute_sha256(it_dist_zip)
            },
            "department_reporter_frontend": {
                "version": dept_semver,
                "timestamp": dept_ver_info.get('version', int(time.time() * 1000)),
                "archive": "department_reporter_dist.zip",
                "archive_size": os.path.getsize(dept_dist_zip),
                "archive_sha256": compute_sha256(dept_dist_zip)
            },
            "it_desk_launcher": {
                "version": it_semver,
                "file": "IT_Desk.exe",
                "size": os.path.getsize(os.path.join(staging_dir, "IT_Desk.exe")),
                "sha256": compute_sha256(os.path.join(staging_dir, "IT_Desk.exe"))
            },
            "department_reporter_launcher": {
                "version": dept_semver,
                "file": "Department_Reporter.exe",
                "size": os.path.getsize(os.path.join(staging_dir, "Department_Reporter.exe")),
                "sha256": compute_sha256(os.path.join(staging_dir, "Department_Reporter.exe"))
            },
            "notification_agent": {
                "version": it_semver,
                "file": "IT_Desk_NotificationAgent.exe",
                "size": os.path.getsize(os.path.join(staging_dir, "IT_Desk_NotificationAgent.exe")),
                "sha256": compute_sha256(os.path.join(staging_dir, "IT_Desk_NotificationAgent.exe"))
            },
            "updater": {
                "version": "1.0.0",
                "file": "AppUpdater.exe",
                "size": os.path.getsize(os.path.join(staging_dir, "AppUpdater.exe")),
                "sha256": compute_sha256(os.path.join(staging_dir, "AppUpdater.exe"))
            },
            "legacy_package": {
                "file": "package.zip",
                "size": os.path.getsize(pkg_zip),
                "sha256": compute_sha256(pkg_zip)
            }
        }
    }
    
    manifest_path = os.path.join(staging_dir, 'release_manifest.json')
    with open(manifest_path, 'w', encoding='utf-8') as f:
        json.dump(manifest, f, indent=2)
    print(f'  -> Release Manifest created with Release ID: {manifest["release_id"]}')

    # Validate staging integrity
    print('  -> Validating staging integrity...')
    for c_name, c_data in manifest['components'].items():
        fname = c_data.get('archive') or c_data.get('file')
        fpath = os.path.join(staging_dir, fname)
        if not os.path.exists(fpath):
            raise RuntimeError(f'Integrity check failed: missing {fname}')
        actual_hash = compute_sha256(fpath)
        expected_hash = c_data.get('archive_sha256') or c_data.get('sha256')
        if actual_hash != expected_hash:
            raise RuntimeError(f'Integrity check failed: hash mismatch for {fname}')
    print('  -> Staging integrity validation PASSED.')

    # Atomic promotion to target_dir
    print(f'[5/5] Atomically Promoting Staging to Target: {target_dir}...')
    os.makedirs(target_dir, exist_ok=True)
    
    # 1. Copy payload files first
    for item in os.listdir(staging_dir):
        if item == 'release_manifest.json':
            continue  # Manifest published LAST!
        s_item = os.path.join(staging_dir, item)
        d_item = os.path.join(target_dir, item)
        if os.path.isdir(s_item):
            shutil.copytree(s_item, d_item, dirs_exist_ok=True)
        else:
            shutil.copy2(s_item, d_item)

    # 2. Publish release_manifest.json as final atomic transaction commit
    shutil.copy2(manifest_path, os.path.join(target_dir, 'release_manifest.json'))
    print('  -> Manifest committed. Release is now ACTIVE!')

    # 3. Mirroring to local repository ONLY when explicitly requested (e.g. production deploy)
    # Never mirror during isolated test / validation builds to prevent triggering updates on live network workstations
    local_sys_res = os.path.join(REPO_ROOT, 'System_Resources')
    if mirror_to_local and os.path.abspath(target_dir) != os.path.abspath(local_sys_res):
        try:
            print(f'  -> Also mirroring release to local repository: {local_sys_res}...')
            os.makedirs(local_sys_res, exist_ok=True)
            for item in os.listdir(staging_dir):
                if item == 'release_manifest.json':
                    continue
                s_item = os.path.join(staging_dir, item)
                d_item = os.path.join(local_sys_res, item)
                if os.path.isdir(s_item):
                    shutil.copytree(s_item, d_item, dirs_exist_ok=True)
                else:
                    shutil.copy2(s_item, d_item)
            shutil.copy2(manifest_path, os.path.join(local_sys_res, 'release_manifest.json'))
            print('  -> Local System_Resources mirror committed.')
        except Exception as ex_mirror:
            print(f'  -> Note: Local mirror copy warning: {ex_mirror}')

    # Cleanup staging
    try:
        shutil.rmtree(staging_dir, ignore_errors=True)
    except:
        pass

    return manifest

def main():
    parser = argparse.ArgumentParser(description='Enterprise IT Application Publisher')
    parser.add_argument('--target-dir', help='Custom destination directory for System_Resources')
    parser.add_argument('--production', action='store_true', help='Publish directly to production network share')
    parser.add_argument('--skip-build', action='store_true', help='Skip building web frontends (use existing dist)')
    parser.add_argument('--mirror-local', action='store_true', help='Also mirror release to repository System_Resources directory')
    args = parser.parse_args()

    target_dir = args.target_dir
    if args.production:
        if os.path.exists(r'\\127.0.0.1\c$\IT_Support_Share'):
            target_dir = PROD_SHARE_PRIMARY
        else:
            target_dir = PROD_SHARE_FALLBACK
        print(f'*** PRODUCTION PUBLISH TARGET: {target_dir} ***')
    elif not target_dir:
        target_dir = DEFAULT_TEST_DIST
        print(f'*** ISOLATED TEST PUBLISH TARGET: {target_dir} ***')

    start_time = time.time()
    print('=' * 75)
    print('       AUTOMATIC RELEASE PUBLISHER')
    print('=' * 75)

    if not args.skip_build:
        if not build_frontends():
            sys.exit(1)
    else:
        print('[1/5] Skipping frontend builds (--skip-build requested).')

    if not compile_binaries():
        sys.exit(1)

    try:
        manifest = package_and_stage(target_dir, mirror_to_local=args.production or args.mirror_local)
    except Exception as e:
        print(f'\n[FATAL ERROR] Release publication aborted: {e}')
        sys.exit(1)

    duration = time.time() - start_time
    print('=' * 75)
    print(f'RELEASE PUBLISHED SUCCESSFULLY in {duration:.1f}s!')
    print(f'Release ID: {manifest["release_id"]}')
    print(f'Components published:')
    for c_name, c_data in manifest['components'].items():
        v = c_data.get('version', 'N/A')
        fn = c_data.get('archive') or c_data.get('file')
        sz = c_data.get('archive_size') or c_data.get('size')
        print(f'  - {c_name:30} : v{v} | {fn} ({sz:,} bytes)')
    print('=' * 75)

if __name__ == '__main__':
    main()
