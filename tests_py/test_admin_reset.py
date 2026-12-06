"""Tests for explicitly resetting admin credentials from environment settings."""

from __future__ import annotations

import pytest


def test_reset_updates_existing_admin_and_invalidates_sessions(isolated_env, monkeypatch):
    from backend.admin_reset import reset_admin_from_env
    from backend.db import db_tx
    from backend.security import create_session, ensure_admin_seed, verify_password

    ensure_admin_seed()
    with db_tx() as conn:
        admin = conn.execute("SELECT id FROM accounts WHERE role = 'admin'").fetchone()
    create_session(admin["id"], "127.0.0.1")

    monkeypatch.setenv("ADMIN_EMAIL", "new-admin@test.local")
    monkeypatch.setenv("ADMIN_PASSWORD", "NewAdminPass#2026")
    message = reset_admin_from_env()

    with db_tx() as conn:
        updated = conn.execute("SELECT * FROM accounts WHERE id = ?", (admin["id"],)).fetchone()
        sessions = conn.execute("SELECT COUNT(*) AS count FROM sessions WHERE user_id = ?", (admin["id"],)).fetchone()

    assert "Updated the existing admin" in message
    assert updated["email"] == "new-admin@test.local"
    assert verify_password("NewAdminPass#2026", updated["password_hash"])
    assert updated["must_change_password"] == 1
    assert sessions["count"] == 0


def test_reset_seeds_admin_when_database_has_none(isolated_env):
    from backend.admin_reset import reset_admin_from_env
    from backend.db import db_tx
    from backend.security import verify_password

    message = reset_admin_from_env()
    with db_tx() as conn:
        admin = conn.execute("SELECT * FROM accounts WHERE role = 'admin'").fetchone()

    assert "Created the admin" in message
    assert admin["email"] == "admin@test.local"
    assert verify_password("AdminPass#2026", admin["password_hash"])
    assert admin["must_change_password"] == 1


def test_reset_refuses_to_guess_when_multiple_admins_exist(isolated_env):
    from backend.admin_reset import reset_admin_from_env
    from backend.db import db_tx, new_id, utc_now_iso
    from backend.security import ensure_admin_seed, hash_password

    ensure_admin_seed()
    with db_tx() as conn:
        conn.execute(
            """
            INSERT INTO accounts (
                id, email, name, password_hash, role, status,
                must_change_password, is_guest, default_channel, created_at
            ) VALUES (?, ?, 'Second Admin', ?, 'admin', 'active', 0, 0, 'WhatsApp', ?)
            """,
            (new_id(), "second-admin@test.local", hash_password("SecondPass#2026"), utc_now_iso()),
        )

    with pytest.raises(ValueError, match="multiple admin accounts"):
        reset_admin_from_env()


def test_ensure_admin_seed_syncs_pending_env_credentials(isolated_env, monkeypatch):
    from backend.security import authenticate_user, ensure_admin_seed

    ensure_admin_seed()
    monkeypatch.setenv("ADMIN_EMAIL", "owner@briefready.dev")
    monkeypatch.setenv("ADMIN_PASSWORD", "OwnerPass#2026")
    ensure_admin_seed()

    user, _tok, _csrf = authenticate_user("owner@briefready.dev", "OwnerPass#2026", "127.0.0.1", require_admin=True)
    assert user["email"] == "owner@briefready.dev" and user["role"] == "admin"


def test_env_admin_strips_whitespace_and_wrapping_quotes(isolated_env, monkeypatch):
    from backend.security import authenticate_user, ensure_admin_seed

    monkeypatch.setenv("ADMIN_EMAIL", ' "admin@briefready.dev" ')
    monkeypatch.setenv("ADMIN_PASSWORD", ' "BriefAdmin#2026" ')
    ensure_admin_seed()

    user, _tok, _csrf = authenticate_user("admin@briefready.dev", "BriefAdmin#2026", "127.0.0.1", require_admin=True)
    assert user["email"] == "admin@briefready.dev" and user["role"] == "admin"
