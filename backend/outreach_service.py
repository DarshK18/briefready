"""Outreach approval gate, SHA-256 verification, AI requirement drafting, and sending."""

from __future__ import annotations

import hashlib
import json
import re
import smtplib
from email.message import EmailMessage
from typing import Any
from urllib.parse import quote

import httpx

from .config import ENV
from .gemini_client import GeminiError, generate_json_with_retry
from .guardrails import redact_pii, restore_redactions, scrub_secrets_in_text

PRIORITY_LABELS: dict[str, str] = {
    "P1": "needed before quoting",
    "P2": "scope clarity",
    "P3": "logistics",
}

OUTREACH_DRAFT_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "subject": {"type": "STRING"},
        "body": {"type": "STRING"},
    },
    "required": ["body"],
}

_SUBJECT_LINE_RE = re.compile(r"^subject\s*:\s*(.+)$", re.I)


def hash_text(text: str) -> str:
    return hashlib.sha256((text or "").encode("utf-8")).hexdigest()


def approval_matches(text: str, record: dict[str, Any] | None) -> bool:
    if not record or not record.get("text_hash"):
        return False
    if record.get("status") and record["status"] != "approved":
        return False
    return hash_text(text) == record["text_hash"]


def _extract_subject_and_body(text: str, default_subject: str = "Questions before we quote") -> tuple[str, str]:
    """Pull optional first-line `Subject: ...` header into email metadata while keeping plain texts intact."""
    stripped = (text or "").lstrip()
    lines = stripped.splitlines()
    if lines:
        m = _SUBJECT_LINE_RE.match(lines[0].strip())
        if m and m.group(1).strip():
            subject = m.group(1).strip()[:180]
            body = "\n".join(lines[1:]).lstrip("\r\n")
            return subject, (body or text)
    return default_subject, text


def build_email_link(contact: dict[str, Any], text: str, subject: str = "") -> str:
    extracted_sub, body_text = _extract_subject_and_body(text)
    final_subject = (subject or "").strip() or extracted_sub
    addr = quote(str(contact.get("email") or ""), safe="")
    return f"mailto:{addr}?subject={quote(final_subject, safe='')}&body={quote(body_text, safe='')}"


def build_whatsapp_link(contact: dict[str, Any], text: str) -> str:
    digits = "".join(ch for ch in str(contact.get("phone") or "") if ch.isdigit())
    return f"https://wa.me/{digits}?text={quote(text, safe='')}"


def send_email_smtp(contact: dict[str, Any], text: str, subject: str = "") -> tuple[bool, str]:
    """Send approved email over SMTP when configured; returns (sent, detail)."""
    if not ENV.smtp_host or not ENV.smtp_from:
        return False, "SMTP not configured"
    extracted_sub, body_text = _extract_subject_and_body(text)
    final_subject = (subject or "").strip() or extracted_sub
    msg = EmailMessage()
    msg["Subject"] = final_subject
    msg["From"] = ENV.smtp_from
    msg["To"] = contact["email"]
    msg.set_content(body_text)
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


def _collect_question_groups(
    items: list[dict[str, Any]],
    questions: list[dict[str, Any]],
    selected_questions: list[dict[str, Any]] | None,
) -> list[tuple[str, list[str]]]:
    source_rows = selected_questions if selected_questions else questions
    grouped: dict[str, list[str]] = {"P1": [], "P2": [], "P3": []}
    seen: set[str] = set()

    for q in source_rows or []:
        text = str((q or {}).get("text") or "").strip()
        prio = str((q or {}).get("priority") or "P2").upper()
        if prio not in grouped:
            prio = "P2"
        if text and text.lower() not in seen:
            seen.add(text.lower())
            grouped[prio].append(text)

    if not any(grouped.values()):
        for it in items:
            if it.get("status") == "MISSING":
                text = f"Could you confirm {str(it.get('unsettled_decision') or it.get('statement') or '').rstrip('.')}?"
            elif it.get("status") == "UNCLEAR":
                text = f"Could you clarify {str(it.get('vague_term') or it.get('statement') or '').rstrip('.')}?"
            else:
                continue
            if text.lower() not in seen:
                seen.add(text.lower())
                prio = "P1" if it.get("status") == "MISSING" else "P2"
                grouped[prio].append(text)

    return [(p, grouped[p][:6]) for p in ("P1", "P2", "P3") if grouped[p]]


def build_fallback_requirements_outreach(
    *,
    title: str,
    channel: str,
    contact_name: str,
    items: list[dict[str, Any]],
    questions: list[dict[str, Any]],
    selected_questions: list[dict[str, Any]] | None = None,
) -> dict[str, str]:
    """Build a crisp requirements-backed outreach message locally when Gemini is unavailable."""
    clean_title = (title or "your project").strip()
    confirmed = [
        str(i.get("statement") or "").strip().rstrip(".")
        for i in items
        if i.get("status") == "CONFIRMED" and str(i.get("statement") or "").strip()
    ][:6]
    open_gaps = [
        str(i.get("unsettled_decision") or i.get("statement") or "").strip().rstrip(".")
        for i in items
        if i.get("status") in ("UNCLEAR", "MISSING") and str(i.get("unsettled_decision") or i.get("statement") or "").strip()
    ][:5]
    q_groups = _collect_question_groups(items, questions, selected_questions)

    subject = f"Requirements Review & Quick Questions — {clean_title}"[:180]
    lines: list[str] = []
    if channel == "email":
        lines.append(f"Subject: {subject}")
        lines.append("")
    lines.append(f"Hi {contact_name or 'there'},")
    lines.append("")

    if channel == "email":
        lines.append(
            f"Thank you for sharing your requirements for {clean_title}. "
            "I reviewed your request and summarized what we have confirmed alongside the remaining details needed for an accurate quote and timeline."
        )
    else:
        lines.append(f"Thanks for sharing the requirements for {clean_title}!")

    if confirmed:
        lines.append("")
        lines.append("Confirmed Requirements:" if channel == "email" else "*Confirmed Requirements:*")
        for stmt in confirmed:
            lines.append(f"- {stmt}")

    if open_gaps and not q_groups:
        lines.append("")
        lines.append("Items Needing Confirmation:" if channel == "email" else "*Items to Confirm:*")
        for gap in open_gaps:
            lines.append(f"- {gap}")

    if q_groups:
        lines.append("")
        lines.append(
            "Questions to Finalize Quote & Scope:" if channel == "email" else "Quick questions before finalizing the quote:"
        )
        for prio, qs in q_groups:
            header = f"{prio} ({PRIORITY_LABELS[prio]}):"
            lines.append(header if channel == "email" else f"*{header}*")
            for idx, q_text in enumerate(qs, 1):
                lines.append(f"{idx}. {q_text}")

    if channel == "email":
        lines.extend(
            [
                "",
                "Please reply with your confirmation or any edits to the requirements above, and I will share the detailed project estimate and delivery schedule.",
                "",
                "Best regards,",
            ]
        )
    else:
        lines.extend(["", "Once you confirm these, I can share the quote and timeline right away!"])

    return {"text": "\n".join(lines), "subject": subject, "source": "requirements_template"}


async def generate_requirements_outreach(
    *,
    api_key: str,
    model: str,
    title: str,
    original_text: str,
    channel: str,
    contact_name: str,
    items: list[dict[str, Any]],
    questions: list[dict[str, Any]],
    selected_questions: list[dict[str, Any]] | None = None,
) -> dict[str, str]:
    """Use Gemini (with PII redaction & restoration) to write a requirements-backed client message, with deterministic fallback."""
    fallback = build_fallback_requirements_outreach(
        title=title,
        channel=channel,
        contact_name=contact_name,
        items=items,
        questions=questions,
        selected_questions=selected_questions,
    )
    if not api_key:
        return fallback

    confirmed_list = [
        {
            "dimension": i.get("dimension"),
            "statement": i.get("statement"),
            "quote": i.get("quote"),
        }
        for i in items
        if i.get("status") == "CONFIRMED"
    ][:12]
    unclear_or_missing = [
        {
            "status": i.get("status"),
            "dimension": i.get("dimension"),
            "issue": i.get("unsettled_decision") or i.get("statement"),
            "reason": i.get("dev_note"),
        }
        for i in items
        if i.get("status") in ("UNCLEAR", "MISSING")
    ][:12]
    chosen_questions = [
        {"priority": str((q or {}).get("priority") or "P2"), "text": str((q or {}).get("text") or "").strip()}
        for q in (selected_questions or questions or [])
        if str((q or {}).get("text") or "").strip()
    ][:14]

    payload_obj = {
        "channel": channel,
        "recipient_name": contact_name or "there",
        "project_title": title or "Client Project",
        "confirmed_requirements": confirmed_list,
        "unclear_or_missing": unclear_or_missing,
        "priority_questions": chosen_questions,
        "client_request_excerpt": (original_text or "")[:3500],
    }
    redaction = redact_pii(json.dumps(payload_obj, ensure_ascii=False))

    tone = (
        "polished, concise business email with a clear Subject line, greeting ('Hi <name>,'), brief Confirmed Requirements summary, numbered Questions by priority (P1/P2/P3), and polite closing"
        if channel == "email"
        else f"clear, structured {channel} message with greeting ('Hi <name>,'), short Confirmed Scope bullets, and compact numbered questions so the client can reply easily"
    )
    sys_prompt = (
        "You are an experienced technical project manager writing directly to a client based strictly on their analyzed requirements. "
        f"Draft a {tone}. "
        "Rules: "
        "(1) Ground every confirmed requirement strictly in confirmed_requirements or client_request_excerpt; never invent deadlines, budgets, features, or promises not confirmed by the client. "
        "(2) Cover the open unclear/missing points and priority_questions clearly so the client knows exactly what to confirm before quoting. "
        "(3) Keep placeholders like [REDACTED_EMAIL_1] untouched if present. "
        "(4) Return JSON only matching schema {subject, body}."
    )
    contents = [{"role": "user", "parts": [{"text": f"Generate outreach draft from:\n{redaction.redacted_text}"}]}]

    try:
        res = await generate_json_with_retry(
            api_key=api_key,
            model=model,
            system_instruction=sys_prompt,
            contents=contents,
            response_schema=OUTREACH_DRAFT_SCHEMA,
            temperature=0.2,
            timeout_seconds=20.0,
            max_output_tokens=2048,
        )
    except GeminiError:
        return fallback

    raw_body = scrub_secrets_in_text(restore_redactions(str(res.get("body") or "").strip(), redaction.replacements))
    if not raw_body:
        return fallback

    raw_subject = scrub_secrets_in_text(
        restore_redactions(str(res.get("subject") or "").strip(), redaction.replacements)
    ) or fallback["subject"]
    clean_subject = " ".join(raw_subject.split())[:180]

    if channel == "email" and not _SUBJECT_LINE_RE.match(raw_body.lstrip().splitlines()[0].strip()):
        final_text = f"Subject: {clean_subject}\n\n{raw_body}"
    else:
        final_text = raw_body
        clean_subject, _ = _extract_subject_and_body(raw_body, clean_subject)

    return {"text": final_text, "subject": clean_subject, "source": "ai"}
