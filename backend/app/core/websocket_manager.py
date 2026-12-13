import json
from typing import Dict, Any, Optional
from fastapi import WebSocket


class ConnectionManager:
    """
    Manages active WebSocket connections across IT workstations and reporting clients.
    Supports authenticated context tagging, graceful disconnection, and targeted broadcasts.
    """
    def __init__(self):
        # Maps active WebSocket instance to authenticated session context dict
        self.active_connections: Dict[WebSocket, Dict[str, Any]] = {}

    async def connect(self, websocket: WebSocket, user_ctx: Optional[Dict[str, Any]] = None):
        await websocket.accept()
        self.active_connections[websocket] = user_ctx or {"is_it_staff": False, "is_admin": False, "username": "anonymous"}

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            del self.active_connections[websocket]

    async def broadcast(self, event_type: str, data: dict, it_staff_only: bool = False):
        """
        Broadcasts event to active connections. If it_staff_only is True,
        strictly excludes ordinary employee workstations.
        """
        message = json.dumps({"event": event_type, "data": data})
        to_remove = []
        for connection, ctx in list(self.active_connections.items()):
            if it_staff_only and not (ctx.get("is_it_staff") or ctx.get("is_admin")):
                continue
            try:
                await connection.send_text(message)
            except Exception:
                to_remove.append(connection)
        for dead_conn in to_remove:
            self.disconnect(dead_conn)

    async def broadcast_ticket_chat(self, event_type: str, data: dict, task_parties: set):
        """
        Broadcasts private ticket chat events strictly to:
        1. Administrators (system oversight)
        2. The specific parties involved in the ticket (assigned technician, reporter, creator)
        Excludes all other non-involved specialists and employee workstations.
        """
        message = json.dumps({"event": event_type, "data": data})
        to_remove = []
        parties_lower = {p.lower() for p in task_parties if p}
        for connection, ctx in list(self.active_connections.items()):
            is_admin = bool(ctx.get("is_admin"))
            name = (ctx.get("name") or "").strip().lower()
            uname = (ctx.get("username") or "").strip().lower()
            is_party = (name in parties_lower) or (uname in parties_lower)

            if not (is_admin or is_party):
                continue

            try:
                await connection.send_text(message)
            except Exception:
                to_remove.append(connection)
        for dead_conn in to_remove:
            self.disconnect(dead_conn)

    async def kick_previous_user_sessions(self, username: str, name: str, current_token: Optional[str] = None):
        """
        Terminates any previous active WebSocket sessions for this user account.
        Ensures strictly one active concurrent session per user.
        """
        to_kick = []
        target_names = {u.lower().strip() for u in [username, name] if u}
        message = json.dumps({
            "event": "auth.force_logout",
            "data": {
                "reason": "kicked_duplicate_login",
                "message": "Your session was ended because this account logged in from another device."
            }
        })
        for connection, ctx in list(self.active_connections.items()):
            ctx_user = (ctx.get("username") or "").lower().strip()
            ctx_name = (ctx.get("name") or "").lower().strip()
            ctx_tok = (ctx.get("token") or "").strip()

            if (ctx_user in target_names or ctx_name in target_names):
                if current_token and ctx_tok and ctx_tok == current_token:
                    continue
                to_kick.append(connection)

        for dead_conn in to_kick:
            try:
                await dead_conn.send_text(message)
                await dead_conn.close(code=1008, reason="Kicked by newer login")
            except Exception:
                pass
            self.disconnect(dead_conn)


# Shared singleton WebSocket manager
manager = ConnectionManager()
