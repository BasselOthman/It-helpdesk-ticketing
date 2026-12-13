import urllib.request
import json

BASE_URL = "http://127.0.0.1:8000"

def login(username, password):
    req = urllib.request.Request(
        f"{BASE_URL}/api/auth/login",
        data=json.dumps({"username": username, "password": password}).encode("utf-8"),
        headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode("utf-8"))

# 1. Login as Admin
auth_data = login("admin", "Admin@123")
token = auth_data["access_token"]
headers = {
    "Authorization": f"Bearer {token}",
    "Content-Type": "application/json"
}
print(f"Logged in as: {auth_data['user']['username']} (Admin: {auth_data['user'].get('is_admin')})")

# 2. Get Users
req = urllib.request.Request(f"{BASE_URL}/api/admin/users", headers=headers)
with urllib.request.urlopen(req) as resp:
    users = json.loads(resp.read().decode("utf-8"))

active = [u for u in users if u.get("is_active") is not False]
deactivated = [u for u in users if u.get("is_active") is False]
print(f"Initial State: {len(active)} Active Accounts, {len(deactivated)} Deactivated Accounts")

# 3. Create a temporary user to test deactivation and restoration
test_uname = "temp_deact_test"
create_req = urllib.request.Request(
    f"{BASE_URL}/api/admin/users",
    data=json.dumps({
        "username": test_uname,
        "full_name": "Temporary Test Employee",
        "department": "Administration",
        "role": "Test Clerk",
        "email": "test@example.com",
        "is_admin": False
    }).encode("utf-8"),
    headers=headers,
    method="POST"
)
try:
    with urllib.request.urlopen(create_req) as resp:
        created_user = json.loads(resp.read().decode("utf-8"))
        print(f"Created test user: {created_user['username']} (ID: {created_user['id']})")
        user_id = created_user["id"]
except Exception as e:
    # If already exists, find ID
    matching = [u for u in users if u["username"] == test_uname]
    user_id = matching[0]["id"]
    print(f"User already exists, ID: {user_id}")

# 4. Deactivate the user (Soft Delete)
deact_req = urllib.request.Request(
    f"{BASE_URL}/api/admin/users/{user_id}",
    headers=headers,
    method="DELETE"
)
with urllib.request.urlopen(deact_req) as resp:
    deact_res = json.loads(resp.read().decode("utf-8"))
    print("Deactivation response:", deact_res)

# 5. Verify it moved to deactivated section
with urllib.request.urlopen(urllib.request.Request(f"{BASE_URL}/api/admin/users", headers=headers)) as resp:
    users_after_deact = json.loads(resp.read().decode("utf-8"))

test_user_status = [u for u in users_after_deact if u["id"] == user_id][0]
print(f"Test user active status after deactivation: is_active={test_user_status.get('is_active')}")
assert test_user_status.get("is_active") == False, "User should be deactivated!"
print(">>> Verified: User successfully moved to Deactivated Accounts!")

# 6. Reactivate the user via PUT /api/admin/users/{user_id}/status
react_req = urllib.request.Request(
    f"{BASE_URL}/api/admin/users/{user_id}/status",
    data=json.dumps({"is_active": True}).encode("utf-8"),
    headers=headers,
    method="PUT"
)
with urllib.request.urlopen(react_req) as resp:
    react_res = json.loads(resp.read().decode("utf-8"))
    print("Reactivation response:", react_res)

# 7. Verify it moved back to active section
with urllib.request.urlopen(urllib.request.Request(f"{BASE_URL}/api/admin/users", headers=headers)) as resp:
    users_after_react = json.loads(resp.read().decode("utf-8"))

test_user_status2 = [u for u in users_after_react if u["id"] == user_id][0]
print(f"Test user active status after reactivation: is_active={test_user_status2.get('is_active')}")
assert test_user_status2.get("is_active") == True, "User should be active!"
print(">>> Verified: User successfully restored back to Active Accounts!")

# 8. Clean up: permanently delete the unreferenced test user
del_req = urllib.request.Request(
    f"{BASE_URL}/api/admin/users/{user_id}?permanent=true",
    headers=headers,
    method="DELETE"
)
with urllib.request.urlopen(del_req) as resp:
    del_res = json.loads(resp.read().decode("utf-8"))
    print("Cleanup response:", del_res)

print("\nALL DEACTIVATION & RESTORATION TESTS PASSED SUCCESSFULLY!")
