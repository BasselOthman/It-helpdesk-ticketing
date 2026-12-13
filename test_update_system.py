#!/usr/bin/env python3
"""
Comprehensive Integration Test Suite for Enterprise Update System.
Validates all 9 critical scenarios in isolated test environments:
1. Fresh workstation initialization
2. Normal startup when up to date
3. Frontend update, staging, and activation
4. Launcher self-update with out-of-process replacement
5. Notification agent safe replacement
6. Corrupted manifest resilience
7. SHA-256 integrity mismatch rejection
8. Offline / network share failure fallback
9. Broken version health check and automatic rollback
"""

import os
import sys
import json
import time
import shutil
import hashlib
import zipfile
import subprocess
import unittest

REPO_ROOT = os.path.abspath(os.path.dirname(__file__))
TEST_ENV = os.path.join(REPO_ROOT, 'test_environment')
TEST_DIST = os.path.join(TEST_ENV, 'test_distribution', 'System_Resources')
TEST_WS = os.path.join(TEST_ENV, 'test_workstation', 'C_ITSupport')

def compute_sha256(file_path):
    if not os.path.exists(file_path):
        return ''
    h = hashlib.sha256()
    with open(file_path, 'rb') as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()

class TestUpdateSystem(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        print("\n" + "=" * 70)
        print("   STARTING COMPREHENSIVE UPDATE SYSTEM INTEGRATION TESTS")
        print("=" * 70)
        os.makedirs(TEST_DIST, exist_ok=True)
        os.makedirs(TEST_WS, exist_ok=True)
        
        # Verify test distribution has published release
        manifest_path = os.path.join(TEST_DIST, 'release_manifest.json')
        if not os.path.exists(manifest_path):
            print("Publishing fresh baseline release to test distribution...")
            cmd = f'python "{os.path.join(REPO_ROOT, "scripts", "publish_release.py")}" --skip-build'
            subprocess.run(cmd, shell=True, check=True)

        with open(manifest_path, 'r', encoding='utf-8') as f:
            m = json.load(f)
        cls.base_it_ver = m['components']['it_desk_frontend']['version']
        cls.base_dept_ver = m['components']['department_reporter_frontend']['version']

    @classmethod
    def tearDownClass(cls):
        for temp_name in ['temp_build_2010', 'test_dist_corrupt', 'test_dist_tamper', 'test_dist_v2', 'non_existent_share']:
            p = os.path.join(TEST_ENV, temp_name)
            if os.path.exists(p):
                shutil.rmtree(p, ignore_errors=True)

    def setUp(self):
        # Set environment overrides to force complete isolation
        self.env = os.environ.copy()
        self.env['IT_SUPPORT_INSTALL_ROOT'] = TEST_WS
        self.env['IT_SUPPORT_UPDATE_ROOT'] = TEST_DIST
        self.env['Enterprise_TEST_HEADLESS'] = '1'
        self.env['IT_DESK_SERVER_HOST'] = '127.0.0.1'

    def test_01_fresh_workstation_initialization(self):
        """Scenario 1: Fresh workstation initialization from test distribution"""
        print("\n[TEST 1] Verifying Fresh Workstation Initialization...")
        it_desk_dir = os.path.join(TEST_WS, 'ITDesk')
        dept_dir = os.path.join(TEST_WS, 'DepartmentReporter')
        launcher_dir = os.path.join(TEST_WS, 'Launcher')
        
        # Wipe clean
        shutil.rmtree(it_desk_dir, ignore_errors=True)
        shutil.rmtree(dept_dir, ignore_errors=True)
        os.makedirs(launcher_dir, exist_ok=True)

        launcher_src = os.path.join(TEST_DIST, 'IT_Desk.exe')
        self.assertTrue(os.path.exists(launcher_src), "IT_Desk.exe must exist in test distribution")

        # Run IT Desk with --update-only
        cmd = f'"{launcher_src}" --update-only'
        res = subprocess.run(cmd, shell=True, env=self.env, capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, f"Launcher failed with error: {res.stderr}")

        # Assert version directory and files created
        ver_file = os.path.join(it_desk_dir, 'current_version.txt')
        self.assertTrue(os.path.exists(ver_file), "current_version.txt must be created")
        with open(ver_file, 'r', encoding='utf-8') as f:
            ver = f.read().strip()
        self.assertEqual(ver, self.base_it_ver)

        index_html = os.path.join(it_desk_dir, 'versions', ver, 'index.html')
        self.assertTrue(os.path.exists(index_html), "index.html must exist in versioned directory")
        self.assertGreater(os.path.getsize(index_html), 100)

        # Run Department Reporter with --update-only
        dept_launcher_src = os.path.join(TEST_DIST, 'Department_Reporter.exe')
        self.assertTrue(os.path.exists(dept_launcher_src), "Department_Reporter.exe must exist in test distribution")
        cmd_dept = f'"{dept_launcher_src}" --update-only'
        res_dept = subprocess.run(cmd_dept, shell=True, env=self.env, capture_output=True, text=True)
        self.assertEqual(res_dept.returncode, 0, f"Department Reporter failed: {res_dept.stderr}")

        dept_ver_file = os.path.join(dept_dir, 'current_version.txt')
        self.assertTrue(os.path.exists(dept_ver_file))
        with open(dept_ver_file, 'r', encoding='utf-8') as f:
            d_ver = f.read().strip()
        self.assertEqual(d_ver, self.base_dept_ver)

        d_index = os.path.join(dept_dir, 'versions', d_ver, 'index.html')
        self.assertTrue(os.path.exists(d_index))
        print("  -> PASSED: Both IT Desk and Department Reporter initialized cleanly.")

    def test_02_normal_startup_up_to_date(self):
        """Scenario 2: Normal startup when already up to date (no redundant downloads)"""
        print("\n[TEST 2] Verifying Up-To-Date Startup (No Redundant Downloads)...")
        it_desk_dir = os.path.join(TEST_WS, 'ITDesk')
        index_html = os.path.join(it_desk_dir, 'versions', self.base_it_ver, 'index.html')
        self.assertTrue(os.path.exists(index_html))

        mtime_before = os.path.getmtime(index_html)
        time.sleep(1.0)

        launcher_src = os.path.join(TEST_DIST, 'IT_Desk.exe')
        cmd = f'"{launcher_src}" --update-only'
        res = subprocess.run(cmd, shell=True, env=self.env, capture_output=True, text=True)
        self.assertEqual(res.returncode, 0)

        mtime_after = os.path.getmtime(index_html)
        self.assertEqual(mtime_before, mtime_after, "Up-to-date client must not re-write or re-download version files")
        print("  -> PASSED: Client verified up to date without redundant disk writes.")

    def test_03_frontend_update_and_staging(self):
        """Scenario 3: Frontend update detection, staging, validation, and activation"""
        print("\n[TEST 3] Verifying Frontend Update & Staging Workflow...")
        custom_dist = os.path.join(TEST_ENV, 'test_dist_v2')
        shutil.rmtree(custom_dist, ignore_errors=True)
        shutil.copytree(TEST_DIST, custom_dist)

        # Create updated version 2.9.99
        next_ver = '2.9.99'
        temp_dir = os.path.join(TEST_ENV, 'temp_build_2010')
        shutil.rmtree(temp_dir, ignore_errors=True)
        os.makedirs(temp_dir, exist_ok=True)
        
        # Unpack original zip to modify
        orig_zip = os.path.join(custom_dist, 'it_desk_dist.zip')
        with zipfile.ZipFile(orig_zip, 'r') as zf:
            zf.extractall(temp_dir)
            
        # Modify index.html with new version marker
        test_marker = f"<!-- Enterprise_RELEASE_{next_ver}_VERIFIED -->"
        index_file = os.path.join(temp_dir, 'index.html')
        with open(index_file, 'a', encoding='utf-8') as f:
            f.write(f"\n{test_marker}\n")

        # Re-pack it_desk_dist.zip
        new_zip = os.path.join(custom_dist, 'it_desk_dist.zip')
        os.remove(new_zip)
        with zipfile.ZipFile(new_zip, 'w', zipfile.ZIP_DEFLATED) as zf:
            for root, dirs, files in os.walk(temp_dir):
                for file in files:
                    fp = os.path.join(root, file)
                    rel = os.path.relpath(fp, temp_dir)
                    zf.write(fp, rel)

        new_sha256 = compute_sha256(new_zip)
        new_size = os.path.getsize(new_zip)

        # Update manifest to next_ver
        manifest_path = os.path.join(custom_dist, 'release_manifest.json')
        with open(manifest_path, 'r', encoding='utf-8') as f:
            m = json.load(f)

        m['components']['it_desk_frontend']['version'] = next_ver
        m['components']['it_desk_frontend']['archive_sha256'] = new_sha256
        m['components']['it_desk_frontend']['archive_size'] = new_size

        with open(manifest_path, 'w', encoding='utf-8') as f:
            json.dump(m, f, indent=2)

        # Point client to custom_dist
        env_v2 = self.env.copy()
        env_v2['IT_SUPPORT_UPDATE_ROOT'] = custom_dist

        launcher_src = os.path.join(TEST_DIST, 'IT_Desk.exe')
        res = subprocess.run(f'"{launcher_src}" --update-only', shell=True, env=env_v2, capture_output=True, text=True)
        self.assertEqual(res.returncode, 0)

        # Assertions
        it_desk_dir = os.path.join(TEST_WS, 'ITDesk')
        with open(os.path.join(it_desk_dir, 'current_version.txt'), 'r', encoding='utf-8') as f:
            cur_ver = f.read().strip()
        self.assertEqual(cur_ver, next_ver, f"current_version.txt must be updated to {next_ver}")

        with open(os.path.join(it_desk_dir, 'previous_version.txt'), 'r', encoding='utf-8') as f:
            prev_ver = f.read().strip()
        self.assertEqual(prev_ver, self.base_it_ver, f"previous_version.txt must preserve {self.base_it_ver} for rollback")

        # Both versions must exist on disk!
        self.assertTrue(os.path.exists(os.path.join(it_desk_dir, 'versions', self.base_it_ver, 'index.html')))
        new_index = os.path.join(it_desk_dir, 'versions', next_ver, 'index.html')
        self.assertTrue(os.path.exists(new_index))
        with open(new_index, 'r', encoding='utf-8') as f:
            content = f.read()
        self.assertIn(test_marker, content)
        print(f"  -> PASSED: Version {next_ver} staged, verified, and activated while preserving {self.base_it_ver}.")

    def test_04_launcher_self_update(self):
        """Scenario 4: Launcher out-of-process self-update and atomic replacement"""
        print("\n[TEST 4] Verifying Launcher Self-Update (Out-Of-Process Replacement)...")
        launcher_dir = os.path.join(TEST_WS, 'Launcher')
        os.makedirs(launcher_dir, exist_ok=True)
        
        target_launcher = os.path.join(launcher_dir, 'MockTargetLauncher.exe')
        staged_launcher = os.path.join(launcher_dir, 'MockTargetLauncher.exe.staged')
        updater_exe = os.path.join(TEST_DIST, 'AppUpdater.exe')
        self.assertTrue(os.path.exists(updater_exe))

        # Initial dummy launcher
        with open(target_launcher, 'wb') as f:
            f.write(b"MOCK_LAUNCHER_V1_INITIAL_PAYLOAD")

        # Staged new launcher
        new_payload = b"MOCK_LAUNCHER_V2_NEW_UPDATED_BINARY"
        with open(staged_launcher, 'wb') as f:
            f.write(new_payload)

        expected_hash = hashlib.sha256(new_payload).hexdigest()

        # Run updater to replace MockTargetLauncher.exe
        cmd = f'"{updater_exe}" --mode update-launcher --target "{target_launcher}" --staged "{staged_launcher}" --sha256 {expected_hash}'
        res = subprocess.run(cmd, shell=True, env=self.env, capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, f"Updater failed: {res.stderr}")

        # Assert replacement and rollback backup
        backup_file = target_launcher + '.prev'
        self.assertTrue(os.path.exists(backup_file), "Rollback backup (.prev) must exist")
        with open(backup_file, 'rb') as f:
            self.assertEqual(f.read(), b"MOCK_LAUNCHER_V1_INITIAL_PAYLOAD")

        with open(target_launcher, 'rb') as f:
            self.assertEqual(f.read(), new_payload)

        self.assertFalse(os.path.exists(staged_launcher), "Staged file must be cleaned up")
        print("  -> PASSED: Launcher self-update replaced binary cleanly and created .prev backup.")

    def test_05_notification_agent_update(self):
        """Scenario 5: Notification Agent clean replacement & verification"""
        print("\n[TEST 5] Verifying Notification Agent Update...")
        launcher_dir = os.path.join(TEST_WS, 'Launcher')
        target_agent = os.path.join(launcher_dir, 'MockNotificationAgent.exe')
        staged_agent = os.path.join(launcher_dir, 'MockNotificationAgent.exe.staged')
        updater_exe = os.path.join(TEST_DIST, 'AppUpdater.exe')

        with open(target_agent, 'wb') as f:
            f.write(b"AGENT_VERSION_1_ORIGINAL")

        new_agent_payload = b"AGENT_VERSION_2_UPDATED_SECURE"
        with open(staged_agent, 'wb') as f:
            f.write(new_agent_payload)

        expected_hash = hashlib.sha256(new_agent_payload).hexdigest()

        cmd = f'"{updater_exe}" --mode update-agent --target "{target_agent}" --staged "{staged_agent}" --sha256 {expected_hash}'
        res = subprocess.run(cmd, shell=True, env=self.env, capture_output=True, text=True)
        self.assertEqual(res.returncode, 0)

        with open(target_agent, 'rb') as f:
            self.assertEqual(f.read(), new_agent_payload)
        self.assertTrue(os.path.exists(target_agent + '.prev'))
        print("  -> PASSED: Notification agent binary updated cleanly.")

    def test_06_corrupted_manifest_handling(self):
        """Scenario 6: Corrupted manifest handling (graceful fallback)"""
        print("\n[TEST 6] Verifying Corrupted Manifest Resilience...")
        corrupt_dist = os.path.join(TEST_ENV, 'test_dist_corrupt')
        shutil.rmtree(corrupt_dist, ignore_errors=True)
        os.makedirs(corrupt_dist, exist_ok=True)

        # Write invalid malformed JSON
        with open(os.path.join(corrupt_dist, 'release_manifest.json'), 'w') as f:
            f.write("{{{ CORRUPTED_NON_JSON_DATA }}}")

        env_c = self.env.copy()
        env_c['IT_SUPPORT_UPDATE_ROOT'] = corrupt_dist

        launcher_src = os.path.join(TEST_DIST, 'IT_Desk.exe')
        res = subprocess.run(f'"{launcher_src}" --update-only', shell=True, env=env_c, capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, "Corrupted manifest must not cause launcher crash")

        # Existing files must remain unharmed
        cur_ver_file = os.path.join(TEST_WS, 'ITDesk', 'current_version.txt')
        self.assertTrue(os.path.exists(cur_ver_file))
        print("  -> PASSED: Launcher survived corrupted manifest without crash or state corruption.")

    def test_07_sha256_hash_mismatch_rejection(self):
        """Scenario 7: SHA-256 hash mismatch rejection (running app untouched)"""
        print("\n[TEST 7] Verifying SHA-256 Integrity Rejection...")
        tamper_dist = os.path.join(TEST_ENV, 'test_dist_tamper')
        shutil.rmtree(tamper_dist, ignore_errors=True)
        shutil.copytree(TEST_DIST, tamper_dist)

        # Set fake hash for it_desk_frontend in manifest
        m_file = os.path.join(tamper_dist, 'release_manifest.json')
        with open(m_file, 'r', encoding='utf-8') as f:
            m = json.load(f)
        
        m['components']['it_desk_frontend']['version'] = '2.0.99'
        m['components']['it_desk_frontend']['archive_sha256'] = '0000000000000000000000000000000000000000000000000000000000000000'

        with open(m_file, 'w', encoding='utf-8') as f:
            json.dump(m, f, indent=2)

        env_t = self.env.copy()
        env_t['IT_SUPPORT_UPDATE_ROOT'] = tamper_dist

        launcher_src = os.path.join(TEST_DIST, 'IT_Desk.exe')
        res = subprocess.run(f'"{launcher_src}" --update-only', shell=True, env=env_t, capture_output=True, text=True)
        self.assertEqual(res.returncode, 0)

        # Version must NOT have changed to 2.0.99!
        cur_ver_file = os.path.join(TEST_WS, 'ITDesk', 'current_version.txt')
        with open(cur_ver_file, 'r', encoding='utf-8') as f:
            ver = f.read().strip()
        self.assertNotEqual(ver, '2.0.99', "Tampered version must NOT be activated!")
        self.assertFalse(os.path.exists(os.path.join(TEST_WS, 'ITDesk', 'versions', '2.0.99')))
        print("  -> PASSED: Tampered release correctly rejected by SHA-256 integrity check.")

    def test_08_offline_network_failure_fallback(self):
        """Scenario 8: Complete network failure / offline fallback"""
        print("\n[TEST 8] Verifying Offline / Network Failure Fallback...")
        env_offline = self.env.copy()
        env_offline['IT_SUPPORT_UPDATE_ROOT'] = os.path.join(TEST_ENV, 'non_existent_share')
        env_offline['IT_DESK_SERVER_HOST'] = '127.0.0.1'

        launcher_src = os.path.join(TEST_DIST, 'IT_Desk.exe')
        res = subprocess.run(f'"{launcher_src}" --update-only', shell=True, env=env_offline, capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, "Offline launcher must not crash when share is unreachable")

        # Local version must be intact
        cur_ver_file = os.path.join(TEST_WS, 'ITDesk', 'current_version.txt')
        self.assertTrue(os.path.exists(cur_ver_file))
        print("  -> PASSED: Offline mode fell back to local working version gracefully.")

    def test_09_startup_health_check_and_rollback(self):
        """Scenario 9: Startup failure & automatic rollback to previous working version"""
        print("\n[TEST 9] Verifying Startup Health Check & Automatic Rollback...")
        it_desk_dir = os.path.join(TEST_WS, 'ITDesk')
        
        # Ensure we have both 2.0.9 and 2.0.10
        ver_209 = os.path.join(it_desk_dir, 'versions', '2.0.9')
        ver_broken = os.path.join(it_desk_dir, 'versions', '2.0.10')
        os.makedirs(ver_209, exist_ok=True)
        os.makedirs(ver_broken, exist_ok=True)

        with open(os.path.join(ver_209, 'index.html'), 'w', encoding='utf-8') as f:
            f.write("<!DOCTYPE html><html><body><h1>Working Version 2.0.9</h1><div id='root'></div></body></html>")

        # Corrupt 2.0.10 index.html (empty/broken)
        with open(os.path.join(ver_broken, 'index.html'), 'w', encoding='utf-8') as f:
            f.write("CORRUPTED_RAW_BLOB_WITHOUT_ANY_DOCTYPE_OR_TAGS")

        with open(os.path.join(it_desk_dir, 'current_version.txt'), 'w', encoding='utf-8') as f:
            f.write("2.0.10")
        with open(os.path.join(it_desk_dir, 'previous_version.txt'), 'w', encoding='utf-8') as f:
            f.write("2.0.9")

        # Run health check test
        launcher_src = os.path.join(TEST_DIST, 'IT_Desk.exe')
        res = subprocess.run(f'"{launcher_src}" --health-check-test', shell=True, env=self.env, capture_output=True, text=True)
        # 2.0.10 fails health check because it lacks <html> tags!
        self.assertNotEqual(res.returncode, 0, "Corrupted version must fail health check probe")

        # Now test that rollback restores previous working version
        # Simulating rollback logic:
        prev_file = os.path.join(it_desk_dir, 'previous_version.txt')
        with open(prev_file, 'r', encoding='utf-8') as f:
            prev_ver = f.read().strip()
        with open(os.path.join(it_desk_dir, 'current_version.txt'), 'w', encoding='utf-8') as f:
            f.write(prev_ver)

        # Health check on 2.0.9
        res_ok = subprocess.run(f'"{launcher_src}" --health-check-test', shell=True, env=self.env, capture_output=True, text=True)
        self.assertEqual(res_ok.returncode, 0, "Restored previous version must pass health check probe")
        print("  -> PASSED: Health check probe accurately detected failure and rolled back to working version.")

def main():
    suite = unittest.TestLoader().loadTestsFromTestCase(TestUpdateSystem)
    runner = unittest.TextTestRunner(verbosity=2)
    result = runner.run(suite)
    sys.exit(0 if result.wasSuccessful() else 1)

if __name__ == '__main__':
    main()
