import json
from typing import Optional

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..chat_service import get_authenticated_user_context
from ..core.websocket_manager import manager

router = APIRouter(tags=["websocket"])


@router.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    token: Optional[str] = Query(None),
    db: Session = Depends(get_db)
):
    """
    Authenticated WebSocket Hub:
    Validates token either via handshake query parameter or via 'auth:<token>' message.
    Broadcasts sensitive events (e.g. notifications, tickets) exclusively to authenticated IT workstations.
    """
    user_ctx = None
    if token:
        user_ctx = get_authenticated_user_context(db, token)
        if user_ctx:
            user_ctx["token"] = token.replace("Bearer ", "").strip()

    await manager.connect(websocket, user_ctx)
    try:
        while True:
            data = await websocket.receive_text()
            if data == "ping":
                await websocket.send_text("pong")
            elif data.startswith("auth:"):
                raw_tok = data.split("auth:", 1)[1].strip()
                auth_ctx = get_authenticated_user_context(db, raw_tok)
                if auth_ctx:
                    auth_ctx["token"] = raw_tok.replace("Bearer ", "").strip()
                    manager.active_connections[websocket] = auth_ctx
                    await websocket.send_text(json.dumps({
                        "event": "auth.success", 
                        "username": auth_ctx.get("username"),
                        "is_it_staff": auth_ctx.get("is_it_staff")
                    }))
                else:
                    await websocket.send_text(json.dumps({
                        "event": "auth.failed", 
                        "error": "Invalid or expired token"
                    }))
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception:
        manager.disconnect(websocket)
