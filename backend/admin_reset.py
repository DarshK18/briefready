"""Explicitly reset the admin account from the configured environment."""

from __future__ import annotations

import sys

from .config import ENV
from .db import db_tx, utc_now_iso, write_audit
from .security import ensure_admin_seed, hash_password, validate_password


def reset_admin_from_env() -> str:
    email = ENV.admin_email
    password = ENV.admin_password
    if not email or not password:
        raise ValueError("Set both ADMIN_EMAIL and ADMIN_PASSWORD before running this command.")
    if validate_password(password):
        raise ValueError("ADMIN_PASSWORD must be 8-200 characters and include a letter and a number.")

    with db_tx() as conn:
        admins = conn.execute(
            "SELECT id, email FROM accounts WHERE role = 'admin' ORDER BY created_at, id"
        ).fetchall()
        if len(admins) > 1:
            raise ValueError(
                "This database has multiple admin accounts; refusing to choose one automatically."
            )
        if admins:
            admin_id = admins[0]["id"]
            conflict = conn.execute(
                "SELECT id FROM accounts WHERE email = ? AND id != ?",
                (email, admin_id),
            ).fetchone()
            if conflict:
                raise ValueError("ADMIN_EMAIL is already used by another account.")
            conn.execute(
                """
                UPDATE accounts
                SET email = ?, password_hash = ?, must_change_password = 1
                WHERE id = ?
                """,
                (email, hash_password(password), admin_id),
            )
            conn.execute("DELETE FROM sessions WHERE user_id = ?", (admin_id,))
            action = "user.admin_credentials_reset"
            message = "Updated the existing admin credentials; its sessions were invalidated."
        else:
            conflict = conn.execute(
                "SELECT id FROM accounts WHERE email = ?",
                (email,),
            ).fetchone()
            if conflict:
                raise ValueError("ADMIN_EMAIL is already used by another account.")
            admin_id = None

    if admin_id is None:
        ensure_admin_seed()
        return "Created the admin from the configured environment. You must change the password at next sign-in."

    write_audit(admin_id, email, action, email)
    return f"{message} You must change the password at next sign-in."


def main() -> None:
    try:
        print(reset_admin_from_env())
    except ValueError as exc:
        print(f"Admin credential reset failed: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc


if __name__ == "__main__":
    main()
