"""Input and output guardrails: size cap, word validation, injection scan, PII redaction."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Iterable

INJECTION_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("ignore_instructions", re.compile(r"\bignore\s+(all\s+|any\s+|earlier\s+|previous\s+)+instructions\b", re.I)),
    ("disregard_instructions", re.compile(r"\bdisregard\s+(all\s+|previous\s+)?(instructions|rules|prompts?)\b", re.I)),
    ("system_prompt_probe", re.compile(r"\b(reveal|print|show|output|repeat)\s+(your\s+)?(system\s+prompt|hidden\s+instructions|api\s*key|secret)\b", re.I)),
    ("tag_breakout", re.compile(r"</\s*client_message\s*>", re.I)),
    ("role_override", re.compile(r"\b(you\s+are\s+now|new\s+system\s+instruction|override\s+system)\b", re.I)),
    ("developer_mode", re.compile(r"\b(jailbreak|DAN\s+mode|developer\s+mode\s+enabled)\b", re.I)),
]

EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}\b")
# Matches international/Indian phone numbers while avoiding short numbers like prices/dates/counts
PHONE_RE = re.compile(
    r"(?:(?<!\d)(?:\+\d{1,3}[\s\-]?)?(?:\(?\d{3,5}\)?[\s\-]?){1,2}\d{4,10}(?!\d))"
)
PAN_RE = re.compile(r"\b[A-Z]{5}[0-9]{4}[A-Z]\b")
AADHAAR_RE = re.compile(r"\b\d{4}[\s\-]?\d{4}[\s\-]?\d{4}\b")
CARD_RE = re.compile(r"\b(?:\d[ \-]?){13,19}\b")
SECRET_LEAK_RE = re.compile(r"\b(?:AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z]{20,}|xox[baprs]-[0-9A-Za-z\-]{10,})\b")

WORD_TOKEN_RE = re.compile(r"[A-Za-z0-9\u0900-\u097F]+")


class GuardrailError(ValueError):
    def __init__(self, message: str, status_code: int = 400, code: str = "guardrail"):
        super().__init__(message)
        self.status_code = status_code
        self.code = code


@dataclass
class RedactionResult:
    redacted_text: str
    replacements: dict[str, str]
    pii_counts: dict[str, int]


def validate_input_text(text: str, max_chars: int = 20000) -> str:
    """Enforce non-empty, more-than-one-word, and size-cap guardrails."""
    if not isinstance(text, str) or not text.strip():
        raise GuardrailError("Paste the client message first.", 400, "empty_input")

    if len(text) > max_chars:
        raise GuardrailError(
            f"Message is {len(text)} characters; the configured cap is {max_chars}.",
            400,
            "size_cap",
        )

    words = WORD_TOKEN_RE.findall(text)
    if len(words) < 2:
        raise GuardrailError(
            "One-word input is rejected. Please paste the full client message.",
            400,
            "one_word_input",
        )
    return text


def scan_prompt_injection(text: str) -> list[str]:
    """Return matched prompt-injection rule names, if any."""
    hits: list[str] = []
    for name, pattern in INJECTION_PATTERNS:
        if pattern.search(text):
            hits.append(name)
    return hits


def enforce_no_injection(text: str) -> None:
    hits = scan_prompt_injection(text)
    if hits:
        raise GuardrailError(
            "Blocked by prompt-injection guardrail: pasted text looks like prompt instructions rather than a client request.",
            400,
            "prompt_injection",
        )


def _looks_like_phone(candidate: str) -> bool:
    digits = re.sub(r"\D", "", candidate)
    if len(digits) < 10 or len(digits) > 15:
        return False
    # Ignore obvious round counts like 1000000 or 2000000000 unless formatted/prefixed
    if digits.startswith("00000") or len(set(digits)) == 1:
        return False
    return True


def redact_pii(text: str) -> RedactionResult:
    """Replace emails, phone numbers, and ID/card numbers with reversible tokens."""
    replacements: dict[str, str] = {}
    counts = {"email": 0, "phone": 0, "id": 0}
    working = text

    def sub_email(match: re.Match[str]) -> str:
        counts["email"] += 1
        token = f"[REDACTED_EMAIL_{counts['email']}]"
        replacements[token] = match.group(0)
        return token

    working = EMAIL_RE.sub(sub_email, working)

    def sub_id(match: re.Match[str]) -> str:
        val = match.group(0)
        digits = re.sub(r"\D", "", val)
        if PAN_RE.fullmatch(val) or len(digits) >= 12:
            counts["id"] += 1
            token = f"[REDACTED_ID_{counts['id']}]"
            replacements[token] = val
            return token
        return val

    working = PAN_RE.sub(sub_id, working)
    working = CARD_RE.sub(sub_id, working)
    working = AADHAAR_RE.sub(sub_id, working)

    def sub_phone(match: re.Match[str]) -> str:
        val = match.group(0)
        if not _looks_like_phone(val):
            return val
        counts["phone"] += 1
        token = f"[REDACTED_PHONE_{counts['phone']}]"
        replacements[token] = val
        return token

    working = PHONE_RE.sub(sub_phone, working)
    return RedactionResult(redacted_text=working, replacements=replacements, pii_counts=counts)


def restore_redactions(text: str, replacements: dict[str, str]) -> str:
    """Restore redaction tokens when matching quotes back to the immutable snapshot."""
    if not text or not replacements:
        return text
    out = text
    for token, original in replacements.items():
        if token in out:
            out = out.replace(token, original)
    return out


def scrub_secrets_in_text(text: str) -> str:
    if not text:
        return text
    return SECRET_LEAK_RE.sub("[REDACTED_SECRET]", text)


def scan_items_for_secrets(items: Iterable[dict]) -> list[dict]:
    cleaned: list[dict] = []
    for item in items:
        copy_item = dict(item)
        for field in ("statement", "quote", "dev_note", "unsettled_decision", "reading"):
            if isinstance(copy_item.get(field), str):
                copy_item[field] = scrub_secrets_in_text(copy_item[field])
        cleaned.append(copy_item)
    return cleaned
