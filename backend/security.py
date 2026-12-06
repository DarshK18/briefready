"""Authentication, server-side httpOnly sessions, CSRF, rate limiting, and tenant ownership."""

from __future__ import annotations

import hashlib
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

import bcrypt
from fastapi import HTTPException, Request, Response

from .config import ENV
from .db import db_tx, new_id, utc_now_iso, write_audit

SESSION_COOKIE = "brsid"
IDLE_TIMEOUT = timedelta(minutes=30)
ABSOLUTE_CAP = timedelta(hours=12)
LOGIN_WINDOW = timedelta(minutes=15)
MAX_FAILURES_PER_ACCOUNT_IP = 5
MAX_FAILURES_PER_IP = 15
GENERIC_LOGIN_ERROR = "Invalid email or password."


def normalize_email(value: str | None) -> str:
    return value.strip().lower() if isinstance(value, str) else ""


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=10)).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    if not password or not password_hash:
        return False
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def validate_password(pw: str) -> str | None:
    if not isinstance(pw, str) or len(pw) < 8 or len(pw) > 200:
        return "Password must be 8-200 characters."
    if not re.search(r"[A-Za-z]", pw) or not re.search(r"[0-9]", pw):
        return "Password needs at least one letter and one number."
    return None


def hash_token(token: str) -> str:
    return hashlib.sha256((token + ENV.session_secret).encode("utf-8")).hexdigest()


def client_ip(request: Request) -> str:
    # Prefer socket peer address; only trust proxy header when present behind reverse proxy
    if request.client and request.client.host:
        return request.client.host
    real = request.headers.get("x-real-ip", "").strip()
    return real or "0.0.0.0"


def is_https(request: Request) -> bool:
    proto = request.headers.get("x-forwarded-proto", "").split(",")[0].strip().lower()
    if proto:
        return proto == "https"
    return request.url.scheme == "https"


def set_session_cookie(response: Response, token: str, request: Request) -> None:
    response.set_cookie(
        key=SESSION_COOKIE,
        value=token,
        httponly=True,
        samesite="lax",
        secure=is_https(request),
        path="/",
        max_age=int(ABSOLUTE_CAP.total_seconds()),
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(key=SESSION_COOKIE, path="/", samesite="lax", httponly=True)


def public_user(row: dict[str, Any] | Any | None) -> dict[str, Any] | None:
    if not row:
        return None
    u = dict(row)
    return {
        "id": u["id"],
        "email": u["email"],
        "name": u["name"],
        "role": u["role"],
        "job_title": u.get("job_title") or "",
        "studio": u.get("studio") or "",
        "default_channel": u.get("default_channel") or "WhatsApp",
        "status": u["status"],
        "must_change_password": bool(u.get("must_change_password")),
        "is_guest": bool(u.get("is_guest")),
        "last_login_at": u.get("last_login_at"),
        "created_at": u["created_at"],
    }


def ensure_admin_seed() -> None:
    email = ENV.admin_email
    pw = ENV.admin_password
    if not email or not pw:
        return
    synced_id: str | None = None
    audit_action = "user.admin_seeded"
    with db_tx() as conn:
        admins = conn.execute(
            "SELECT id, email, password_hash, must_change_password FROM accounts WHERE role = 'admin' ORDER BY created_at, id"
        ).fetchall()
        if not admins:
            admin_id = new_id()
            conn.execute(
                """
                INSERT INTO accounts (
                    id, email, name, password_hash, role, status,
                    must_change_password, is_guest, default_channel, created_at
                ) VALUES (?, ?, 'Administrator', ?, 'admin', 'active', 1, 0, 'WhatsApp', ?)
                """,
                (admin_id, email, hash_password(pw), utc_now_iso()),
            )
            synced_id = admin_id
        elif len(admins) == 1 and int(admins[0]["must_change_password"] or 0) == 1:
            existing = admins[0]
            needs_sync = existing["email"] != email or not verify_password(pw, existing["password_hash"])
            if needs_sync:
                conflict = conn.execute(
                    "SELECT id FROM accounts WHERE email = ? AND id != ?",
                    (email, existing["id"]),
                ).fetchone()
                if not conflict:
                    conn.execute(
                        "UPDATE accounts SET email = ?, password_hash = ? WHERE id = ?",
                        (email, hash_password(pw), existing["id"]),
                    )
                    conn.execute("DELETE FROM sessions WHERE user_id = ?", (existing["id"],))
                    synced_id = existing["id"]
                    audit_action = "user.admin_env_synced"
    if synced_id:
        write_audit(synced_id, email, audit_action, email)


def create_session(user_id: str, ip: str | None) -> tuple[str, str]:
    token = secrets.token_hex(32)
    csrf = secrets.token_hex(24)
    now = datetime.now(timezone.utc)
    expires = now + ABSOLUTE_CAP
    with db_tx() as conn:
        conn.execute(
            """
            INSERT INTO sessions (id, user_id, csrf_token, ip, created_at, last_seen_at, expires_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (hash_token(token), user_id, csrf, ip, now.isoformat(), now.isoformat(), expires.isoformat()),
        )
    return token, csrf


def resolve_session(token: str | None) -> tuple[dict[str, Any], dict[str, Any]] | None:
    if not token:
        return None
    tid = hash_token(token)
    with db_tx() as conn:
        sess = conn.execute("SELECT * FROM sessions WHERE id = ?", (tid,)).fetchone()
        if not sess:
            return None
        now = datetime.now(timezone.utc)
        last_seen = datetime.fromisoformat(sess["last_seen_at"])
        expires_at = datetime.fromisoformat(sess["expires_at"])
        if (now - last_seen) > IDLE_TIMEOUT or now > expires_at:
            conn.execute("DELETE FROM sessions WHERE id = ?", (tid,))
            return None
        user = conn.execute("SELECT * FROM accounts WHERE id = ?", (sess["user_id"],)).fetchone()
        if not user or user["status"] != "active":
            conn.execute("DELETE FROM sessions WHERE id = ?", (tid,))
            return None
        conn.execute(
            "UPDATE sessions SET last_seen_at = ? WHERE id = ?",
            (now.isoformat(), tid),
        )
        return dict(sess), dict(user)


def create_guest_session(ip: str | None) -> tuple[dict[str, Any], dict[str, Any], str]:
    """Create a scoped guest judge session so Round 2 links open with zero login wall."""
    guest_id = new_id()
    short = guest_id.split("-")[0]
    email = f"guest-{short}@briefready.local"
    now = utc_now_iso()
    random_pw = hash_password(secrets.token_hex(16))
    with db_tx() as conn:
        conn.execute(
            """
            INSERT INTO accounts (
                id, email, name, password_hash, role, status,
                must_change_password, is_guest, default_channel, created_at
            ) VALUES (?, ?, 'Guest Workplace', ?, 'user', 'active', 0, 1, 'WhatsApp', ?)
            """,
            (guest_id, email, random_pw, now),
        )
    token, csrf = create_session(guest_id, ip)
    resolved = resolve_session(token)
    assert resolved is not None
    sess, user = resolved
    return sess, user, token


def destroy_session(token: str | None) -> None:
    if not token:
        return
    with db_tx() as conn:
        conn.execute("DELETE FROM sessions WHERE id = ?", (hash_token(token),))


def destroy_all_sessions(user_id: str) -> None:
    with db_tx() as conn:
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))


def _recent_failures(email: str, ip: str) -> tuple[int, int]:
    cutoff = (datetime.now(timezone.utc) - LOGIN_WINDOW).isoformat()
    with db_tx() as conn:
        pair_row = conn.execute(
            """
            SELECT COUNT(*) AS cnt FROM login_attempts
            WHERE email = ? AND ip = ? AND success = 0 AND created_at >= ?
            """,
            (email, ip, cutoff),
        ).fetchone()
        ip_row = conn.execute(
            """
            SELECT COUNT(*) AS cnt FROM login_attempts
            WHERE ip = ? AND success = 0 AND created_at >= ?
            """,
            (ip, cutoff),
        ).fetchone()
    return int(pair_row["cnt"]), int(ip_row["cnt"])


def _record_attempt(email: str, ip: str, success: bool) -> None:
    with db_tx() as conn:
        conn.execute(
            "INSERT INTO login_attempts (email, ip, success, created_at) VALUES (?, ?, ?, ?)",
            (email, ip, 1 if success else 0, utc_now_iso()),
        )


def authenticate_user(email: str, password: str, ip: str, require_admin: bool = False) -> tuple[dict[str, Any], str, str]:
    norm = normalize_email(email)
    if not norm or not password:
        raise HTTPException(status_code=400, detail="Email and password are required.")

    pair_fails, ip_fails = _recent_failures(norm, ip)
    if pair_fails >= MAX_FAILURES_PER_ACCOUNT_IP or ip_fails >= MAX_FAILURES_PER_IP:
        raise HTTPException(status_code=429, detail="Too many attempts. Try again in a few minutes.")

    with db_tx() as conn:
        user_row = conn.execute("SELECT * FROM accounts WHERE email = ?", (norm,)).fetchone()

    password_ok = verify_password(password, user_row["password_hash"]) if user_row else False
    allowed = (
        password_ok
        and user_row is not None
        and user_row["status"] == "active"
        and (not require_admin or user_row["role"] == "admin")
    )
    if not allowed:
        _record_attempt(norm, ip, False)
        raise HTTPException(status_code=401, detail=GENERIC_LOGIN_ERROR)

    _record_attempt(norm, ip, True)
    token, csrf = create_session(user_row["id"], ip)
    with db_tx() as conn:
        conn.execute("UPDATE accounts SET last_login_at = ? WHERE id = ?", (utc_now_iso(), user_row["id"]))
    write_audit(
        user_row["id"],
        user_row["email"],
        "auth.admin_login" if require_admin else "auth.login",
        user_row["email"],
    )
    return public_user(user_row), token, csrf  # type: ignore[return-value]


def require_user(request: Request) -> tuple[dict[str, Any], dict[str, Any]]:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="Sign in to continue.")
    resolved = resolve_session(token)
    if not resolved:
        raise HTTPException(status_code=401, detail="Session expired. Sign in again.")
    return resolved


def require_admin(request: Request) -> tuple[dict[str, Any], dict[str, Any]]:
    sess, user = require_user(request)
    if user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Forbidden.")
    return sess, user


def assert_csrf(request: Request, session: dict[str, Any]) -> None:
    if request.method.upper() not in ("POST", "PUT", "PATCH", "DELETE"):
        return
    sent = request.headers.get("x-csrf-token", "")
    if not sent or not secrets.compare_digest(sent, session.get("csrf_token", "")):
        raise HTTPException(status_code=403, detail="Invalid CSRF token. Reload the page and try again.")


def is_last_admin(target: dict[str, Any] | None, active_admin_count: int) -> bool:
    return bool(target) and target.get("role") == "admin" and active_admin_count <= 1


def count_active_admins() -> int:
    with db_tx() as conn:
        row = conn.execute(
            "SELECT COUNT(*) AS cnt FROM accounts WHERE role = 'admin' AND status = 'active'"
        ).fetchone()
    return int(row["cnt"]) if row else 0
