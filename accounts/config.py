import os
from pathlib import Path

DB_PATH = Path(os.environ["HUB_DB_PATH"]).resolve()
AUTH_SECRET = os.environ["HUB_AUTH_SECRET"].strip()
if len(AUTH_SECRET) < 32:
    raise RuntimeError("HUB_AUTH_SECRET must contain at least 32 characters")
OWNER_USERNAME = os.getenv("HUB_OWNER_USERNAME", "demo_owner").strip().lower()
OWNER_PASSWORD_HASH = os.getenv("HUB_OWNER_PASSWORD_HASH", "")
OWNER_PASSWORD = os.getenv("HUB_OWNER_PASSWORD", "")
