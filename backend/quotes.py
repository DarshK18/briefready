"""Deterministic quote verification, segment highlighting, and readiness math."""

from __future__ import annotations

from typing import Any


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
