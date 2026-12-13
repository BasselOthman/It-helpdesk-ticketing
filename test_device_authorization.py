from starlette.testclient import TestClient
from backend.app.main import app
from backend.app.database import get_db, SessionLocal
from backend.app.models import AuthorizedDevice

def test_device_authorization_flow():
    client = TestClient(app)

    # 1. Clean up any existing authorized devices for testing
    db = SessionLocal()
    db.query(AuthorizedDevice).delete()
    db.commit()
    db.close()

    # 2. Verify bootstrap mode when table is empty
    res = client.post("/api/authorized-devices/verify", json={
        "hostname": "ANY-PC",
        "mac_address": "AA:BB:CC:DD:EE:FF"
    })
    assert res.status_code == 200
    data = res.json()
    assert data["is_authorized"] is True
    assert data["status"] == "bootstrap"
    print(" Bootstrap mode verified (empty registry allows initial admin access)")

    # 3. Add an authorized device by Hostname only
    res = client.post("/api/authorized-devices", json={
        "device_name": "IT-DESK-ABDULLAH",
        "assigned_technician": "Abdullah",
        "notes": "Abdullah's primary workstation"
    })
    assert res.status_code == 200
    abdullah_device = res.json()
    assert abdullah_device["device_name"] == "IT-DESK-ABDULLAH"
    assert abdullah_device["assigned_technician"] == "Abdullah"
    print(" Added authorized device by Hostname successfully")

    # 4. Add an authorized device by MAC address only
    res = client.post("/api/authorized-devices", json={
        "mac_address": "00:1A:2B:3C:4D:5E",
        "assigned_technician": "Manar",
        "notes": "Manar's laptop via WiFi"
    })
    assert res.status_code == 200
    manar_device = res.json()
    assert manar_device["mac_address"] == "00:1A:2B:3C:4D:5E"
    assert manar_device["assigned_technician"] == "Manar"
    print(" Added authorized device by MAC Address successfully")

    # 5. Add device by BOTH Hostname and MAC
    res = client.post("/api/authorized-devices", json={
        "device_name": "IT-TECH-admin",
        "mac_address": "11-22-33-44-55-66",
        "assigned_technician": "Admin",
        "notes": "Admin's dual-boot PC"
    })
    assert res.status_code == 200
    admin_device = res.json()
    assert admin_device["device_name"] == "IT-TECH-admin"
    # Should normalize dashed MAC to colons
    assert admin_device["mac_address"] == "11:22:33:44:55:66"
    print(" Added authorized device with both Hostname and normalized MAC")

    # 6. Verify list of authorized devices
    res = client.get("/api/authorized-devices")
    assert res.status_code == 200
    devices = res.json()
    assert len(devices) == 3
    print(f" Listed {len(devices)} authorized devices")

    # 7. Check authorization for Abdullah (matches by hostname, case-insensitive)
    res = client.post("/api/authorized-devices/verify", json={
        "hostname": "it-desk-abdullah",
        "mac_address": "99:99:99:99:99:99"  # MAC doesn't match, but hostname does!
    })
    assert res.status_code == 200
    data = res.json()
    assert data["is_authorized"] is True
    assert data["status"] == "authorized"
    assert data["matched_by"] == "device_name"
    print(" Verified access granted by Hostname match (even with unknown MAC)")

    # 8. Check authorization for Manar (matches by MAC, hostname unknown)
    res = client.post("/api/authorized-devices/verify", json={
        "hostname": "UNKNOWN-LAPTOP-123",
        "mac_address": "00-1a-2b-3c-4d-5e"  # different casing/dashes
    })
    assert res.status_code == 200
    data = res.json()
    assert data["is_authorized"] is True
    assert data["status"] == "authorized"
    assert data["matched_by"] == "mac_address"
    print(" Verified access granted by MAC Address match (normalized matching)")

    # 9. Check authorization for an unauthorized computer
    res = client.post("/api/authorized-devices/verify", json={
        "hostname": "ACCOUNTING-PC-01",
        "mac_address": "FE:DC:BA:98:76:54"
    })
    assert res.status_code == 200
    data = res.json()
    assert data["is_authorized"] is False
    assert data["status"] == "unauthorized"
    print(" Verified unauthorized computer is strictly blocked")

    # 10. Remove device and ensure access is revoked
    res = client.delete(f"/api/authorized-devices/{abdullah_device['id']}")
    assert res.status_code == 200
    print(" Successfully removed Abdullah's device")

    # Re-verify Abdullah now gets blocked
    res = client.post("/api/authorized-devices/verify", json={
        "hostname": "it-desk-abdullah"
    })
    assert res.status_code == 200
    data = res.json()
    assert data["is_authorized"] is False
    assert data["status"] == "unauthorized"
    print(" Verified revoked device is immediately blocked from access")

    # 11. Test validation error when neither hostname nor MAC is provided
    res = client.post("/api/authorized-devices", json={
        "notes": "Empty device"
    })
    assert res.status_code == 400
    print(" Verified validation rejects empty device name AND mac address")

if __name__ == "__main__":
    test_device_authorization_flow()
    print("\nALL AUTHORIZATION TESTS PASSED SUCCESSFULLY!")
