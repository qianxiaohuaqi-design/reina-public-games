"""大厅账号服务，仅挂载登录、注册和身份验证。"""
import os
import sqlite3
import time
from contextlib import closing, asynccontextmanager
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel
from . import auth, config


@asynccontextmanager
async def lifespan(_app):
    if os.environ.get("HUB_ALLOW_EMPTY") != "1":
        if not config.DB_PATH.is_file():
            raise RuntimeError("Existing account database required")
        with closing(sqlite3.connect(config.DB_PATH.as_uri() + "?mode=rw", uri=True)) as db:
            if not db.execute("SELECT username, nickname, role, password_hash FROM users LIMIT 1").fetchone():
                raise RuntimeError("Refusing empty account database without explicit initialization")
        yield
        return
    config.DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(config.DB_PATH)) as db:
        db.execute("""CREATE TABLE IF NOT EXISTS users (
            username TEXT PRIMARY KEY,
            nickname TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'player',
            created_at REAL NOT NULL,
            updated_at REAL NOT NULL
        )""")
        db.commit()
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def no_cache(request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


def get_user(name):
    with closing(sqlite3.connect(config.DB_PATH.as_uri() + "?mode=rw", uri=True)) as db:
        db.row_factory = sqlite3.Row
        return db.execute("SELECT * FROM users WHERE username=?", (name,)).fetchone()


def create_user(name, nickname, password_hash):
    now = time.time()
    with closing(sqlite3.connect(config.DB_PATH.as_uri() + "?mode=rw", uri=True)) as db:
        try:
            db.execute("""INSERT INTO users
                (username,nickname,password_hash,role,created_at,updated_at)
                VALUES(?,?,?,'player',?,?)""", (name, nickname, password_hash, now, now))
            db.commit()
        except sqlite3.IntegrityError as exc:
            raise HTTPException(status_code=409, detail="账号已被使用") from exc


class AuthLoginReq(BaseModel):
    username: str
    password: str


class AuthRegisterReq(BaseModel):
    username: str
    password: str
    nickname: str = ""


@app.post("/api/auth/register")
def auth_register(body: AuthRegisterReq):
    uname = body.username.strip().lower()
    if not auth.USERNAME_RE.match(uname):
        raise HTTPException(status_code=400, detail="账号需为 3–24 位字母、数字或下划线")
    if len(body.password or "") < 6:
        raise HTTPException(status_code=400, detail="密码至少需要 6 位")
    if uname == config.OWNER_USERNAME or get_user(uname) is not None:
        raise HTTPException(status_code=409, detail="该账号已被使用，请换一个")
    nick = (body.nickname or "").strip()[:16]
    pw_hash = auth.hash_password(body.password)
    create_user(uname, nick, pw_hash)
    user = {"username": uname, "nickname": nick}
    token = auth.sign_jwt({"sub": user["username"], "role": "player", "nickname": user["nickname"]})
    return {
        "ok": True,
        "token": token,
        "role": "player",
        "username": user["username"],
        "nickname": user["nickname"],
    }

@app.post("/api/auth/login")
def auth_login(body: AuthLoginReq):
    uname = body.username.strip().lower()
    pw = body.password or ""
    if not uname or not pw:
        raise HTTPException(status_code=400, detail="请输入账号和密码")

    if uname == config.OWNER_USERNAME:
        if not auth.owner_auth_configured():
            raise HTTPException(status_code=503, detail="此账号暂时无法登录，请联系站点管理员。")
        if not auth.verify_owner_credentials(uname, pw):
            raise HTTPException(status_code=401, detail="账号或密码错误")
        token = auth.sign_jwt({"sub": uname, "role": "owner", "nickname": ""})
        return {
            "ok": True,
            "token": token,
            "role": "owner",
            "username": uname,
            "nickname": "",
        }

    user = get_user(uname)
    if not user or not auth.verify_password(pw, user["password_hash"]):
        raise HTTPException(status_code=401, detail="账号或密码错误")
    token = auth.sign_jwt({"sub": user["username"], "role": user["role"], "nickname": user["nickname"]})
    return {
        "ok": True,
        "token": token,
        "role": user["role"],
        "username": user["username"],
        "nickname": user["nickname"],
    }

@app.get("/api/auth/me")
def auth_me(authorization: str | None = Header(default=None)):
    claims = auth.authenticate_jwt(authorization=authorization)
    if not claims:
        raise HTTPException(status_code=401, detail="登录已失效或未登录")
    role = str(claims.get("role", "player"))
    uname = str(claims.get("sub", ""))
    nick = str(claims.get("nickname") or "")
    if role == "owner" and nick == uname:
        nick = ""
    return {
        "ok": True,
        "role": role,
        "username": uname,
        "nickname": nick,
    }

