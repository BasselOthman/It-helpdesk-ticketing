import asyncio
import json
import uuid
import sys
import sqlite3
import websockets
import httpx

BASE_URL = "http://127.0.0.1:8000"
WS_URL = "ws://127.0.0.1:8000/ws"

async def test_full_scenario():
    print("=================================================================")
    print("       IT DESK SYSTEM — 4-COMPUTER FULL INTEGRATION TEST        ")
    print("=================================================================")

    # 1. Start 4 simulated IT Notification Agents over WebSockets
    pc_workstations = [
        {"id": "IT-PC-01-ABDULLAH", "name": "Abdullah", "role": "Senior in IT Dept"},
        {"id": "IT-PC-02-MANAR", "name": "Manar", "role": "IT Support Specialist"},
        {"id": "IT-PC-03-admin", "name": "Admin", "role": "IT Support Specialist"},
        {"id": "IT-PC-04-ITTEAM", "name": "IT Team", "role": "IT Support Queue"}
    ]

    sockets = {}
    received_events = {pc["id"]: [] for pc in pc_workstations}

    async def agent_listener(ws_id, ws):
        try:
            while True:
                msg = await ws.recv()
                data = json.loads(msg)
                received_events[ws_id].append(data)
        except Exception:
            pass

    listener_tasks = []
    print("\n[Step 1] Connecting all 4 IT Notification Agents to Central Backend...")
    for pc in pc_workstations:
        ws = await websockets.connect(WS_URL)
        sockets[pc["id"]] = ws
        t = asyncio.create_task(agent_listener(pc["id"], ws))
        listener_tasks.append(t)
        # Register workstation
        async with httpx.AsyncClient() as client:
            await client.post(f"{BASE_URL}/api/workstation/register", json={
                "workstation_id": pc["id"],
                "hostname": pc["id"].split("-")[1],
                "assigned_tech": pc["name"]
            })
    print("  -> All 4 IT notification agents connected and registered successfully.")

    # 2. Main IT Desk window is closed on all 4 PCs (agents only running)
    print("\n[Step 2] Main IT Desk window is closed on all 4 computers. Agents listening in background.")

    # 3. Department Reporter submits a problem
    print("\n[Step 3] Accounting employee Ahmed Mohamed submits problem via Department Reporter...")
    test_idempotency_key = str(uuid.uuid4())
    report_payload = {
        "emp_name": "Ahmed Mohamed",
        "department": "Accounting",
        "device_type": "Printer",
        "device_name": "Office Printer 02",
        "problem_title": "Printer not working",
        "problem_description": "Accounting team cannot print urgent checks. Roller jam & toner empty on tray 2.",
        "location": "Building A, 2nd Floor, Room 204",
        "contact_info": "Ext. 204 / ahmed.mohamed@company.com",
        "priority": "High",
        "idempotency_key": test_idempotency_key
    }

    async with httpx.AsyncClient() as client:
        res = await client.post(f"{BASE_URL}/api/department-reports", json=report_payload)
        assert res.status_code == 200, f"Submit failed: {res.text}"
        report_resp = res.json()

    task_number = report_resp["task_number"]
    task_id = report_resp["task_id"]
    notification_id = report_resp["notification_id"]
    print(f"  -> Report successfully created Ticket #{task_number} (Notification ID: {notification_id})")

    # Give WebSocket a split-second to propagate
    await asyncio.sleep(0.3)

    # 4. Confirm ALL 4 IT computers received the notification
    print("\n[Step 4] Checking real-time notification broadcast on all 4 IT computers:")
    for pc in pc_workstations:
        events = received_events[pc["id"]]
        notif_events = [e for e in events if e.get("event") in ("notification.created", "task.created")]
        assert len(notif_events) > 0, f"PC {pc['id']} did not receive notification!"
        print(f"  -> [PASS] {pc['id']} ({pc['name']}) received notification event for #{task_number}")

    # 5. Confirm ticket information is accurate
    async with httpx.AsyncClient() as client:
        res = await client.get(f"{BASE_URL}/api/tasks")
        all_tasks = res.json()
        target_task = next((t for t in all_tasks if t["task_number"] == task_number), None)
        assert target_task is not None
        assert target_task["emp_name"] == "Ahmed Mohamed"
        assert target_task["department"] == "Accounting"
        assert target_task["device_type"] == "Printer"
        assert target_task["device_name"] == "Office Printer 02"
        assert target_task["source"] == "Department Reporter"
        assert target_task["status"] == "New"
        print(f"  -> [PASS] Database ticket #{task_number} accurately holds source='{target_task['source']}', emp_name='{target_task['emp_name']}', status='{target_task['status']}'")

    # 6. Duplicate prevention test
    print("\n[Step 5] Testing duplicate prevention (accidental double submit from Department Reporter)...")
    async with httpx.AsyncClient() as client:
        dup_res = await client.post(f"{BASE_URL}/api/department-reports", json=report_payload)
        assert dup_res.status_code == 200
        dup_data = dup_res.json()
        assert dup_data["task_number"] == task_number
        assert "idempotent" in dup_data["message"] or "previously received" in dup_data["message"]
        print("  -> [PASS] Idempotency check prevented duplicate ticket creation.")

    # 7. Independent Acknowledgment Test
    print("\n[Step 6] Testing independent per-workstation acknowledgment...")
    print("  -> Acknowledging notification on IT PC 1 (Abdullah)...")
    async with httpx.AsyncClient() as client:
        ack_res = await client.post(f"{BASE_URL}/api/notifications/{notification_id}/acknowledge", json={
            "workstation_id": "IT-PC-01-ABDULLAH",
            "acknowledged_by": "Abdullah"
        })
        assert ack_res.status_code == 200

        # Verify pending list for PC 1 is 0
        p1 = (await client.get(f"{BASE_URL}/api/notifications/pending?workstation_id=IT-PC-01-ABDULLAH")).json()
        assert not any(n["id"] == notification_id for n in p1)
        print("  -> [PASS] IT PC 1 pending alerts: 0 (Acknowledged)")

        # Verify pending list for PC 2, 3, 4 STILL has it unacknowledged!
        for pc_id in ["IT-PC-02-MANAR", "IT-PC-03-admin", "IT-PC-04-ITTEAM"]:
            p = (await client.get(f"{BASE_URL}/api/notifications/pending?workstation_id={pc_id}")).json()
            assert any(n["id"] == notification_id for n in p)
            print(f"  -> [PASS] {pc_id} pending alerts: STILL UNACKNOWLEDGED (remains in queue until dismissed locally)")

    # 8. Offline Catch-Up & Disconnect Recovery Test
    print("\n[Step 7] Testing Offline Catch-Up (IT PC 3 turned off/disconnected, then turned back on)...")
    # Close socket 3 (simulate turning off IT PC 3)
    await sockets["IT-PC-03-admin"].close()
    print("  -> IT PC 3 (Admin) disconnected from LAN / powered off.")

    # Another report arrives while IT PC 3 is off
    async with httpx.AsyncClient() as client:
        off_res = await client.post(f"{BASE_URL}/api/department-reports", json={
            "emp_name": "Mona Zaki",
            "department": "HR",
            "device_type": "Laptop",
            "device_name": "HR-NB-02",
            "problem_title": "Wi-Fi connection keeps dropping",
            "problem_description": "Cannot maintain VPN connection on laptop.",
            "priority": "Medium",
            "idempotency_key": str(uuid.uuid4())
        })
        second_ticket = off_res.json()["task_number"]
        second_notif_id = off_res.json()["notification_id"]
    print(f"  -> Department Reporter submitted Ticket #{second_ticket} while PC 3 was offline.")

    # IT PC 3 starts up or reconnects
    print("  -> IT PC 3 powers on and starts Notification Agent...")
    ws3 = await websockets.connect(WS_URL)
    sockets["IT-PC-03-admin"] = ws3

    # On startup/reconnect, agent queries pending notifications for its workstation
    async with httpx.AsyncClient() as client:
        pending_pc3 = (await client.get(f"{BASE_URL}/api/notifications/pending?workstation_id=IT-PC-03-admin")).json()
        found_first = any(n["id"] == notification_id for n in pending_pc3)
        found_second = any(n["id"] == second_notif_id for n in pending_pc3)
        assert found_first and found_second
        print(f"  -> [PASS] IT PC 3 successfully retrieved BOTH missed tickets (#{task_number} and #{second_ticket}) on reconnect!")

    # 9. Full Ticket Lifecycle: Start -> In Progress -> Complete
    print("\n[Step 8] Testing full IT Desk workflow synchronization...")
    # Mohamed starts working on Ticket #task_number
    async with httpx.AsyncClient() as client:
        start_res = await client.post(f"{BASE_URL}/api/tasks/{task_id}/start", json={
            "employee_name": "Manar",
            "workstation": "IT-PC-02-MANAR"
        })
        assert start_res.status_code == 200
        started_task = start_res.json()
        assert started_task["status"] == "In Progress"
        assert started_task["handled_by"] == "Manar"
        print(f"  -> Manar started working on Ticket #{task_number}. Status updated to 'In Progress'.")

    await asyncio.sleep(0.3)

    # Manar completes the task
    async with httpx.AsyncClient() as client:
        complete_res = await client.post(f"{BASE_URL}/api/tasks/{task_id}/complete", json={
            "handled_by": "Manar",
            "how_it_was_resolved": "Cleared paper jam in tray 2 and replaced black toner cartridge.",
            "workstation": "IT-PC-02-MANAR"
        })
        assert complete_res.status_code == 200
        completed_task = complete_res.json()
        assert completed_task["status"] == "Completed"
        assert completed_task["handled_by"] == "Manar"
        assert len(completed_task["how_it_was_resolved"]) > 10
        print(f"  -> Manar completed Ticket #{task_number}. Resolution recorded. Status='Completed'.")

    # Clean up WebSockets
    for s in sockets.values():
        try:
            await s.close()
        except Exception:
            pass
    for t in listener_tasks:
        t.cancel()

    print("\n=================================================================")
    print("      ALL MULTI-WORKSTATION INTEGRATION TESTS PASSED 100%!       ")
    print("=================================================================")

if __name__ == "__main__":
    asyncio.run(test_full_scenario())
