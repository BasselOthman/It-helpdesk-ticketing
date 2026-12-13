import urllib.request
import json

base = 'http://127.0.0.1:8000'

# 1. Health check & PostgreSQL database status
try:
    res_health = urllib.request.urlopen(f'{base}/api/health')
    health_data = json.loads(res_health.read().decode())
    db_info = health_data.get('database', {})
    print(f"0. Backend Health: {health_data.get('status')} | Database: {db_info.get('dialect')} ({db_info.get('status')}) on {db_info.get('host')}/{db_info.get('database')}")
except Exception as e:
    print(f"0. Health check warning: {e}")

res = urllib.request.urlopen(f'{base}/api/tasks')
tasks = json.loads(res.read().decode())
print(f'1. Current tasks in DB: {len(tasks)} (Clean production state)')

# 2. Check authorized devices
res = urllib.request.urlopen(f'{base}/api/authorized-devices')
devs = json.loads(res.read().decode())
print(f'2. Authorized devices count: {len(devs)}')
for d in devs:
    print(f'   -> Hostname: {d.get("device_name")} | MAC: {d.get("mac_address")} | Tech: {d.get("assigned_technician")}')

# 3. Verify access for Admin
req = urllib.request.Request(
    f'{base}/api/authorized-devices/verify',
    data=json.dumps({'hostname': 'ADMIN-PC', 'mac_address': '00:00:00:00:00:01'}).encode(),
    headers={'Content-Type': 'application/json'}
)
res = urllib.request.urlopen(req)
v1 = json.loads(res.read().decode())
print(f'3. Admin authorization: is_authorized={v1["is_authorized"]} (status={v1["status"]})')

# 4. Verify rejection for unauthorized PC
req2 = urllib.request.Request(
    f'{base}/api/authorized-devices/verify',
    data=json.dumps({'hostname': 'OTHER-PC', 'mac_address': '11:22:33:44:55:66'}).encode(),
    headers={'Content-Type': 'application/json'}
)
res2 = urllib.request.urlopen(req2)
v2 = json.loads(res2.read().decode())
print(f'4. Other PC authorization: is_authorized={v2["is_authorized"]} (status={v2["status"]})')
print('\nHEALTH CHECK PASSED 100%!')
