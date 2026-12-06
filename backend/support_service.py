"""Help chatbot, strict problem-only guardrails, typed support tickets, and per-user ticket IDs."""

from __future__ import annotations

import hashlib
import json
import re
import sqlite3
from typing import Any

from .gemini_client import GeminiError, generate_json_with_retry
from .guardrails import GuardrailError, enforce_no_injection, redact_pii, restore_redactions, scrub_secrets_in_text

TICKET_TYPES: list[dict[str, str]] = [
    {
        "value": "analysis_bug",
        "label": "Analysis / Quote Error",
        "default_priority": "high",
        "description": "Wrong Confirmed/Unclear/Missing labels, missing baseline gaps, or Gemini analysis errors.",
    },
    {
        "value": "ui_glitch",
        "label": "UI / Display Issue",
        "default_priority": "medium",
        "description": "Layout glitch, button not responding, light/dark theme contrast, or search filter issue.",
    },
    {
        "value": "account_auth",
        "label": "Login / Account / Session",
        "default_priority": "high",
        "description": "Admin sign-in problem, registration, password change, or guest session reset.",
    },
    {
        "value": "outreach_delivery",
        "label": "Email / WhatsApp / Slack Outreach",
        "default_priority": "high",
        "description": "AI outreach draft issue, SMTP email failure, Slack error, WhatsApp link, or contact delete.",
    },
    {
        "value": "export_data",
        "label": "Export / Project Versioning",
        "default_priority": "medium",
        "description": "Markdown/Text copy issue, JSON export error, or v1/v2 project auto-matching problem.",
    },
    {
        "value": "quota_config",
        "label": "API Key / Quota / Config",
        "default_priority": "medium",
        "description": "Daily analysis quota cap, Gemini API key setup, or rate-limit errors.",
    },
    {
        "value": "other_issue",
        "label": "Other App Problem",
        "default_priority": "low",
        "description": "Any other BriefReady technical issue or bug not covered above.",
    },
]

TICKET_TYPE_MAP: dict[str, dict[str, str]] = {t["value"]: t for t in TICKET_TYPES}
TICKET_STATUSES = ("open", "in_progress", "resolved", "closed")
TICKET_PRIORITIES = ("low", "medium", "high", "critical")

_GREETING_ONLY_RE = re.compile(
    r"^\s*(?:hi+|hello+|hey+|hii+|hola|yo|sup|good\s+(?:morning|afternoon|evening|night)|"
    r"how\s+are\s+you(?:\s+doing)?|what'?s\s+up|who\s+are\s+you|thanks|thank\s+you|bye|ok|cool|nice)[!?. ]*$",
    re.I,
)

_OFFTOPIC_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"\b(?:tell\s+me\s+(?:a\s+)?joke|write\s+(?:a\s+)?(?:poem|story|essay|song|rap|script|letter|speech))\b", re.I),
    re.compile(r"\b(?:recipe|cook|cooking|weather|forecast|horoscope|cricket\s+score|football|movie|celebrity)\b", re.I),
    re.compile(r"\b(?:capital\s+of|president\s+of|prime\s+minister\s+of|who\s+invented|history\s+of)\b", re.I),
    re.compile(r"\b(?:homework|assignment|solve\s+(?:this\s+)?(?:equation|integral|math)|2\s*\+\s*2)\b", re.I),
    re.compile(r"\b(?:write|generate|give\s+me)\s+(?:python|java|c\+\+|javascript|sql|html)\s+(?:code|program|script)\b", re.I),
    re.compile(r"\b(?:let'?s\s+chat|just\s+chatting|talk\s+to\s+me|be\s+my\s+friend|bored|play\s+a\s+game|stock\s+tip|crypto\s+price)\b", re.I),
]

_PROBLEM_OR_APP_SIGNAL_RE = re.compile(
    r"\b(?:bug|error|issue|problem|prblm|prob|broken|fail(?:ed|ing|ure)?|not\s+work(?:ing)?|doesn'?t\s+work|can'?t|cannot|unable|"
    r"stuck|crash(?:ed|ing)?|freeze|frozen|slow|timeout|timed\s*out|block(?:ed|ing)?|wrong|missing|invalid|blank|empty|glitch|"
    r"fix|help|ticket|support|report|login|sign\s*in|password|admin|session|cookie|csrf|gemini|api\s*key|quota|rate\s*limit|"
    r"analy[sz](?:e|is)|quote|confirmed|unclear|brief|checklist|question|outreach|email|whatsapp|slack|smtp|contact|"
    r"export|json|markdown|project|version|search|delete|remove|edit|override|theme|dark|light|upload|import|glossary|button|"
    r"screen|page|400|401|403|404|409|429|500|502|503)\b",
    re.I,
)

_PLAYBOOK_STEPS: dict[str, list[str]] = {
    "analysis_bug": [
        "Verify the request text in Pane A contains specific details (page counts, dates with year, budget, or deliverables).",
        "If `ai_status` shows `not analysed yet`, check `GEMINI_API_KEY` or click Retry once configured.",
        "Use `Edit / override` on any item in Pane B to adjust its label with a one-line reason.",
    ],
    "ui_glitch": [
        "Try refreshing the page or toggling Light/Dark mode in the top bar.",
        "Check whether the issue happens inside Pane A, B, or C or on a specific screen resolution.",
    ],
    "account_auth": [
        "For `/admin/login`, ensure `ADMIN_EMAIL` and `ADMIN_PASSWORD` are set in environment variables (and reset via `python -m backend.admin_reset` if updating an existing DB).",
        "If your session expired, clear cookies for this site or sign in again cleanly.",
    ],
    "outreach_delivery": [
        "Confirm the selected contact has a valid Email, Phone (+country code), or Slack target.",
        "Remember editing the draft clears prior SHA-256 approval — click `Approve this exact text` before sending.",
    ],
    "export_data": [
        "Save brief/question edits via `Save Edits` before downloading JSON or copying Markdown.",
        "Use the top-left `Create` or `Rename` controls if an unrelated prompt needs its own project.",
    ],
    "quota_config": [
        "Check daily quota (`quota_used / daily_quota`) shown under Pane A's message box.",
        "Verify your `GEMINI_API_KEY` and model id under Admin → Config or initial workspace setup.",
    ],
    "other_issue": [
        "Note the exact steps to reproduce, the screen you were on, and any visible red error banner.",
    ],
}

_SUPPORT_REPLY_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "reply": {"type": "STRING"},
        "suggested_type": {"type": "STRING", "enum": [t["value"] for t in TICKET_TYPES]},
        "suggested_priority": {"type": "STRING", "enum": list(TICKET_PRIORITIES)},
        "suggested_subject": {"type": "STRING"},
    },
    "required": ["reply"],
}


def validate_support_chat_message(text: str) -> str:
    """Reject empty, off-topic chat, general AI prompts, and prompt-injection payloads."""
    cleaned = " ".join(str(text or "").split()).strip()
    if len(cleaned) < 4:
        raise GuardrailError(
            "Please describe your BriefReady problem in detail before sending (minimum 4 characters).",
            400,
            "support_too_short",
        )
    if len(cleaned) > 4000:
        raise GuardrailError(
            "Support message is too long (maximum 4,000 characters).",
            400,
            "support_size_cap",
        )

    enforce_no_injection(cleaned)

    if _GREETING_ONLY_RE.match(cleaned):
        raise GuardrailError(
            "This help assistant only handles BriefReady problems and support tickets (casual chat is disabled). "
            "Please describe the bug, error, or issue you are experiencing.",
            400,
            "support_off_topic",
        )

    for pat in _OFFTOPIC_PATTERNS:
        if pat.search(cleaned):
            raise GuardrailError(
                "Off-topic chat is blocked: this chatbot only troubleshoots BriefReady issues and raises support tickets.",
                400,
                "support_off_topic",
            )

    if not _PROBLEM_OR_APP_SIGNAL_RE.search(cleaned):
        raise GuardrailError(
            "I can only help with BriefReady technical problems or support tickets (e.g., analysis errors, login issues, "
            "outreach bugs, export errors, UI glitches, or quota problems). Please describe the issue you ran into.",
            400,
            "support_off_topic",
        )

    return cleaned


def infer_ticket_type(text: str, requested_type: str | None = None) -> str:
    """Respect explicit valid dropdown selection or infer the closest BriefReady problem category."""
    if requested_type and requested_type in TICKET_TYPE_MAP:
        return requested_type
    low = (text or "").lower()
    if any(k in low for k in ("login", "password", "admin", "sign in", "session", "register", "401", "403")):
        return "account_auth"
    if any(k in low for k in ("outreach", "email", "smtp", "whatsapp", "slack", "contact", "hash", "409")):
        return "outreach_delivery"
    if any(k in low for k in ("export", "json", "markdown", "version", "project", "rename", "delete")):
        return "export_data"
    if any(k in low for k in ("quota", "api key", "gemini key", "config", "model", "429")):
        return "quota_config"
    if any(k in low for k in ("ui", "theme", "dark", "light", "layout", "css", "button", "search", "scroll", "display")):
        return "ui_glitch"
    if any(k in low for k in ("analy", "quote", "confirmed", "unclear", "missing", "brief", "question", "glossary")):
        return "analysis_bug"
    return "other_issue"


def user_ticket_prefix(user_id: str) -> str:
    digest = hashlib.sha256((user_id or "guest").encode("utf-8")).hexdigest()[:6].upper()
    return f"TKT-{digest}"


def allocate_user_ticket_code(conn: sqlite3.Connection, user_id: str) -> tuple[str, int]:
    """Allocate a strictly unique per-user sequential ticket code (`TKT-<USER6>-0001`)."""
    row = conn.execute(
        "SELECT COALESCE(MAX(user_seq), 0) AS max_seq FROM support_tickets WHERE user_id = ?",
        (user_id,),
    ).fetchone()
    next_seq = int(row["max_seq"] if row else 0) + 1
    prefix = user_ticket_prefix(user_id)
    code = f"{prefix}-{next_seq:04d}"
    while conn.execute("SELECT 1 FROM support_tickets WHERE ticket_code = ?", (code,)).fetchone():
        next_seq += 1
        code = f"{prefix}-{next_seq:04d}"
    return code, next_seq


def shape_ticket(row: dict[str, Any] | sqlite3.Row) -> dict[str, Any]:
    r = dict(row)
    meta = TICKET_TYPE_MAP.get(r["ticket_type"], TICKET_TYPE_MAP["other_issue"])
    try:
        transcript = json.loads(r.get("chat_transcript_json") or "[]")
    except Exception:
        transcript = []
    return {
        "id": r["id"],
        "ticket_code": r["ticket_code"],
        "user_id": r["user_id"],
        "user_seq": r["user_seq"],
        "user_email": r.get("user_email") or "",
        "user_name": r.get("user_name") or "",
        "ticket_type": r["ticket_type"],
        "ticket_type_label": meta["label"],
        "priority": r["priority"],
        "status": r["status"],
        "subject": r["subject"],
        "description": r["description"],
        "chat_transcript": transcript if isinstance(transcript, list) else [],
        "admin_response": r.get("admin_response") or "",
        "resolved_by": r.get("resolved_by") or None,
        "created_at": r["created_at"],
        "updated_at": r["updated_at"],
        "resolved_at": r.get("resolved_at") or None,
    }


async def generate_support_chat_reply(
    *,
    message: str,
    requested_type: str | None,
    api_key: str,
    model: str,
) -> dict[str, str]:
    """Produce a scoped troubleshooting reply strictly about the reported BriefReady problem."""
    chosen_type = infer_ticket_type(message, requested_type)
    meta = TICKET_TYPE_MAP[chosen_type]
    steps = _PLAYBOOK_STEPS.get(chosen_type, _PLAYBOOK_STEPS["other_issue"])
    default_subject = f"[{meta['label']}] {' '.join(message.split())[:72]}"
    fallback_reply = (
        f"Category: {meta['label']} (priority: {meta['default_priority']}).\n"
        + "\n".join(f"- {s}" for s in steps)
        + "\nIf the issue persists, click 'Raise Ticket' below so the developer/admin team receives your unique ticket ID."
    )

    if not api_key:
        return {
            "reply": fallback_reply,
            "suggested_type": chosen_type,
            "suggested_priority": meta["default_priority"],
            "suggested_subject": default_subject,
        }

    redacted = redact_pii(message)
    sys_prompt = (
        "You are BriefReady's internal support triage assistant. "
        "You ONLY help diagnose issues inside the BriefReady application and prepare bug/support tickets. "
        "If the user's message is not about a BriefReady technical/product issue, refuse briefly and ask them to describe the app problem. "
        "Never write general essays, code tutorials, jokes, or unrelated chat. "
        "Return concise JSON {reply, suggested_type, suggested_priority, suggested_subject} with 2-4 actionable checks."
    )
    contents = [
        {
            "role": "user",
            "parts": [
                {
                    "text": json.dumps(
                        {
                            "selected_category": chosen_type,
                            "selected_category_label": meta["label"],
                            "user_problem": redacted.redacted_text,
                        },
                        ensure_ascii=False,
                    )
                }
            ],
        }
    ]

    try:
        res = await generate_json_with_retry(
            api_key=api_key,
            model=model,
            system_instruction=sys_prompt,
            contents=contents,
            response_schema=_SUPPORT_REPLY_SCHEMA,
            temperature=0.1,
            timeout_seconds=12.0,
            max_output_tokens=600,
        )
        reply = scrub_secrets_in_text(restore_redactions(str(res.get("reply") or "").strip(), redacted.replacements))
        s_type = str(res.get("suggested_type") or chosen_type)
        if s_type not in TICKET_TYPE_MAP:
            s_type = chosen_type
        s_prio = str(res.get("suggested_priority") or TICKET_TYPE_MAP[s_type]["default_priority"])
        if s_prio not in TICKET_PRIORITIES:
            s_prio = TICKET_TYPE_MAP[s_type]["default_priority"]
        s_subj = scrub_secrets_in_text(
            restore_redactions(str(res.get("suggested_subject") or "").strip(), redacted.replacements)
        ) or default_subject
        if reply:
            return {
                "reply": reply,
                "suggested_type": requested_type if (requested_type in TICKET_TYPE_MAP) else s_type,
                "suggested_priority": s_prio,
                "suggested_subject": s_subj[:120],
            }
    except GeminiError:
        pass

    return {
        "reply": fallback_reply,
        "suggested_type": chosen_type,
        "suggested_priority": meta["default_priority"],
        "suggested_subject": default_subject,
    }
