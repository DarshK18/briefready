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

    caps = {"P1": 8, "P2": 10, "P3": 8}
    return [(p, grouped[p][: caps[p]]) for p in ("P1", "P2", "P3") if grouped[p]]


def _group_by_dimension(entries: list[dict[str, Any]]) -> list[tuple[str, list[dict[str, Any]]]]:
    by_dim: dict[str, list[dict[str, Any]]] = {}
    for item in entries:
        dim = str(item.get("dimension") or "General").strip() or "General"
        by_dim.setdefault(dim, []).append(item)
    return list(by_dim.items())


def build_fallback_requirements_outreach(
    *,
    title: str,
    channel: str,
    contact_name: str,
    items: list[dict[str, Any]],
    questions: list[dict[str, Any]],
    selected_questions: list[dict[str, Any]] | None = None,
    profile: dict[str, Any] | None = None,
    ready: int | str | None = None,
) -> dict[str, str]:
    """Build a thorough, structured outreach message across Email, WhatsApp, and Slack."""
    clean_title = (title or "your project").strip()
    is_email = channel == "email"
    hdr = (lambda t: f"\n{t}") if is_email else (lambda t: f"\n*{t}*")
    sub = (lambda t: f"{t}:") if is_email else (lambda t: f"*{t}:*")

    confirmed = [i for i in items if i.get("status") == "CONFIRMED" and str(i.get("statement") or "").strip()]
    unclear = [i for i in items if i.get("status") == "UNCLEAR" and str(i.get("statement") or "").strip()]
    missing = [
        i
        for i in items
        if i.get("status") == "MISSING" and str(i.get("unsettled_decision") or i.get("statement") or "").strip()
    ]
    q_groups = _collect_question_groups(items, questions, selected_questions)

    subject = f"Detailed Requirements Review & Open Questions — {clean_title}"[:180]
    lines: list[str] = []
    if is_email:
        lines.append(f"Subject: {subject}")
        lines.append("")

    lines.append(f"Hi {contact_name or 'there'},")
    lines.append("")

    profile_bits = [
        str((profile or {}).get("project_type") or "").strip(),
        str((profile or {}).get("domain") or "").strip(),
        f"{(profile or {}).get('size')} scope" if (profile or {}).get("size") else "",
    ]
    profile_str = ", ".join(b for b in profile_bits if b)
    ready_str = f"{ready}%" if isinstance(ready, int) else "pending confirmation"

    lines.append(
        f"Thank you for sharing the requirements for {clean_title}. "
        f"I completed a full requirements review"
        + (f" ({profile_str})" if profile_str else "")
        + f" — current quote readiness is {ready_str}."
    )
    lines.append(
        "Below is the detailed breakdown of everything we have captured as confirmed, the points that need clarification, "
        "missing decisions to settle, and prioritized questions so we can prepare an accurate estimate and delivery plan."
    )

    if confirmed:
        lines.append(hdr(f"1. Confirmed Requirements & Deliverables ({len(confirmed)})"))
        for dim, group in _group_by_dimension(confirmed):
            lines.append(sub(f"  {dim}"))
            for it in group:
                stmt = str(it.get("statement") or "").strip().rstrip(".")
                quote = str(it.get("quote") or "").strip()
                if quote and quote.lower() != stmt.lower():
                    lines.append(f"  - {stmt} (Client wording: \"{quote}\")")
                else:
                    lines.append(f"  - {stmt}")

    if unclear:
        lines.append(hdr(f"2. Points Needing Clarification ({len(unclear)})"))
        for it in unclear:
            stmt = str(it.get("statement") or "").strip().rstrip(".")
            quote = str(it.get("quote") or "").strip()
            reason = str(it.get("dev_note") or "").strip()
            detail = f' — "{quote}"' if quote else ""
            why = f" | Note: {reason}" if reason else ""
            lines.append(f"  - {stmt}{detail}{why}")

    if missing:
        lines.append(hdr(f"3. Missing Scope Decisions — To Be Confirmed ({len(missing)})"))
        for it in missing:
            issue = str(it.get("unsettled_decision") or it.get("statement") or "").strip().rstrip(".")
            reason = str(it.get("dev_note") or "").strip()
            why = f" | Why needed: {reason}" if reason else ""
            lines.append(f"  - {issue}{why}")

    if q_groups:
        lines.append(hdr("4. Prioritized Questions to Finalize Estimate & Timeline"))
        for prio, qs in q_groups:
            lines.append(sub(f"  {prio} — {PRIORITY_LABELS[prio].title()}"))
            for idx, q_text in enumerate(qs, 1):
                lines.append(f"  {idx}. {q_text}")

    lines.append("")
    if is_email:
        lines.extend(
            [
                "Next Steps:",
                "Please reply inline with your confirmations or edits for the unclear/missing items above. Once confirmed, we will share the finalized proposal, milestone schedule, and fixed/estimated cost breakdown.",
                "",
                "Best regards,",
            ]
        )
    else:
        lines.extend(
            [
                "*Next Steps:*",
                "Please reply directly here with answers or corrections to the open items above. Once confirmed, I will share the finalized estimate and timeline right away.",
            ]
        )

    return {"text": "\n".join(lines).strip(), "subject": subject, "source": "requirements_template"}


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
    profile: dict[str, Any] | None = None,
    ready: int | str | None = None,
) -> dict[str, str]:
    """Use Gemini (with PII redaction & restoration) to write a comprehensive requirements-backed client message across Email, WhatsApp, and Slack."""
    fallback = build_fallback_requirements_outreach(
        title=title,
        channel=channel,
        contact_name=contact_name,
        items=items,
        questions=questions,
        selected_questions=selected_questions,
        profile=profile,
        ready=ready,
    )
    if not api_key:
        return fallback

    confirmed_list = [
        {
            "dimension": i.get("dimension"),
            "statement": i.get("statement"),
            "quote": i.get("quote"),
            "reason": i.get("dev_note"),
        }
        for i in items
        if i.get("status") == "CONFIRMED"
    ]
    unclear_list = [
        {
            "dimension": i.get("dimension"),
            "statement": i.get("statement"),
            "quote": i.get("quote"),
            "vague_term": i.get("vague_term"),
            "reason": i.get("dev_note"),
        }
        for i in items
        if i.get("status") == "UNCLEAR"
    ]
    missing_list = [
        {
            "dimension": i.get("dimension"),
            "issue": i.get("unsettled_decision") or i.get("statement"),
            "reason": i.get("dev_note"),
        }
        for i in items
        if i.get("status") == "MISSING"
    ]
    chosen_questions = [
        {"priority": str((q or {}).get("priority") or "P2"), "text": str((q or {}).get("text") or "").strip()}
        for q in (selected_questions or questions or [])
        if str((q or {}).get("text") or "").strip()
    ]

    payload_obj = {
        "channel": channel,
        "recipient_name": contact_name or "there",
        "project_title": title or "Client Project",
        "project_profile": profile or {},
        "readiness_percent": ready,
        "confirmed_requirements": confirmed_list,
        "unclear_items": unclear_list,
        "missing_decisions": missing_list,
        "priority_questions": chosen_questions,
        "client_request_excerpt": (original_text or "")[:8000],
    }
    redaction = redact_pii(json.dumps(payload_obj, ensure_ascii=False))

    channel_style = (
        "comprehensive, well-structured professional business email using clear section headings and detailed bullet points"
        if channel == "email"
        else f"comprehensive, richly detailed {channel} message using *bold section headers*, clear indented bullet points, and the exact same thoroughness as a detailed business email (do NOT over-shorten or omit confirmed/unclear/missing points)"
    )
    sys_prompt = (
        "You are an experienced Senior Business Analyst and Delivery Lead writing directly to a client based strictly on their analyzed project request. "
        f"Draft a {channel_style}. "
        "Required structure (include ALL analyzed points cleanly, without skipping requirements): "
        "(A) Personalized greeting and clear project context summary. "
        "(B) 'Confirmed Requirements & Deliverables' grouped logically by area, citing concrete numbers, page names, integrations, payment methods, timelines, budgets, or ownership from confirmed_requirements. "
        "(C) 'Points Needing Clarification' explaining each unclear item and why precision is needed before quoting. "
        "(D) 'Missing Scope Decisions (To Be Confirmed)' listing each omitted decision from missing_decisions and why it matters for estimate/scope. "
        "(E) 'Prioritized Questions (P1 / P2 / P3)' numbered clearly so the client can reply point-by-point. "
        "(F) Clear 'Next Steps' and polite closing. "
        "Strict integrity rules: Never invent unstated features, prices, dates, or guarantees; keep placeholders like [REDACTED_EMAIL_1] untouched; return JSON only matching {subject, body}."
    )
    contents = [{"role": "user", "parts": [{"text": f"Generate detailed {channel} outreach draft from:\n{redaction.redacted_text}"}]}]

    try:
        res = await generate_json_with_retry(
            api_key=api_key,
            model=model,
            system_instruction=sys_prompt,
            contents=contents,
            response_schema=OUTREACH_DRAFT_SCHEMA,
            temperature=0.2,
            timeout_seconds=25.0,
            max_output_tokens=4096,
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
