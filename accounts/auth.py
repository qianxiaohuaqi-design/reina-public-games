"""轻量零依赖账号鉴权模块：PBKDF2-HMAC-SHA256 密码哈希 + HS256 JWT"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import re
import secrets
import time
from typing import Any

from . import config

USERNAME_RE = re.compile(r"^[a-zA-Z0-9_]{3,24}$")
PBKDF2_ITERATIONS = 120_000


def _b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64url_decode(text: str) -> bytes:
    pad = "=" * ((4 - len(text) % 4) % 4)
    return base64.urlsafe_b64decode((text + pad).encode("ascii"))


def hash_password(password: str, salt: bytes | None = None) -> str:
    salt_bytes = salt or secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_bytes, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${_b64url_encode(salt_bytes)}${_b64url_encode(dk)}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, iter_str, salt_b64, dk_b64 = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt_bytes = _b64url_decode(salt_b64)
        expected = _b64url_decode(dk_b64)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt_bytes, iterations)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def owner_auth_configured() -> bool:
    return bool(config.OWNER_PASSWORD_HASH or config.OWNER_PASSWORD)


def verify_owner_credentials(username: str, password: str) -> bool:
    if username.strip().lower() != config.OWNER_USERNAME:
        return False
    if config.OWNER_PASSWORD_HASH:
        return verify_password(password, config.OWNER_PASSWORD_HASH)
    if config.OWNER_PASSWORD:
        return hmac.compare_digest(password.encode(), config.OWNER_PASSWORD.encode())
    return False


def sign_jwt(payload: dict[str, Any], expires_in: int = 86400 * 7) -> str:
    now = int(time.time())
    header = {"alg": "HS256", "typ": "JWT"}
    body = {**payload, "iat": now, "exp": now + expires_in}
    h_part = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    b_part = _b64url_encode(json.dumps(body, separators=(",", ":"), ensure_ascii=False).encode("utf-8"))
    signing_input = f"{h_part}.{b_part}".encode("ascii")
    sig = hmac.new(config.AUTH_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{h_part}.{b_part}.{_b64url_encode(sig)}"


def verify_jwt(token: str | None) -> dict[str, Any] | None:
    if not token or not isinstance(token, str):
        return None
    parts = token.strip().split(".")
    if len(parts) != 3:
        return None
    h_part, b_part, sig_part = parts
    if not token.isascii():
        return None
    signing_input = f"{h_part}.{b_part}".encode("ascii")
    expected_sig = _b64url_encode(
        hmac.new(config.AUTH_SECRET.encode("utf-8"), signing_input, hashlib.sha256).digest()
    )
    if not hmac.compare_digest(sig_part, expected_sig):
        return None
    try:
        payload = json.loads(_b64url_decode(b_part).decode("utf-8"))
        if not isinstance(payload, dict):
            return None
        exp = payload.get("exp")
        if exp is not None and int(time.time()) > int(exp):
            return None
        return payload
    except Exception:
        return None


def extract_bearer_token(authorization: str | None) -> str:
    if not authorization:
        return ""
    auth = authorization.strip()
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return ""


def authenticate_jwt(authorization: str | None = None, raw_token: str | None = None) -> dict[str, Any] | None:
    token = extract_bearer_token(authorization) or (raw_token or "").strip()
    if not token:
        return None
    return verify_jwt(token)
