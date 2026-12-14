"""Local-only preview of the four games. No production services or databases."""
import os
import secrets
import socket
import subprocess
import sys
import tempfile
from pathlib import Path

import uvicorn
from fastapi.staticfiles import StaticFiles

ROOT = Path(__file__).resolve().parent.parent


def main():
    os.chdir(ROOT)
    sys.path.insert(0, str(ROOT))
    with tempfile.TemporaryDirectory(prefix="reina-preview-") as tmp, socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        os.environ.update(HUB_ALLOW_EMPTY="1", HUB_AUTH_SECRET=secrets.token_hex(32), HUB_DB_PATH=str(Path(tmp)/"accounts.db"),
                          HUB_OWNER_USERNAME="demo_owner", HUB_OWNER_PASSWORD="", HUB_OWNER_PASSWORD_HASH="")
        from accounts.main import app
        app.mount("/ceramics", StaticFiles(directory="ceramics/dist", html=True, check_dir=False))
        for project in ("hana-ikebana", "tidal-range"):
            app.mount("/lab-apps/"+project, StaticFiles(directory=project+"/dist", html=True, check_dir=False))
        app.mount("/", StaticFiles(directory="hub-next", html=True))
        inner = uvicorn.Server(uvicorn.Config(app, access_log=False, log_level="warning"))
        outer = subprocess.Popen(["node", "tools/preview.mjs", str(port), sys.argv[1] if len(sys.argv)>1 else "18427"],
                                 env={**os.environ, "JWT_SECRET":secrets.token_hex(32)})
        try:
            inner.run(sockets=[sock])
        finally:
            if outer.poll() is None:
                outer.terminate()
            outer.wait()


if __name__ == "__main__":
    main()
