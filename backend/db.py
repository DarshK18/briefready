"""SQLite persistence layer with parameterized queries only."""

from __future__ import annotations

import copy
import json
import sqlite3
import threading
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from .config import ENV, default_config, validate_config

_LOCK = threading.RLock()
_CONN: sqlite3.Connection | None = None
_CONN_PATH: str = ""


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def utc_midnight_iso() -> str:
    now = datetime.now(timezone.utc)
    midnight = datetime(now.year, now.month, now.day, tzinfo=timezone.utc)
    return midnight.isoformat()


def get_connection(db_path: Path | None = None) -> sqlite3.Connection:
    global _CONN, _CONN_PATH
    target = db_path or ENV.db_path
    with _LOCK:
        if _CONN is None or _CONN_PATH != str(target):
            if _CONN is not None:
                _CONN.close()
            target.parent.mkdir(parents=True, exist_ok=True)
            conn = sqlite3.connect(str(target), check_same_thread=False)
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA foreign_keys=ON")
            _CONN = conn
            _CONN_PATH = str(target)
            _create_schema(conn)
        return _CONN


def reset_connection(db_path: Path | None = None) -> None:
    """Used in tests to switch cleanly to a temporary database."""
    global _CONN, _CONN_PATH
    with _LOCK:
        if _CONN is not None:
            _CONN.close()
            _CONN = None
            _CONN_PATH = ""
        if db_path is not None:
            get_connection(db_path)


@contextmanager
def db_tx() -> Iterator[sqlite3.Connection]:
    conn = get_connection()
    with _LOCK:
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise


def _create_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS accounts (
            id TEXT PRIMARY KEY,
            email TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'user',
            status TEXT NOT NULL DEFAULT 'active',
            must_change_password INTEGER NOT NULL DEFAULT 0,
            is_guest INTEGER NOT NULL DEFAULT 0,
            job_title TEXT NOT NULL DEFAULT '',
            studio TEXT NOT NULL DEFAULT '',
            default_channel TEXT NOT NULL DEFAULT 'WhatsApp',
            last_login_at TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
            csrf_token TEXT NOT NULL,
            ip TEXT,
            created_at TEXT NOT NULL,
            last_seen_at TEXT NOT NULL,
            expires_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS login_attempts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            email TEXT NOT NULL,
            ip TEXT NOT NULL,
            success INTEGER NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
            name TEXT NOT NULL,
            client_name TEXT NOT NULL DEFAULT '',
            channel TEXT NOT NULL DEFAULT 'WhatsApp',
            date_received TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS snapshots (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
            version INTEGER NOT NULL,
            title TEXT NOT NULL,
            channel TEXT NOT NULL,
            original_text TEXT NOT NULL,
            redacted_text TEXT NOT NULL,
            sha256_hash TEXT NOT NULL,
            cache_hash TEXT NOT NULL,
            config_version INTEGER NOT NULL,
            ready INTEGER,
            counts_json TEXT NOT NULL,
            result_json TEXT NOT NULL,
            draft_json TEXT,
            questions_json TEXT,
            ai_status TEXT NOT NULL DEFAULT 'analysed',
            created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_snapshots_user_cache ON snapshots(user_id, cache_hash);
        CREATE INDEX IF NOT EXISTS idx_snapshots_project ON snapshots(project_id, version DESC);

        CREATE TABLE IF NOT EXISTS review_logs (
            id TEXT PRIMARY KEY,
            project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            snapshot_id TEXT NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
            user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
            item_id TEXT NOT NULL,
            action TEXT NOT NULL,
            old_status TEXT,
            new_status TEXT,
            old_value_json TEXT,
            new_value_json TEXT,
            reason TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS app_config (
            version INTEGER PRIMARY KEY AUTOINCREMENT,
            data_json TEXT NOT NULL,
            created_by TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS usage_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
            kind TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS audit_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            actor_id TEXT,
            actor_email TEXT,
            action TEXT NOT NULL,
            target TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS contacts (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
            project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
            name TEXT NOT NULL,
            email TEXT,
            phone TEXT,
            slack_target TEXT,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS outreach_records (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
            project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
            snapshot_id TEXT REFERENCES snapshots(id) ON DELETE CASCADE,
            contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
            channel TEXT NOT NULL,
            final_text TEXT NOT NULL,
            text_hash TEXT NOT NULL,
            snapshot_json TEXT,
            status TEXT NOT NULL,
            delivery_detail TEXT NOT NULL DEFAULT '',
            approved_at TEXT NOT NULL,
            sent_at TEXT
        );

        CREATE TABLE IF NOT EXISTS glossary (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
            term TEXT NOT NULL,
            meaning TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'vague',
            created_at TEXT NOT NULL,
            UNIQUE(user_id, term)
        );

        CREATE TABLE IF NOT EXISTS t3_timings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
            snapshot_id TEXT NOT NULL REFERENCES snapshots(id) ON DELETE CASCADE,
            seconds REAL NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS support_tickets (
            id TEXT PRIMARY KEY,
            ticket_code TEXT NOT NULL UNIQUE,
            user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
            user_seq INTEGER NOT NULL,
            ticket_type TEXT NOT NULL,
            priority TEXT NOT NULL DEFAULT 'pending',
            status TEXT NOT NULL DEFAULT 'open',
            subject TEXT NOT NULL,
            description TEXT NOT NULL,
            chat_transcript_json TEXT NOT NULL DEFAULT '[]',
            admin_response TEXT NOT NULL DEFAULT '',
            resolved_by TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            resolved_at TEXT,
            UNIQUE(user_id, user_seq)
        );

        CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON support_tickets(user_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets(status, updated_at DESC);

        CREATE TABLE IF NOT EXISTS support_chat_sessions (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            ticket_type TEXT NOT NULL DEFAULT 'analysis_bug',
            priority TEXT NOT NULL DEFAULT 'pending',
            subject TEXT NOT NULL DEFAULT '',
            last_problem TEXT NOT NULL DEFAULT '',
            messages_json TEXT NOT NULL DEFAULT '[]',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_support_chats_user ON support_chat_sessions(user_id, updated_at DESC);
        """
    )
    conn.commit()


def write_audit(actor_id: str | None, actor_email: str | None, action: str, target: str = "") -> None:
    try:
        with db_tx() as conn:
            conn.execute(
                "INSERT INTO audit_log (actor_id, actor_email, action, target, created_at) VALUES (?, ?, ?, ?, ?)",
                (actor_id, actor_email, action or "unknown", (target or "")[:200], utc_now_iso()),
            )
    except Exception:
        # Audit write must never crash requests or log client secrets
        pass


def get_config() -> dict[str, Any]:
    with db_tx() as conn:
        row = conn.execute(
            "SELECT version, data_json FROM app_config ORDER BY version DESC LIMIT 1"
        ).fetchone()
        if row:
            data = json.loads(row["data_json"])
            return {"version": row["version"], **copy.deepcopy(data)}
    return save_config(default_config(), None, "system", "config.seed")


def save_config(
    data: dict[str, Any],
    actor_id: str | None,
    actor_email: str | None,
    action: str,
) -> dict[str, Any]:
    clean = validate_config(data)
    now = utc_now_iso()
    with db_tx() as conn:
        cur = conn.execute(
            "INSERT INTO app_config (data_json, created_by, created_at) VALUES (?, ?, ?)",
            (json.dumps(clean), actor_id, now),
        )
        version = int(cur.lastrowid or 1)
        rows = conn.execute(
            "SELECT version FROM app_config ORDER BY version DESC LIMIT 10"
        ).fetchall()
        if rows:
            oldest = rows[-1]["version"]
            conn.execute("DELETE FROM app_config WHERE version < ?", (oldest,))
    write_audit(actor_id, actor_email, action, f"config v{version}")
    return {"version": version, **copy.deepcopy(clean)}


def list_config_versions() -> list[dict[str, Any]]:
    with db_tx() as conn:
        rows = conn.execute(
            "SELECT version, created_at, data_json FROM app_config ORDER BY version DESC LIMIT 10"
        ).fetchall()
    out: list[dict[str, Any]] = []
    for row in rows:
        data = json.loads(row["data_json"])
        out.append(
            {
                "version": row["version"],
                "created_at": row["created_at"],
                "model": (data.get("gemini") or {}).get("model", ""),
                "dimensions": len(data.get("dimensions") or []),
                "presets": len(data.get("presets") or []),
                "daily_quota": data.get("daily_quota"),
                "weights": data.get("weights"),
                "instructions_chars": len(data.get("analyst_instructions") or ""),
                "has_stored_key": bool(data.get("gemini_api_key")),
            }
        )
    return out


def restore_config(version: int, actor_id: str | None, actor_email: str | None) -> dict[str, Any]:
    with db_tx() as conn:
        row = conn.execute(
            "SELECT data_json FROM app_config WHERE version = ?",
            (version,),
        ).fetchone()
    if not row:
        raise KeyError("That config version no longer exists.")
    return save_config(json.loads(row["data_json"]), actor_id, actor_email, "config.restore")


def new_id() -> str:
    return str(uuid.uuid4())
