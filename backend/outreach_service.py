"""Outreach approval gate, SHA-256 verification, and Email / WhatsApp / Slack sending."""

from __future__ import annotations

import hashlib
import smtplib
from email.message import EmailMessage
from typing import Any
from urllib.parse import quote

import httpx

from .config import ENV


def hash_text(text: str) -> str:
    return hashlib.sha256((text or "").encode("utf-8")).hexdigest()


def approval_matches(text: str, record: dict[str, Any] | None) -> bool:
    if not record or not record.get("text_hash"):
        return False
    if record.get("status") and record["status"] != "approved":
        return False
    return hash_text(text) == record["text_hash"]


def build_email_link(contact: dict[str, Any], text: str) -> str:
    subject = quote("Questions before we quote", safe="")
    body = quote(text, safe="")
    addr = quote(str(contact.get("email") or ""), safe="")
    return f"mailto:{addr}?subject={subject}&body={body}"


def build_whatsapp_link(contact: dict[str, Any], text: str) -> str:
    digits = "".join(ch for ch in str(contact.get("phone") or "") if ch.isdigit())
    return f"https://wa.me/{digits}?text={quote(text, safe='')}"


def send_email_smtp(contact: dict[str, Any], text: str) -> tuple[bool, str]:
    """Send approved email over SMTP when configured; returns (sent, detail)."""
    if not ENV.smtp_host or not ENV.smtp_from:
        return False, "SMTP not configured"
    msg = EmailMessage()
    msg["Subject"] = "Questions before we quote"
    msg["From"] = ENV.smtp_from
    msg["To"] = contact["email"]
    msg.set_content(text)
    with smtplib.SMTP(ENV.smtp_host, ENV.smtp_port, timeout=15) as server:
        server.starttls()
        if ENV.smtp_user and ENV.smtp_pass:
            server.login(ENV.smtp_user, ENV.smtp_pass)
        server.send_message(msg)
    return True, f"Sent via SMTP to {contact['email']}"


async def send_slack_message(contact: dict[str, Any], text: str, expected_hash: str) -> tuple[bool, str]:
    """Send approved Slack message via Bot API or Webhook and verify sent == approved."""
    if hash_text(text) != expected_hash:
        raise ValueError("Refused Slack send: payload text hash does not match approved text.")

    target = str(contact.get("slack_target") or "").strip()
    if ENV.slack_bot_token and target:
        async with httpx.AsyncClient(timeout=15.0) as client:
            res = await client.post(
                "https://slack.com/api/chat.postMessage",
                headers={"Authorization": f"Bearer {ENV.slack_bot_token}"},
                json={"channel": target, "text": text},
            )
            data = res.json()
            if not res.is_success or not data.get("ok"):
                raise RuntimeError(f"Slack API error: {data.get('error') or res.status_code}")
            echoed = ((data.get("message") or {}).get("text")) or text
            if hash_text(echoed) != expected_hash:
                raise RuntimeError("Post-send integrity check failed: Slack echoed different text.")
            return True, f"Sent to Slack channel {target} (hash verified)"

    if ENV.slack_webhook_url:
        async with httpx.AsyncClient(timeout=15.0) as client:
            res = await client.post(ENV.slack_webhook_url, json={"text": text})
            if not res.is_success:
                raise RuntimeError(f"Slack webhook error ({res.status_code})")
            return True, "Sent via Slack webhook (hash verified)"

    return False, "Slack credentials not configured (set SLACK_BOT_TOKEN or SLACK_WEBHOOK_URL in .env)"
