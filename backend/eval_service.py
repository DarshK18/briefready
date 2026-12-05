"""Evaluation scoring helpers (mirrors server/lib/eval.js for T2 and T3)."""

from __future__ import annotations

import re
from typing import Any

STOPWORDS = {"and", "or", "of", "the", "a", "an", "to", "for", "in", "on", "with", "not", "is", "are", "be"}


def norm_quote(value: str | None) -> str:
    return " ".join(str(value or "").split()).strip().lower()


def quote_matches(returned: str | None, expected_entry: str | None) -> bool:
    a = norm_quote(returned)
    b = norm_quote(expected_entry)
    if not a or not b:
        return False
    return a == b or (b in a) or (a in b)


def topic_words(topic: str) -> list[str]:
    return [w for w in re.split(r"[^a-z0-9]+", norm_quote(topic)) if len(w) > 2 and w not in STOPWORDS]


def topic_found(topic: str, missing_items: list[dict[str, Any]]) -> bool:
    words = topic_words(topic)
    if not words:
        return False
    for item in missing_items or []:
        text = f"{item.get('unsettled_decision') or ''} {item.get('statement') or ''}"
        bag = {w for w in re.split(r"[^a-z0-9]+", norm_quote(text)) if w}
        if all(w in bag for w in words):
            return True
    return False


def _ratio(matched: int, total: int, returned_count: int) -> float:
    if total == 0:
        return 1.0 if returned_count == 0 else 0.0
    return matched / total


def score_request(analysis: dict[str, Any], expected: dict[str, Any]) -> dict[str, Any]:
    items = (analysis or {}).get("items") or []
    confirmed = [i for i in items if i.get("status") == "CONFIRMED"]
    unclear = [i for i in items if i.get("status") == "UNCLEAR"]
    missing = [i for i in items if i.get("status") == "MISSING"]

    exp_confirmed = (expected or {}).get("confirmed_quotes") or []
    exp_unclear = (expected or {}).get("unclear_quotes") or []
    exp_missing = (expected or {}).get("missing_topics") or []

    confirmed_matched = [i for i in confirmed if any(quote_matches(i.get("quote"), e) for e in exp_confirmed)]
    expected_matched = [e for e in exp_confirmed if any(quote_matches(i.get("quote"), e) for i in confirmed)]
    precision = (1.0 if not exp_confirmed else 0.0) if not confirmed else len(confirmed_matched) / len(confirmed)
    recall = _ratio(len(expected_matched), len(exp_confirmed), len(confirmed))
    f1 = 0.0 if (precision + recall) == 0 else (2 * precision * recall) / (precision + recall)

    unclear_matched = [
        e
        for e in exp_unclear
        if any(quote_matches(i.get("quote"), e) or quote_matches(i.get("vague_term"), e) for i in unclear)
    ]
    unclear_recall = _ratio(len(unclear_matched), len(exp_unclear), len(unclear))

    missing_matched = [t for t in exp_missing if topic_found(t, missing)]
    missing_recall = _ratio(len(missing_matched), len(exp_missing), len(missing))

    return {
        "precision": precision,
        "recall": recall,
        "f1": f1,
        "unclearRecall": unclear_recall,
        "missingRecall": missing_recall,
        "unverified": sum(1 for i in confirmed if not i.get("quote_verified")),
        "counts": {"confirmed": len(confirmed), "unclear": len(unclear), "missing": len(missing)},
        "agreement": (f1 + unclear_recall) / 2.0,
    }


def median(values: list[float]) -> float | None:
    clean = sorted(v for v in values if isinstance(v, (int, float)))
    if not clean:
        return None
    mid = len(clean) // 2
    if len(clean) % 2:
        return float(clean[mid])
    return round(((clean[mid - 1] + clean[mid]) / 2.0) * 10) / 10
