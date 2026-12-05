"""Deterministic WhatsApp export & Slack thread parsing + conflict detection (I1)."""

from __future__ import annotations

import re
from typing import Any

from .rules import BUDGET_RE, DATE_RE

WA_IOS_RE = re.compile(
    r"^\[(\d{1,2}/\d{1,2}/\d{2,4}),\s*(\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?)\]\s*([^:]{1,80}):\s?(.*)$",
    re.I,
)
WA_ANDROID_RE = re.compile(
    r"^(\d{1,2}/\d{1,2}/\d{2,4}),\s*(\d{1,2}:\d{2}(?::\d{2})?\s*(?:am|pm)?)\s*-\s*([^:]{1,80}):\s?(.*)$",
    re.I,
)
SLACK_HEADER_RE = re.compile(
    r"^([A-Za-z][A-Za-z0-9 ._@\-]{0,50}?)\s+(?:\[(\d{1,2}:\d{2}(?:\s*(?:AM|PM))?)\]|(\d{1,2}:\d{2}\s*(?:AM|PM)))\s*$",
    re.I,
)
SLACK_INLINE_RE = re.compile(
    r"^\[(\d{1,2}:\d{2}(?:\s*(?:AM|PM))?)\]\s*([^:]{1,60}):\s+(.+)$",
    re.I,
)


def parse_chat_export(raw: str) -> dict[str, Any]:
    """Parse WhatsApp iOS/Android exports or Slack thread exports."""
    lines = str(raw or "").splitlines()
    messages: list[dict[str, str]] = []
    detected_format = "plain"

    for line in lines:
        if not line.strip():
            continue

        m_wa = WA_IOS_RE.match(line) or WA_ANDROID_RE.match(line)
        if m_wa:
            detected_format = "whatsapp"
            messages.append(
                {
                    "date": m_wa.group(1).strip(),
                    "time": m_wa.group(2).strip(),
                    "sender": m_wa.group(3).strip(),
                    "text": m_wa.group(4),
                }
            )
            continue

        m_slack_inline = SLACK_INLINE_RE.match(line)
        if m_slack_inline:
            detected_format = "slack"
            messages.append(
                {
                    "date": "",
                    "time": m_slack_inline.group(1).strip(),
                    "sender": m_slack_inline.group(2).strip(),
                    "text": m_slack_inline.group(3),
                }
            )
            continue

        m_slack_head = SLACK_HEADER_RE.match(line)
        if m_slack_head:
            detected_format = "slack"
            time_val = (m_slack_head.group(2) or m_slack_head.group(3) or "").strip()
            messages.append(
                {
                    "date": "",
                    "time": time_val,
                    "sender": m_slack_head.group(1).strip(),
                    "text": "",
                }
            )
            continue

        if messages:
            if messages[-1]["text"]:
                messages[-1]["text"] += f"\n{line}"
            else:
                messages[-1]["text"] = line

    cleaned = [m for m in messages if m["text"].strip()]
    return {"ok": len(cleaned) > 0, "format": detected_format if cleaned else "plain", "messages": cleaned}


def combine_messages(messages: list[dict[str, Any]]) -> tuple[str, list[dict[str, Any]]]:
    """Combine selected chat messages and build offset index for quote-to-sender attribution."""
    parts: list[str] = []
    index: list[dict[str, Any]] = []
    offset = 0
    for msg in messages or []:
        txt = str(msg.get("text") or "")
        if not txt.strip():
            continue
        if parts:
            parts.append("\n")
            offset += 1
        start = offset
        parts.append(txt)
        offset += len(txt)
        index.append(
            {
                "start": start,
                "end": offset,
                "sender": str(msg.get("sender") or "")[:80],
                "time": str(msg.get("time") or "")[:40],
            }
        )
    return "".join(parts), index


def source_for_range(index: list[dict[str, Any]], rng: dict[str, int] | None) -> dict[str, str] | None:
    if not index or not rng:
        return None
    best = None
    best_overlap = 0
    for msg in index:
        overlap = min(rng["end"], msg["end"]) - max(rng["start"], msg["start"])
        if overlap > best_overlap:
            best_overlap = overlap
            best = msg
    if not best:
        return None
    return {"sender": best["sender"], "time": best["time"]}


def _date_conflict_role(quote: str) -> str | None:
    """Distinguish message headers, asset handovers, and support terms from launch deadlines."""
    stripped = quote.strip()
    if re.match(r"^(?:date|sent|dated|from|time|timestamp)\s*:", stripped, re.I):
        return None
    if re.search(r"\b(?:post[- ]launch|support|warranty|maintenance|credit|trial)\b", stripped, re.I) and not re.search(
        r"\b(?:go[- ]live|launch\s+date|deadline)\b", stripped, re.I
    ):
        return None
    if re.search(
        r"\b(?:catalog(?:ue)?|sheet|content|images?|photos?|pictures?|copy|shared?\s+by|provide|handover|sample|draft|prototype)\b",
        stripped,
        re.I,
    ) and not re.search(r"\b(?:go[- ]live|launch\s+(?:date|on|by)|deadline)\b", stripped, re.I):
        return "handover"
    return "deadline"


def detect_conflicts(
    messages: list[dict[str, Any]] | None,
    items: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Flag conflicting figures/dates or contradictory requirements across messages or senders."""
    conflicts: list[dict[str, Any]] = []

    # 1. Cross-sender / cross-item budget & deadline conflicts (ignoring distinct milestone roles)
    budget_mentions: list[dict[str, Any]] = []
    date_mentions: list[dict[str, Any]] = []

    for item in items:
        quote = str(item.get("quote") or "")
        if not quote:
            continue
        sender = (item.get("source") or {}).get("sender") or "Message"
        is_fee_item = bool(
            re.search(r"\b(?:fee|fees|application\s+fee|charge|charges|credit\s+limit|discount)\b", quote, re.I)
            and not re.search(r"\b(?:budget|fixed\s+price|project\s+cost)\b", quote, re.I)
        )
        if not is_fee_item:
            for b in BUDGET_RE.findall(quote):
                norm_b = re.sub(r"\s+", " ", b.strip().lower())
                budget_mentions.append({"value": b.strip(), "norm": norm_b, "item_id": item["id"], "quote": quote, "sender": sender})

        role = _date_conflict_role(quote)
        if role == "deadline":
            for d in DATE_RE.findall(quote):
                norm_d = re.sub(r"\s+", " ", d.strip().lower())
                date_mentions.append({"value": d.strip(), "norm": norm_d, "item_id": item["id"], "quote": quote, "sender": sender})

    unique_budgets = {b["norm"] for b in budget_mentions}
    budget_item_ids = {b["item_id"] for b in budget_mentions}
    budget_senders = {b["sender"] for b in budget_mentions}
    if len(unique_budgets) > 1 and (len(budget_item_ids) > 1 or len(budget_senders) > 1):
        conflicts.append(
            {
                "id": f"conflict_{len(conflicts) + 1}",
                "topic": "Conflicting budget figures",
                "values": sorted({b["value"] for b in budget_mentions}),
                "senders": sorted({b["sender"] for b in budget_mentions}),
                "item_ids": [b["item_id"] for b in budget_mentions],
                "quotes": [b["quote"] for b in budget_mentions],
                "reason": "Different budget figures appear in the conversation; confirm the approved budget.",
            }
        )

    unique_dates = {d["norm"] for d in date_mentions}
    if len(unique_dates) > 1:
        conflicts.append(
            {
                "id": f"conflict_{len(conflicts) + 1}",
                "topic": "Conflicting dates or timelines",
                "values": sorted({d["value"] for d in date_mentions}),
                "senders": sorted({d["sender"] for d in date_mentions}),
                "item_ids": [d["item_id"] for d in date_mentions],
                "quotes": [d["quote"] for d in date_mentions],
                "reason": "Multiple competing go-live deadlines are stated; confirm which deadline applies.",
            }
        )

    # 2. Negation/scope conflict across senders (e.g. "no mobile app" vs "need mobile app")
    if messages and len(messages) > 1:
        topic_keywords = ["mobile app", "admin", "payment", "payments", "login", "e-commerce", "ecommerce"]
        for kw in topic_keywords:
            pos_msgs = []
            neg_msgs = []
            for m in messages:
                txt = str(m.get("text") or "").lower()
                if kw not in txt:
                    continue
                if re.search(rf"\b(?:no|don't|dont|not|without|skip)\b[^.\n]*\b{re.escape(kw)}\b", txt):
                    neg_msgs.append(m)
                else:
                    pos_msgs.append(m)
            if pos_msgs and neg_msgs:
                conflicts.append(
                    {
                        "id": f"conflict_{len(conflicts) + 1}",
                        "topic": f"Conflicting scope on '{kw}'",
                        "values": ["included", "excluded"],
                        "senders": sorted({str(m.get("sender") or "") for m in (pos_msgs + neg_msgs) if m.get("sender")}),
                        "item_ids": [],
                        "quotes": [pos_msgs[0].get("text", ""), neg_msgs[0].get("text", "")],
                        "reason": f"One message requests '{kw}' while another excludes or defers it.",
                    }
                )

    return conflicts
