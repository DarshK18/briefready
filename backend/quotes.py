"""Deterministic quote verification, segment highlighting, and readiness math."""

from __future__ import annotations

import math
import re
from typing import Any


_NUMBER_UNIT_MULT: dict[str, float] = {
    "k": 1e3,
    "thousand": 1e3,
    "lakh": 1e5,
    "lakhs": 1e5,
    "lac": 1e5,
    "lacs": 1e5,
    "crore": 1e7,
    "crores": 1e7,
    "m": 1e6,
    "million": 1e6,
}
_NUM_TOKEN_RE = re.compile(
    r"(?<![A-Za-z0-9])(\d[\d,]*(?:\.\d+)?)\s?(k|thousand|lakhs?|lacs?|crores?|m|million)?\b",
    re.I,
)


def _extract_number_tokens(text: str) -> set[str]:
    tokens: set[str] = set()
    for match in _NUM_TOKEN_RE.finditer(text or ""):
        raw = match.group(1).replace(",", "")
        tokens.add(raw)
        if "." in raw:
            stripped = raw.rstrip("0").rstrip(".")
            if stripped:
                tokens.add(stripped)
        unit = (match.group(2) or "").lower()
        if unit and unit in _NUMBER_UNIT_MULT:
            try:
                val = float(raw) * _NUMBER_UNIT_MULT[unit]
                if math.isfinite(val):
                    tokens.add(str(int(round(val))))
            except ValueError:
                pass
    return tokens


def numbers_match_quote(statement: str | None, quote: str | None) -> bool:
    """Return True when every numeric quantity in an AI statement appears in its quoted source."""
    if not statement or not quote:
        return True
    stmt_nums = _extract_number_tokens(statement)
    if not stmt_nums:
        return True
    quote_nums = _extract_number_tokens(quote)
    return all(num in quote_nums for num in stmt_nums)


def build_index(text: str) -> tuple[str, list[int]]:
    norm_chars: list[str] = []
    pos_map: list[int] = []
    pending_space = False
    for i, ch in enumerate(text):
        if ch.isspace():
            pending_space = True
            continue
        if pending_space and norm_chars:
            norm_chars.append(" ")
            pos_map.append(i)
        pending_space = False
        norm_chars.append(ch.lower())
        pos_map.append(i)
    return "".join(norm_chars), pos_map


def verify_quote(original: str | None, quote: str | None) -> dict[str, int] | None:
    """Return {start, end} (end exclusive) when quote exists in original, else None."""
    if not isinstance(original, str) or not isinstance(quote, str):
        return None
    needle = " ".join(quote.split()).strip().lower()
    if not needle:
        return None
    norm, pos_map = build_index(original)
    at = norm.find(needle)
    if at < 0:
        return None
    start = pos_map[at]
    end = pos_map[at + len(needle) - 1] + 1
    return {"start": start, "end": end}


def build_segments(original: str, items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    marks: list[dict[str, Any]] = []
    for item in items or []:
        rng = item.get("range")
        if rng and item.get("quote_verified"):
            marks.append(
                {
                    "start": rng["start"],
                    "end": rng["end"],
                    "id": item["id"],
                    "status": item["status"],
                    "source": item.get("source"),
                }
            )
    marks.sort(key=lambda m: (m["start"], -m["end"]))

    segments: list[dict[str, Any]] = []
    pos = 0
    for mark in marks:
        if mark["start"] < pos:
            continue
        if mark["start"] > pos:
            segments.append({"text": original[pos : mark["start"]]})
        segments.append(
            {
                "text": original[mark["start"] : mark["end"]],
                "item": {
                    "id": mark["id"],
                    "status": mark["status"],
                    "source": mark["source"],
                },
            }
        )
        pos = mark["end"]
    if pos < len(original):
        segments.append({"text": original[pos:]})
    return segments


def compute_readiness(items: list[dict[str, Any]], weights: dict[str, float] | None) -> int | str:
    if not items:
        return "-"
    w = weights or {}
    table = {
        "CONFIRMED": float(w.get("confirmed", 1.0)),
        "UNCLEAR": float(w.get("unclear", 0.25)),
        "MISSING": float(w.get("missing", 0.0)),
        "MANUAL_CHECK": float(w.get("unclear", 0.25)) * 0.5,
    }
    score = sum(table.get(item.get("status", ""), 0.0) for item in items)
    pct = round((100.0 * score) / len(items))
    return max(0, min(100, pct))
