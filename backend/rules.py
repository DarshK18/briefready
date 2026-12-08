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
    (
        "outside_context",
        re.compile(
            r"\b(?:as\s+discussed(?:\s+earlier)?|as\s+we\s+discussed|as\s+usual|the\s+usual|"
            r"same\s+as\s+(?:last\s+time|before|always|usual)|like\s+last\s+time|"
            r"you\s+know\s+what\s+i\s+mean|you\s+know\s+the\s+drill|as\s+agreed)\b",
            re.I,
        ),
        "Deliverables & Pages",
        "Refers to outside conversation/context missing from this message; spell out details explicitly.",
    ),
    (
        "comparison_no_baseline",
        re.compile(
            r"\b(?:better|faster|cheaper|easier|cleaner|nicer|prettier|lighter|simpler|more\s+modern|more\s+professional)\s+than\s+(?:it|this|that|now|before|currently)\b|"
            r"\b(?:better|faster|cheaper|easier|cleaner|nicer)\s+than\s+the\s+(?:current|existing|old)\b",
            re.I,
        ),
        "Definition of Done",
        "Comparison gives no concrete benchmark metric or current baseline.",
    ),
    (
        "conditional_later",
        re.compile(
            r"\b(?:if\s+(?:the\s+)?budget\s+allows?|maybe\s+later|phase\s*2\s+later|later\s+if\s+budget)\b",
            re.I,
        ),
        "Core Features & Functionality",
        "Conditional / phase-2 feature scope is unsettled and needs explicit Phase 1 include/exclude sign-off.",
    ),
]

BRAND_REFERENCE_RE = re.compile(
    r"\b(?:[Ll]ike|[Ss]imilar to|[Aa]s good as|[Cc]lone of|[Jj]ust like|[Ss]ame as|[Ii]nspired by)\s+(?:the\s+)?(?:[A-Z][a-zA-Z0-9.]*(?:\s+[A-Z][a-zA-Z0-9.]*)?)"
)

_MONTH_NUM: dict[str, int] = {
    "jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3,
    "apr": 4, "april": 4, "may": 5, "jun": 6, "june": 6,
    "jul": 7, "july": 7, "aug": 8, "august": 8, "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10, "nov": 11, "november": 11, "dec": 12, "december": 12,
}


def _days_in_month(month: int, year: int | None) -> int:
    if month == 2:
        if year is None:
            return 29
        leap = year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)
        return 29 if leap else 28
    return 30 if month in (4, 6, 9, 11) else 31


def _is_impossible_calendar_date(quote: str) -> bool:
    """Return True for impossible calendar dates like 31 February 2027."""
    m1 = re.search(r"\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]+)\b(?:\s*,?\s*(\d{4}))?", quote, re.I)
    if m1 and m1.group(2).lower() in _MONTH_NUM:
        day = int(m1.group(1))
        month = _MONTH_NUM[m1.group(2).lower()]
        year = int(m1.group(3)) if m1.group(3) else None
        if day < 1 or day > _days_in_month(month, year):
            return True
    m2 = re.search(r"\b([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:\s*,?\s*(\d{4}))?", quote, re.I)
    if m2 and m2.group(1).lower() in _MONTH_NUM:
        month = _MONTH_NUM[m2.group(1).lower()]
        day = int(m2.group(2))
        year = int(m2.group(3)) if m2.group(3) else None
        if day < 1 or day > _days_in_month(month, year):
            return True
    return False

_RANGE_UPPER = (
    r"(?:\s*(?:to|-|–|or|up\s+to)\s*"
    r"(?:(?:₹|\$|€|£|(?:rs\.?|inr|usd|eur|gbp)\s*))?"
    r"\d[\d,]*(?:\.\d+)?(?:\s*(?:k|lakh|lac|crore|cr))?)?"
)

BUDGET_RE = re.compile(
    rf"(?:(?:₹|\$|€|£)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:k|lakh|lac|crore|cr))?{_RANGE_UPPER}(?:\s*(?:lakh|lac|crore|rupees|inr|usd|dollars|eur|euros?|gbp|pounds?))?|"
    rf"\b(?:rs\.?|inr|usd|eur|gbp)\s*\d[\d,]*(?:\.\d+)?(?:\s*(?:k|lakh|lac|crore|cr))?{_RANGE_UPPER}(?:\s*(?:k|lakh|lac|crore|cr|rupees|inr|usd|dollars))?\b|"
    rf"\b\d[\d,]*(?:\.\d+)?{_RANGE_UPPER}\s*(?:lakh|lac|crore|rupees|inr|usd|dollars)\b)",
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

HEADER_DATE_LINE_RE = re.compile(r"^\s*(?:date|sent|dated|time|timestamp)\s*:", re.I)

_IN_APP_AMOUNT_RE = re.compile(
    r"\b(?:orders?|under\s+(?:rs\.?|inr|\$|₹)|below\s+(?:rs\.?|inr|\$|₹)|above\s+(?:rs\.?|inr|\$|₹)|"
    r"cash\s+on\s+delivery|cod|loyalty|points?|spent|redeem(?:ed)?|fee|fees|application\s+fee|"
    r"charge|charges|ticket|cart|coupon|discount|credit\s+limit|consultation|commission|"
    r"subscription|plan|per\s+(?:month|year|user|order|item|point|transaction))\b",
    re.I,
)
_EXPLICIT_BUDGET_RE = re.compile(
    r"\b(?:project\s+)?(?:budget|fixed\s+price|cost\s+ceiling|price\s+ceiling|quote|estimate)\b",
    re.I,
)


def is_project_budget_quote(quote: str, dimension: str = "", allow_untagged: bool = False) -> bool:
    """Return True only when the monetary phrase describes project budget/cost, not an in-product business rule."""
    if _IN_APP_AMOUNT_RE.search(quote) and not _EXPLICIT_BUDGET_RE.search(quote):
        return False
    if _EXPLICIT_BUDGET_RE.search(quote) or dimension == "Budget & Timeline":
        return True
    return bool(allow_untagged or re.search(r"\b(?:lakh|lac|crore|cr)\b", quote, re.I))


def _line_at(text: str, pos: int) -> str:
    ls = text.rfind("\n", 0, pos) + 1
    le = text.find("\n", pos)
    if le == -1:
        le = len(text)
    return text[ls:le]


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
    seen_spans: set[tuple[int, int, str, str]] = set()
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
        key = (s_start, s_end, status, dimension)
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

    for match in BRAND_REFERENCE_RE.finditer(text):
        term = match.group(0).strip()
        add_item(
            status="UNCLEAR",
            dimension="Deliverables & Pages",
            statement=f"Reference to another brand/product: '{term}'",
            span_start=match.start(),
            span_end=match.end(),
            reason="Naming a product/brand does not specify which layout, features, or workflow to copy.",
            vague_term=term,
            kind="goal",
        )

    # 2. Concrete budgets (ignore in-app business rule figures like COD limits or loyalty points)
    for match in BUDGET_RE.finditer(text):
        s_start, s_end = _sentence_bounds(text, match.start())
        sent_quote = text[s_start:s_end].strip()
        if not is_project_budget_quote(sent_quote, ""):
            continue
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

    # 3. Concrete dates/durations (skip message header metadata lines like "Date: 5 December 2026")
    for match in DATE_RE.finditer(text):
        if HEADER_DATE_LINE_RE.match(_line_at(text, match.start())):
            continue
        val = match.group(0).strip()
        if _is_impossible_calendar_date(val):
            add_item(
                status="UNCLEAR",
                dimension="Budget & Timeline",
                statement=f"Impossible calendar date: {val}",
                span_start=match.start(),
                span_end=match.end(),
                reason="This date does not exist on the calendar and cannot be a valid deadline.",
                vague_term=val,
                kind="constraint",
            )
            continue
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

    # 6. Clause-level extraction for explicit product deliverables, pages, payments, features, assets, hosting, DoD
    clause_extractors: list[tuple[re.Pattern[str], str, str, str, str]] = [
        (
            re.compile(
                r"\b(?:out\s+of\s+scope|excluded|not\s+included|no\s+mobile\s+app|not\s+required\s+in\s+(?:v1|phase\s*1))\b",
                re.I,
            ),
            "Deliverables & Pages",
            "Explicit scope exclusion stated",
            "Explicitly excludes listed items from initial project scope.",
            "constraint",
        ),
        (
            re.compile(
                r"\b(?:pages?|screens?|sections?|views?|modules?)\s*:\s*[^.\n]+|"
                r"\b(?:home|about|contact|services|menu|gallery|checkout|doctors?)\b[^.\n]{0,40},\s*[^.\n]{0,40}\b(?:home|about|contact|services|menu|gallery|checkout|doctors?)\b",
                re.I,
            ),
            "Deliverables & Pages",
            "Explicit pages / screen list stated",
            "Named pages or screen structure specified in request.",
            "goal",
        ),
        (
            re.compile(
                r"\b(?:management\s+platform|booking\s+website|e-?commerce\s+(?:store|site|website)|"
                r"dealer\s+portal|inventory\s+system|android\s+and\s+ios|ios\s+and\s+android|"
                r"for\s+(?:our|the|b2b|b2c)?\s*(?:agents?|customers?|patients?|doctors?|dealers?|students?|employees?|clinic|bakery|hospital|restaurant))\b",
                re.I,
            ),
            "Deliverables & Pages",
            "Target deliverable and user group defined",
            "Concrete product type and target users are explicitly identified.",
            "goal",
        ),
        (
            re.compile(
                r"\b(?:upi|razorpay|stripe|paypal|paytm|phonepe|gpay|cash\s+on\s+delivery|"
                r"credit\s+card|debit\s+card|net\s*banking|wallets?|payment\s+(?:by|via|gateway|methods?)|no\s+online\s+payments?|no\s+user\s+login|(?:do\s+)?not\s+need\s+user\s+login)\b",
                re.I,
            ),
            "Core Features & Functionality",
            "Payment / access requirement specified",
            "Concrete payment method, billing, or access rule stated.",
            "feature",
        ),
        (
            re.compile(
                r"\b(?:photo\s+upload|file\s+upload|upload\s+(?:a\s+)?(?:photo|photos|image|images|picture|pictures|file|files)|"
                r"appointment\s+booking|table\s+booking|order\s+tracking|"
                r"admin\s+(?:panel|dashboard)|otp\s+login|role[- ]based|search\s+and\s+filter|"
                r"whatsapp\s+(?:alerts?|notifications?)|email\s+notifications?|sms\s+alerts?|inventory\s+management|update\s+daily\s+stock|loyalty)\b",
                re.I,
            ),
            "Core Features & Functionality",
            "Core interactive feature specified",
            "Specific functional workflow or integration named by client.",
            "feature",
        ),
        (
            re.compile(
                r"\b(?:provide|supply|design|create|write|handle|manage)\b.{0,35}\b(?:product\s+photos?|banners?|videos?|logo|copy|copywriting|descriptions?|catalog(?:ue)?|maintenance|updates?)\b|"
                r"\b(?:we|our\s+\w+\s*team|client|team|bakery|designer|brother|staff)\s+will\s+(?:provide|supply|write|create|handle|manage)\b",
                re.I,
            ),
            "Content & Assets Ownership",
            "Content, assets, or task ownership stated",
            "Clear division of asset delivery or operational responsibility.",
            "client_content",
        ),
        (
            re.compile(
                r"\b(?:aws|gcp|google\s+cloud|azure|vercel|netlify|railway|heroku|digitalocean|cloudflare|"
                r"shopify|wordpress|webflow|own\s+domain|already\s+own\s+(?:the\s+)?(?:domain|hosting)|"
                r"hosting\s+(?:on|via|provided)|load\s+in\s+under\s+\d+\s*(?:sec|seconds?|s)\b|delivery\s+within\s+\d+\s*(?:km|miles?))\b",
                re.I,
            ),
            "Technical Constraints & Hosting",
            "Platform, performance, or operational constraint stated",
            "Infrastructure, latency, delivery radius, or platform constraint specified.",
            "non_functional",
        ),
        (
            re.compile(
                r"\b(?:\d+\s+revisions?|revision\s+rounds?|uat\s+sign[- ]off|acceptance\s+criteria|post[- ]launch\s+support|qa\s+testing|browser\s+testing)\b",
                re.I,
            ),
            "Definition of Done",
            "Acceptance, revisions, or support term stated",
            "Explicit launch acceptance, testing, or post-launch term given.",
            "non_functional",
        ),
    ]

    for pat, dim, summary_prefix, reason, kind in clause_extractors:
        for match in pat.finditer(text):
            if HEADER_DATE_LINE_RE.match(_line_at(text, match.start())):
                continue
            s_start, s_end = _sentence_bounds(text, match.start())
            sent = text[s_start:s_end].strip()
            if not sent:
                continue
            # Avoid duplicating same sentence already extracted as an exclusion or same status+dim CONFIRMED
            if any(
                it["status"] == "CONFIRMED"
                and it.get("range")
                and it["range"]["start"] == s_start
                and it["range"]["end"] == s_end
                and (
                    it["dimension"] == dim
                    or "out of scope" in sent.lower()
                )
                for it in items
            ):
                continue
            snippet = sent[:90].rstrip(" .,:;")
            add_item(
                status="CONFIRMED",
                dimension=dim,
                statement=f"{summary_prefix}: {snippet}" if len(sent) > 65 else snippet,
                span_start=match.start(),
                span_end=match.end(),
                reason=reason,
                kind="client_task" if "maintenance" in sent.lower() or "manage" in sent.lower() else kind,
            )

    return {"items": items, "vague_terms": vague_terms_found}


def _has_settled_deadline(lower_text: str, confirmed_blob: str, raw_text: str) -> bool:
    """Return True only when a concrete calendar launch date (with year) is specified."""
    launch_sentences: list[str] = []
    for line in raw_text.splitlines():
        if HEADER_DATE_LINE_RE.match(line):
            continue
        for sent in re.split(r"[.!?]+", line):
            clean = sent.strip()
            if not clean:
                continue
            if re.search(
                r"\b(?:support|warranty|credit|trial|catalog(?:ue)?|photos?|bios?|shared?\s+by|provide)\b",
                clean,
                re.I,
            ) and not re.search(r"\b(?:go[- ]live|target\s+launch|launch|deadline)\b", clean, re.I):
                continue
            launch_sentences.append(clean)
    non_header_text = "\n".join(launch_sentences)

    for match in DATE_RE.finditer(non_header_text):
        val = match.group(0)
        if re.search(r"\b\d{4}\b", val) and not _is_impossible_calendar_date(val):
            return True
    if re.search(
        r"\b(?:q[1-4]\s*20\d{2}|20\d{2}-\d{2}-\d{2}|"
        r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+20\d{2})\b",
        non_header_text.lower(),
    ):
        return True
    return bool(
        re.search(r"\b(?:deadline|launch|go[- ]live|due)\b", confirmed_blob)
        and re.search(r"\b20\d{2}\b", confirmed_blob)
    )


def _has_settled_budget(lower_text: str, confirmed_blob: str, raw_text: str) -> bool:
    for match in BUDGET_RE.finditer(raw_text):
        s_start, s_end = _sentence_bounds(raw_text, match.start())
        sent_quote = raw_text[s_start:s_end].strip()
        if is_project_budget_quote(sent_quote, "", allow_untagged=True):
            return True
    if BUDGET_RE.search(confirmed_blob) and is_project_budget_quote(confirmed_blob, "Budget & Timeline"):
        return True
    return bool(re.search(r"(?:€|£|\$)\s*\d[\d,]*|\b\d[\d,]*\s*(?:eur|euros?|gbp|pounds?|k\s+(?:usd|inr|budget))\b", lower_text))


def _has_settled_pages(lower_text: str, confirmed_blob: str) -> bool:
    if re.search(
        r"\b(?:\d+\s+(?:pages?|screens?|views?|tabs?|sections?)|single[- ]page|one[- ]page|landing\s+page)\b"
        r"|\b(?:pages?|screens?)\s*:",
        lower_text,
    ):
        return True
    return bool(re.search(r"\b(?:\d+\s+(?:pages?|screens?)|page\s+list|sitemap)\b", confirmed_blob))


def _make_missing_item(
    item_id: str,
    dimension: str,
    statement: str,
    unsettled: str,
    dev_note: str,
    srs_section: str,
    priority: str,
    question_text: str,
) -> dict[str, Any]:
    return {
        "id": item_id,
        "dimension": dimension,
        "status": "MISSING",
        "statement": statement,
        "quote": None,
        "quote_verified": False,
        "range": None,
        "vague_term": None,
        "dev_note": dev_note,
        "unsettled_decision": unsettled,
        "srs_section": srs_section,
        "kind": "context",
        "actor": "not stated",
        "reading": f"Important scoping decision omitted from the request ({unsettled}).",
        "resolves": None,
        "question": {"priority": priority, "text": question_text},
    }


def detect_missing_baseline_gaps(
    text: str,
    existing_items: list[dict[str, Any]],
    dims: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Deterministically audit omitted core brief decisions (date, pages, images/content, payment, budget, hosting, DoD).

    Only emits MISSING entries (never fabricates CONFIRMED facts) for enabled dimensions when neither the
    client's message nor existing MISSING items settle the decision.
    """
    enabled_dims = {d["name"] for d in dims if d.get("enabled", True)}
    lower = text.lower()
    confirmed_blob = " ".join(
        f"{i.get('statement') or ''} {i.get('quote') or ''}"
        for i in existing_items
        if i.get("status") == "CONFIRMED"
    ).lower()
    missing_blob = " ".join(
        f"{i.get('statement') or ''} {i.get('unsettled_decision') or ''}"
        for i in existing_items
        if i.get("status") == "MISSING"
    ).lower()

    gaps: list[dict[str, Any]] = []
    next_idx = len(existing_items) + 1

    def maybe_add(
        tag: str,
        dimension: str,
        missing_check_re: str,
        statement: str,
        unsettled: str,
        dev_note: str,
        srs_section: str,
        priority: str,
        question_text: str,
    ) -> None:
        nonlocal next_idx
        if dimension not in enabled_dims:
            return
        if re.search(missing_check_re, missing_blob, re.I):
            return
        gaps.append(
            _make_missing_item(
                item_id=f"gap_{tag}_{next_idx}",
                dimension=dimension,
                statement=statement,
                unsettled=unsettled,
                dev_note=dev_note,
                srs_section=srs_section,
                priority=priority,
                question_text=question_text,
            )
        )
        next_idx += 1

    # 1. Exact calendar launch date / deadline
    if not _has_settled_deadline(lower, confirmed_blob, text):
        maybe_add(
            tag="deadline",
            dimension="Budget & Timeline",
            missing_check_re=r"\b(?:deadline|launch\s+date|delivery\s+date|go[- ]live|calendar\s+date|due\s+date|timeframe)\b",
            statement="Deadline / target calendar launch date is not settled",
            unsettled="Deadline / target launch date",
            dev_note="No concrete calendar launch date with year is stated; urgency words do not set delivery milestones.",
            srs_section="Other",
            priority="P1",
            question_text="What exact target launch date (with year) and interim milestone dates are you aiming for?",
        )

    # 2. Numeric budget / pricing ceiling
    if not _has_settled_budget(lower, confirmed_blob, text):
        maybe_add(
            tag="budget",
            dimension="Budget & Timeline",
            missing_check_re=r"\b(?:budget|cost\s+range|price\s+ceiling|pricing\s+limit|spend)\b",
            statement="Project budget range or ceiling is not stated",
            unsettled="Budget range / commercial ceiling",
            dev_note="Without a concrete budget range, architecture and phased scope cannot be scoped accurately.",
            srs_section="Other",
            priority="P1",
            question_text="What budget range or upper cap have you allocated for this project?",
        )

    # 3. Page / screen count & deliverables structure
    is_ui_project = bool(
        re.search(
            r"\b(?:website|web|site|web\s*app|portal|platform|system|software|application|store|shop|ecommerce|"
            r"marketplace|catalog(?:ue)?|directory|landing|portfolio|redesign|app|mobile|android|ios|saas|dashboard|crm|erp|booking|ordering)\b",
            lower,
        )
        or len(text.split()) <= 50
    )
    if is_ui_project and not _has_settled_pages(lower, confirmed_blob):
        maybe_add(
            tag="pages",
            dimension="Deliverables & Pages",
            missing_check_re=r"\b(?:pages?|screens?|sitemap|deliverables\s+list)\b",
            statement="Exact number of pages/screens and deliverables breakdown is not stated",
            unsettled="Pages / screen count & deliverables list",
            dev_note="Page or screen count directly drives design, frontend effort, and timeline.",
            srs_section="Scope",
            priority="P1",
            question_text="How many pages or screens do you need, and can you list the key sections?",
        )

    # 4. Images, media & copy/content ownership
    has_images = bool(
        re.search(r"\b(?:images?|photos?|pictures?|pics?|photographs?|logo|branding|visual\s+assets?|media\s+assets?)\b", lower)
    )
    has_copy = bool(
        re.search(
            r"\b(?:copywriting|website\s+copy|menu\s+content)\b|"
            r"\b(?:content|copy|text|descriptions?)\b.{0,30}\b(?:come\s+from|write|provide|supply|ready|ourselves|myself)\b|"
            r"\b(?:write|provide|supply)\b.{0,30}\b(?:content|copy|text|descriptions?)\b",
            lower,
        )
    )
    if not has_images and not has_copy:
        if not re.search(r"\b(?:images?|photos?|content|copy)\b", missing_blob):
            maybe_add(
                tag="assets",
                dimension="Content & Assets Ownership",
                missing_check_re=r"\b(?:images?|photos?|content|copywriting)\b",
                statement="Ownership of images, photos, copywriting, and brand content is not settled",
                unsettled="Images, photography & content ownership",
                dev_note="Clarifying who provides photos, logos, and written page copy prevents launch blockers.",
                srs_section="Overall Description",
                priority="P2",
                question_text="Will you supply the photos/images, logo, and written page copy, or do you need us to create them?",
            )
    elif not has_images:
        maybe_add(
            tag="images",
            dimension="Content & Assets Ownership",
            missing_check_re=r"\b(?:images?|photos?|pictures?|visual\s+assets?|photography)\b",
            statement="Ownership of images, photography, and visual assets is not stated",
            unsettled="Images & visual assets ownership",
            dev_note="Written copy ownership was noted, but photo/image/logo responsibility is unset.",
            srs_section="Overall Description",
            priority="P2",
            question_text="Who will provide the photos, product images, and branding assets (client or team)?",
        )
    elif not has_copy:
        maybe_add(
            tag="content",
            dimension="Content & Assets Ownership",
            missing_check_re=r"\b(?:content|copy|copywriting|text|descriptions?)\b",
            statement="Ownership of written copy and page content is not stated",
            unsettled="Content & copywriting ownership",
            dev_note="Visual assets ownership was noted, but text/copywriting responsibility is unset.",
            srs_section="Overall Description",
            priority="P2",
            question_text="Who will write and supply the final text copy and descriptions for each page?",
        )

    # 5. Payment methods, gateway & payment flow (unless purely internal tool)
    is_internal_noncommercial = bool(
        re.search(r"\binternal\s+(?:inventory|tracker|tool|dashboard)\b", lower)
        and not re.search(r"\b(?:pay|payment|order|sell|checkout|fee|invoice|billing)\b", lower)
    )
    has_payment = bool(
        re.search(
            r"\b(?:upi|razorpay|stripe|paypal|paytm|phonepe|gpay|cash\s+on\s+delivery|cod|credit\s+card|debit\s+card|net\s*banking|card\s+and\s+upi|pay\s+by\s+\w+|payment\s+(?:gateway|methods?)|no\s+online\s+payments?)\b",
            lower,
        )
        or re.search(r"\b(?:upi|razorpay|stripe|paypal|payment\s+method)\b", confirmed_blob)
    )
    if not is_internal_noncommercial and not has_payment:
        maybe_add(
            tag="payment",
            dimension="Core Features & Functionality",
            missing_check_re=r"\b(?:payments?|checkout|gateway|billing|pricing\s+plan)\b",
            statement="Payment functionality, accepted methods/gateway, and billing terms are not stated",
            unsettled="Payment methods, gateway & billing flow",
            dev_note="Online checkout gateways, taxes/invoices, or commercial payment terms significantly impact scope.",
            srs_section="Functional",
            priority="P1",
            question_text="Will customers pay online (and via which gateway/methods like UPI, cards, Razorpay, Stripe), or is this non-transactional?",
        )

    # 6. Hosting & domain ownership
    has_hosting = bool(
        re.search(
            r"\b(?:aws|gcp|google\s+cloud|azure|vercel|netlify|railway|heroku|digitalocean|cloudflare|shopify|wix|wordpress|webflow|host(?:ed|ing)?|on[- ]prem|domain\s+(?:name|owned|ready|registered))\b",
            lower,
        )
        or re.search(r"\b(?:host|hosting|aws|cloud|server|domain)\b", confirmed_blob)
    )
    if not has_hosting:
        maybe_add(
            tag="hosting",
            dimension="Technical Constraints & Hosting",
            missing_check_re=r"\b(?:host|hosting|domain|deployment|infrastructure|server)\b",
            statement="Hosting environment and domain ownership are not stated",
            unsettled="Hosting & domain ownership",
            dev_note="Deployment provider, server setup, and domain management affect launch planning and recurring costs.",
            srs_section="Non-functional",
            priority="P2",
            question_text="Do you already own a domain and hosting provider, or should we set those up for you?",
        )

    # 7. Testing, revisions & definition of done
    has_dod = bool(
        re.search(
            r"\b(?:uat|acceptance\s+criteria|definition\s+of\s+done|revision\s+rounds?|\d+\s+revisions?|sign[- ]off|test\s+plan)\b",
            lower,
        )
    )
    if not has_dod:
        maybe_add(
            tag="dod",
            dimension="Definition of Done",
            missing_check_re=r"\b(?:definition\s+of\s+done|acceptance|revisions?|testing|sign[- ]off|qa)\b",
            statement="Testing criteria, revision limits, and definition of done are not stated",
            unsettled="Testing, revisions & definition of done",
            dev_note="Setting revision caps, browser/device QA expectations, and sign-off criteria avoids scope creep.",
            srs_section="Other",
            priority="P2",
            question_text="How many revision rounds, device/browser checks, and acceptance criteria mark launch completion?",
        )

    # 8. Target Audience, User Roles & Usage Scale (do not count deferred conditional "later" languages as settled)
    non_cond_text = re.sub(
        r"[^.\n]*(?:if\s+(?:the\s+)?budget\s+allows?|maybe\s+later|phase\s*2)[^.\n]*",
        " ",
        lower,
        flags=re.I,
    )
    has_audience = bool(
        re.search(
            r"\b(?:target\s+audience|audience|end[- ]?users?|customers?|clients?|patients?|doctors?|dealers?|"
            r"distributors?|students?|teachers?|employees?|staff|buyers?|sellers?|merchants?|b2b|b2c|"
            r"\d+\s+(?:users?|customers?|dealers?|patients?|beds?|flats?|outlets?|branches?|stores?|employees?)|"
            r"english|hindi|marathi|languages?|multilingual|traffic|concurrent)\b",
            non_cond_text,
        )
        or any(i.get("dimension") == "Target Audience & Scale" for i in existing_items)
    )
    if not has_audience:
        maybe_add(
            tag="audience",
            dimension="Target Audience & Scale",
            missing_check_re=r"\b(?:target\s+audience|audience|user\s+roles?|end[- ]?users?|scale|traffic)\b",
            statement="Target audience, user roles, languages, and expected traffic/scale are not stated",
            unsettled="Target audience, roles & usage scale",
            dev_note="User volume, roles, and language requirements drive UX, permissions, and infrastructure capacity.",
            srs_section="Overall Description",
            priority="P2",
            question_text="Who are the target users/roles, what languages are needed, and what user volume or traffic do you expect?",
        )

    # 9. Core Features fallback when Core Features & Functionality has zero items and no explicit workflows/payments stated
    has_core_feature = bool(
        has_payment
        or re.search(
            r"\b(?:login|otp|sign[- ]?in|sign[- ]?up|auth|role|admin\s+panel|dashboard|cart|checkout|booking|"
            r"appointment|order(?:ing)?|catalogue|catalog|search|filter|report|upload|download|chat|notification|"
            r"sms|whatsapp|email\s+alert|integration|webhook|api|crm|erp|pos|inventory|analytics)\b",
            lower,
        )
    )
    core_covered = (
        has_core_feature
        or any(i.get("dimension") == "Core Features & Functionality" for i in existing_items)
        or any(g.get("dimension") == "Core Features & Functionality" for g in gaps)
    )
    if not core_covered:
        maybe_add(
            tag="features",
            dimension="Core Features & Functionality",
            missing_check_re=r"\b(?:workflows?|features?|functional|login|authentication|admin\s+panel)\b",
            statement="Core user workflows, login/access roles, and key interactive features are not stated",
            unsettled="Core workflows, login roles & functional scope",
            dev_note="Without explicit feature flows, login roles, and integrations, functional effort cannot be estimated accurately.",
            srs_section="Functional",
            priority="P1",
            question_text="What core user workflows, login/admin roles, forms, or third-party integrations must be included?",
        )

    return gaps


def detect_extended_scope_gaps(
    text: str,
    existing_items: list[dict[str, Any]],
    dims: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Deep SRS/freelance scoping audit (stack/gateway, design kit, commercial milestones, store rules, revisions)."""
    enabled_dims = {d["name"] for d in dims if d.get("enabled", True)}
    lower = text.lower()
    missing_blob = " ".join(
        f"{i.get('statement') or ''} {i.get('unsettled_decision') or ''}"
        for i in existing_items
        if i.get("status") == "MISSING"
    ).lower()

    gaps: list[dict[str, Any]] = []
    next_idx = len(existing_items) + 1

    def maybe_add(
        tag: str,
        dimension: str,
        dup_re: str,
        statement: str,
        unsettled: str,
        dev_note: str,
        srs_section: str,
        priority: str,
        question_text: str,
    ) -> None:
        nonlocal next_idx
        if dimension not in enabled_dims:
            return
        if re.search(dup_re, missing_blob, re.I):
            return
        gaps.append(
            _make_missing_item(
                item_id=f"ext_{tag}_{next_idx}",
                dimension=dimension,
                statement=statement,
                unsettled=unsettled,
                dev_note=dev_note,
                srs_section=srs_section,
                priority=priority,
                question_text=question_text,
            )
        )
        next_idx += 1

    # 1. Platform / Tech stack & UPI/gateway integration partner
    has_stack = bool(
        re.search(
            r"\b(?:wordpress|shopify|wix|squarespace|webflow|react|next\.?js|vue|angular|django|flask|laravel|php|custom\s+build)\b",
            lower,
        )
    )
    mentions_upi_or_card = bool(re.search(r"\b(?:upi|credit\s+card|debit\s+card|online\s+pay)\b", lower))
    has_gateway = bool(re.search(r"\b(?:razorpay|stripe|paypal|cashfree|payu|phonepe\s+pg|bharatpe|instamojo)\b", lower))
    if not has_stack or (mentions_upi_or_card and not has_gateway):
        maybe_add(
            tag="platform_gateway",
            dimension="Technical Constraints & Hosting",
            dup_re=r"\b(?:platform|framework|cms|payment\s+gateway|razorpay|stack)\b",
            statement="Preferred platform/stack and payment gateway provider are not chosen",
            unsettled="Platform / stack & payment gateway provider",
            dev_note="Choosing WordPress/Shopify vs custom stack and which UPI gateway (Razorpay, Cashfree, PhonePe) affects integration & fees.",
            srs_section="External Interfaces",
            priority="P1" if mentions_upi_or_card and not has_gateway else "P2",
            question_text="Do you prefer a platform like Shopify/WordPress or a custom build, and which UPI payment gateway (e.g., Razorpay, Cashfree, PhonePe) do you have/prefer?",
        )

    # 2. Design direction, brand kit & visual references (even if banners mentioned!)
    is_design_project = bool(
        re.search(r"\b(?:website|web|site|store|shop|portal|app|banners?|ui|design|redesign|landing)\b", lower)
    )
    has_design_refs = bool(
        re.search(
            r"\b(?:figma|mock-?ups?|wireframes?|brand\s+(?:kit|colours?|colors?|guidelines?)|style\s+guide|colour\s+palette|color\s+palette|fonts?|reference\s+(?:sites?|links?|urls?)|https?://)\b",
            lower,
        )
    )
    if is_design_project and not has_design_refs:
        maybe_add(
            tag="design_direction",
            dimension="Deliverables & Pages",
            dup_re=r"\b(?:design\s+direction|brand\s+kit|colours|colors|style\s+guide|visual\s+reference)\b",
            statement="Design direction, brand colours/logo assets, and reference websites are not provided",
            unsettled="Design direction & brand guidelines",
            dev_note="No colours, typography, existing logo files, or example websites are provided for the UI and banners.",
            srs_section="External Interfaces",
            priority="P2",
            question_text="Do you already have a logo, brand colour palette/fonts, or 2-3 reference websites whose look you want us to follow?",
        )

    # 3. E-commerce / Bakery ordering rules (catalog size, delivery charges/slots, custom order lead time & refunds)
    is_store_project = bool(
        re.search(
            r"\b(?:ordering\s+website|online\s+store|e-?commerce|bakery|checkout|cart|daily\s+stock|custom\s+orders?|delivery\s+within)\b",
            lower,
        )
    )
    if is_store_project:
        has_catalog_count = bool(re.search(r"\b\d+\s+(?:products?|items?|cakes?|skus?|categories)\b", lower))
        has_delivery_terms = bool(
            re.search(r"\b(?:delivery\s+(?:fee|charge|charges|slots?|timing|window)|minimum\s+order|refund|cancellation)\b", lower)
        )
        if not has_catalog_count or not has_delivery_terms:
            maybe_add(
                tag="store_ops",
                dimension="Core Features & Functionality",
                dup_re=r"\b(?:catalog|sku|delivery\s+fee|refund|cancellation|custom\s+order)\b",
                statement="Store catalog size, delivery fees/time slots, custom-order pricing/lead time & cancellation rules omitted",
                unsettled="Catalog size, delivery charges & refund policy",
                dev_note="Online ordering requires menu/SKU count, delivery fee/slot windows, custom cake quote workflow, and cancellation/refund terms.",
                srs_section="Functional",
                priority="P1",
                question_text="How many initial products/cakes are in the catalog, what are your delivery fees/time slots within 10 km, how are custom uploaded cake prices quoted, and what is your cancellation/refund rule?",
            )

    # 4. Commercial builder payment terms & final sign-off approver
    has_commercial_terms = bool(
        re.search(r"\b(?:milestone|advance|upfront|deposit|50%|payment\s+schedule|gst|invoicing|final\s+approver|who\s+approves)\b", lower)
    )
    if not has_commercial_terms:
        maybe_add(
            tag="commercial_terms",
            dimension="Budget & Timeline",
            dup_re=r"\b(?:milestone|advance|deposit|payment\s+terms|approver|sign[- ]off\s+owner)\b",
            statement="Agency payment schedule (advance/milestones) and final sign-off approver are not stated",
            unsettled="Commercial payment milestones & stage approver",
            dev_note="Project advance/milestone schedule, GST billing expectations, and who approves designs/deliverables should be agreed before starting.",
            srs_section="Other",
            priority="P2",
            question_text="How should project milestone payments be structured (e.g., advance, beta, launch), does the budget include GST, and who will give final approval at each stage?",
        )

    # 5. Revision rounds (if existing DoD gap didn't call out revisions explicitly or revisions aren't mentioned)
    if not re.search(r"\b(?:revisions?|rounds?\s+of)\b", lower) and not re.search(r"\brevision", missing_blob):
        maybe_add(
            tag="revisions",
            dimension="Definition of Done",
            dup_re=r"\brevision",
            statement="Included design & feature revision rounds are not specified",
            unsettled="Revision rounds limit",
            dev_note="Unspecified revision rounds often cause unbounded banner and UI rework after initial delivery.",
            srs_section="Other",
            priority="P2",
            question_text="How many rounds of design and banner revisions should be included before launch?",
        )

    # 6. Redesign request missing link to current product
    if re.search(r"\b(?:redesign|revamp|rework|upgrade|moderni[sz]e)\b", lower) and not re.search(
        r"https?://|\bwww\.|\bcurrent\s+(?:site|website|app)\b",
        lower,
    ):
        maybe_add(
            tag="redesign_link",
            dimension="Technical Constraints & Hosting",
            dup_re=r"\b(?:current\s+site|existing\s+site|redesign\s+link)\b",
            statement="Existing website/app link for redesign is not shared",
            unsettled="Current version link & pain points",
            dev_note="Upgrading an existing property requires inspecting the current URL, content structure, and traffic baseline.",
            srs_section="Overall Description",
            priority="P1",
            question_text="Can you share the link to your current website/app and note what needs to improve?",
        )

    # 7. Scale, daily orders & multi-language Phase-1 clarity (when client asks conditional Hindi or operational admin flow without scale)
    has_scale_numbers = bool(re.search(r"\b\d+\s*(?:orders?/day|daily\s+orders?|concurrent|visitors?|users?/month|req/s)\b", lower))
    if not has_scale_numbers and not re.search(r"\b(?:traffic|volume|scale|daily\s+orders?)\b", missing_blob):
        maybe_add(
            tag="scale_volume",
            dimension="Target Audience & Scale",
            dup_re=r"\b(?:scale|traffic|volume|daily\s+orders?)\b",
            statement="Expected daily order volume, concurrent traffic, and Phase 1 vs Hindi language rollout scope are unsettled",
            unsettled="Order volume, concurrent traffic & language roadmap",
            dev_note="Estimated daily orders and whether Hindi UI belongs in Phase 1 or Phase 2 determine architecture and budget headroom.",
            srs_section="Non-functional",
            priority="P2",
            question_text="Roughly how many daily orders and concurrent visitors do you expect, and should any secondary language be scoped for Phase 1 or Phase 2?",
        )

    return gaps


