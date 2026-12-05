"""Deterministic Unicode regex rules layer (Page 4-5 Steps 5 & 8)."""

from __future__ import annotations

import re
from typing import Any

# Vague English & Hinglish words/phrases with deterministic reasons
VAGUE_PATTERNS: list[tuple[str, re.Pattern[str], str, str]] = [
    (
        "kal_tak",
        re.compile(r"\bkal\s+tak\b", re.I),
        "Budget & Timeline",
        "'Kal tak' is ambiguous ('kal' means tomorrow or yesterday); confirm exact calendar date.",
    ),
    (
        "kal",
        re.compile(r"\bkal\b", re.I),
        "Budget & Timeline",
        "'Kal' can mean tomorrow or yesterday in Hinglish; confirm exact calendar date.",
    ),
    (
        "jaldi",
        re.compile(r"\b(?:jaldi(?:\s+se)?|jldi)\b", re.I),
        "Budget & Timeline",
        "'Jaldi' is subjective urgency; confirm target launch date.",
    ),
    (
        "fatafat",
        re.compile(r"\bfatafat\b", re.I),
        "Budget & Timeline",
        "'Fatafat' is subjective speed; confirm exact timeline and milestones.",
    ),
    (
        "asap",
        re.compile(r"\b(?:asap|urgent(?:ly)?|quickly|move\s+fast|fast)\b", re.I),
        "Budget & Timeline",
        "Relative speed/urgency without a calendar date or milestone.",
    ),
    (
        "modern",
        re.compile(r"\b(?:modern|premium|sleek|attractive)\b", re.I),
        "Deliverables & Pages",
        "Subjective visual style; ask for 2-3 reference URLs or brand guidelines.",
    ),
    (
        "clean_simple",
        re.compile(r"\b(?:clean\s+and\s+simple|simple|clean|easy\s+to\s+use)\b", re.I),
        "Deliverables & Pages",
        "'Clean/simple' is subjective and may still hide complex admin or workflow scope.",
    ),
    (
        "budget_tight",
        re.compile(r"\b(?:budget\s+is\s+tight|tight\s+budget|sasta|kam\s+budget|low\s+budget|reasonable\s+price)\b", re.I),
        "Budget & Timeline",
        "Budget range is not stated in numbers; confirm ceiling before scoping.",
    ),
    (
        "scale_vague",
        re.compile(r"\b(?:lakhs?\s+of\s+users|millions?\s+of\s+users|viral|everything\s+\w+\s+has)\b", re.I),
        "Target Audience & Scale",
        "Broad scale claim lacks concrete concurrent-user or launch-tier requirements.",
    ),
]

BUDGET_RE = re.compile(
    r"(?:₹\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:k|lakh|lac|crore|cr))?|"
    r"\b(?:rs\.?|inr|usd|\$)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:k|lakh|lac|crore|cr))?\b|"
    r"\b\d[\d,]*(?:\.\d+)?\s*(?:lakh|lac|crore|rupees|inr|usd|dollars)\b)",
    re.I,
)

DATE_RE = re.compile(
    r"\b(?:\d{1,2}\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+\d{2,4})?|"
    r"\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|"
    r"in\s+\d+\s+(?:days?|weeks?|months?))\b",
    re.I,
)

COUNT_RE = re.compile(
    r"\b\d+\s+(?:pages?|screens?|shops?|locations?|languages?|revisions?|users?|products?|clinics?|stores?)\b",
    re.I,
)

URL_RE = re.compile(r"https?://[^\s<>\"']+", re.I)


def _sentence_bounds(text: str, pos: int) -> tuple[int, int]:
    start = pos
    while start > 0 and text[start - 1] not in ".!?\n":
        start -= 1
    end = pos
    while end < len(text) and text[end] not in ".!?\n":
        end += 1
    if end < len(text) and text[end] in ".!?":
        end += 1
    while start < end and text[start].isspace():
        start += 1
    return start, end


def extract_rule_findings(text: str) -> dict[str, Any]:
    """Run deterministic regex extraction over the original client message."""
    items: list[dict[str, Any]] = []
    seen_spans: set[tuple[int, int, str]] = set()
    vague_terms_found: list[dict[str, Any]] = []

    def add_item(
        status: str,
        dimension: str,
        statement: str,
        span_start: int,
        span_end: int,
        reason: str,
        vague_term: str | None = None,
        kind: str = "constraint",
    ) -> None:
        s_start, s_end = _sentence_bounds(text, span_start)
        quote = text[s_start:s_end].strip() or text[span_start:span_end].strip()
        key = (s_start, s_end, status)
        if key in seen_spans and vague_term is None:
            return
        seen_spans.add(key)
        idx = len(items) + 1
        items.append(
            {
                "id": f"rule_{idx}",
                "dimension": dimension,
                "status": status,
                "statement": statement,
                "quote": quote,
                "quote_verified": True,
                "range": {"start": s_start, "end": s_end},
                "vague_term": vague_term,
                "dev_note": reason,
                "unsettled_decision": None,
                "kind": kind,
                "actor": "client" if kind in ("constraint", "context") else "not stated",
                "reading": f"Detected deterministically by rule ({reason})",
                "srs_section": "Scope" if dimension == "Deliverables & Pages" else "Other",
                "source_layer": "rules",
            }
        )

    # 1. Vague / Hinglish words
    for tag, pattern, dim, reason in VAGUE_PATTERNS:
        for match in pattern.finditer(text):
            term = match.group(0)
            # Avoid matching "kal" inside "kal tak" separately if "kal tak" already matched
            if tag == "kal" and any(v["start"] <= match.start() < v["end"] for v in vague_terms_found):
                continue
            vague_terms_found.append(
                {"term": term, "start": match.start(), "end": match.end(), "reason": reason, "dimension": dim}
            )
            add_item(
                status="UNCLEAR",
                dimension=dim,
                statement=f"Unclear wording: '{term}'",
                span_start=match.start(),
                span_end=match.end(),
                reason=reason,
                vague_term=term,
                kind="constraint",
            )

    # 2. Concrete budgets
    for match in BUDGET_RE.finditer(text):
        val = match.group(0).strip()
        add_item(
            status="CONFIRMED",
            dimension="Budget & Timeline",
            statement=f"Stated budget: {val}",
            span_start=match.start(),
            span_end=match.end(),
            reason="Explicit numeric budget figure stated.",
            kind="constraint",
        )

    # 3. Concrete dates/durations
    for match in DATE_RE.finditer(text):
        val = match.group(0).strip()
        has_year = bool(re.search(r"\b\d{4}\b|\b\d+\s+(?:days?|weeks?|months?)\b", val, re.I))
        add_item(
            status="CONFIRMED" if has_year else "UNCLEAR",
            dimension="Budget & Timeline",
            statement=f"Timeline reference: {val}",
            span_start=match.start(),
            span_end=match.end(),
            reason="Explicit duration/date with year stated."
            if has_year
            else "Calendar date lacks year or time zone.",
            vague_term=None if has_year else val,
            kind="constraint",
        )

    # 4. Concrete counts
    for match in COUNT_RE.finditer(text):
        val = match.group(0).strip()
        dim = "Target Audience & Scale" if re.search(r"users?|clinics?|stores?|shops?", val, re.I) else "Deliverables & Pages"
        add_item(
            status="CONFIRMED",
            dimension=dim,
            statement=f"Concrete quantity stated: {val}",
            span_start=match.start(),
            span_end=match.end(),
            reason="Explicit numeric quantity stated.",
            kind="context",
        )

    # 5. Links
    for match in URL_RE.finditer(text):
        add_item(
            status="CONFIRMED",
            dimension="Deliverables & Pages",
            statement=f"Reference link provided: {match.group(0)}",
            span_start=match.start(),
            span_end=match.end(),
            reason="Concrete URL reference supplied.",
            kind="client_content",
        )

    return {"items": items, "vague_terms": vague_terms_found}
