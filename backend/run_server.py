import sys
import os
import traceback
from datetime import datetime

backend_dir = os.path.dirname(os.path.abspath(__file__))
os.chdir(backend_dir)
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

if __name__ == "__main__":
    try:
        from dotenv import load_dotenv
        if os.path.exists(".env"):
            load_dotenv(".env")

        import uvicorn
        server_host = os.getenv("SERVER_HOST", "0.0.0.0")
        server_port = int(os.getenv("SERVER_PORT", "8000"))
        print(f"[{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] Starting IT Desk Central Server on {server_host}:{server_port}...")
        uvicorn.run("app.main:app", host=server_host, port=server_port, reload=False, log_level="info")
    except Exception as ex:
        print(f"[{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] [FATAL SERVER ERROR]: {ex}", file=sys.stderr)
        traceback.print_exc(file=sys.stderr)
        input("Press Enter to exit...")
