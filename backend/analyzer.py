"""Hybrid analysis engine: Guardrails -> Rules -> MiniLM/Qdrant -> 2-Call Gemini -> Quote Verification."""

from __future__ import annotations

import asyncio
import hashlib
import json
import re
from difflib import SequenceMatcher
from typing import Any

from fastapi import HTTPException

from .chat_import import combine_messages, detect_conflicts, source_for_range
from .config import CHANNELS, ITEM_KINDS, SRS_SECTIONS, STATUSES, effective_api_key, resolve_ai_target
from .db import db_tx, get_config, new_id, utc_midnight_iso, utc_now_iso, write_audit
from .embeddings import (
    index_snapshot_vectors,
    match_terms_with_minilm,
    search_project_history_vectors,
)
from .gemini_client import (
    GeminiError,
    build_call_one_schema,
    build_call_two_schema,
    generate_json_with_retry,
)
from .guardrails import (
    GuardrailError,
    enforce_no_injection,
    redact_pii,
    restore_redactions,
    scan_items_for_secrets,
    validate_input_text,
)
from .quotes import build_segments, compute_readiness, numbers_match_quote, verify_quote
from .rules import detect_extended_scope_gaps, detect_missing_baseline_gaps, extract_rule_findings


_TITLE_STOPWORDS = {
    "hi", "hello", "hey", "namaste", "team", "we", "need", "want", "looking", "for", "make", "build",
    "create", "a", "an", "the", "our", "of", "and", "to", "in", "on", "with", "that", "this", "is",
    "are", "please", "pls", "kindly", "requirement", "note", "from", "date", "sales", "operations",
}


def _meaningful_tokens(text: str) -> set[str]:
    return {
        w
        for w in re.findall(r"[a-z0-9]{3,}", text.lower())
        if w not in _TITLE_STOPWORDS
    }


def _derive_fallback_title(text: str) -> str:
    for line in str(text or "").splitlines():
        clean = line.strip()
        if not clean:
            continue
        if re.match(r"^(?:from|date|to|subject|sent)\s*:", clean, re.I):
            continue
        clean = re.sub(r"^(?:requirement\s+note\s*[-:]\s*)", "", clean, flags=re.I)
        words = [
            re.sub(r"^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$", "", w)
            for w in clean.split()
        ]
        filtered = [w for w in words if w and w.lower() not in {"hi", "hello", "hey", "namaste", "we", "need", "want", "a", "an", "the", "please"}]
        if filtered:
            return normalize_title(" ".join(filtered[:6]))
    return "Client request"


def _find_matching_project_for_modification(
    conn: Any,
    user_id: str,
    analyzed_text: str,
) -> dict[str, Any] | None:
    """Attach modified edits of a recent prompt cleanly to its existing project as a new version."""
    rows = conn.execute(
        """
        SELECT p.*, s.original_text AS latest_text
        FROM projects p
        JOIN snapshots s ON s.id = (
            SELECT id FROM snapshots s2
            WHERE s2.project_id = p.id
            ORDER BY s2.version DESC
            LIMIT 1
        )
        WHERE p.user_id = ?
        ORDER BY p.updated_at DESC
        LIMIT 25
        """,
        (user_id,),
    ).fetchall()
    if not rows:
        return None

    target_norm = " ".join(analyzed_text.lower().split())
    target_tokens = _meaningful_tokens(analyzed_text)
    best_row: dict[str, Any] | None = None
    best_score = 0.0

    for row in rows:
        prev_text = str(row["latest_text"] or "")
        prev_norm = " ".join(prev_text.lower().split())
        if not prev_norm:
            continue
        if prev_norm == target_norm:
            return {k: row[k] for k in row.keys() if k != "latest_text"}

        prev_tokens = _meaningful_tokens(prev_text)
        common_tokens = target_tokens & prev_tokens
        jaccard = (
            len(common_tokens) / max(len(target_tokens | prev_tokens), 1)
            if (target_tokens or prev_tokens)
            else 0.0
        )
        overlap_min = (
            len(common_tokens) / max(min(len(target_tokens), len(prev_tokens)), 1)
            if (target_tokens and prev_tokens)
            else 0.0
        )
        seq_ratio = SequenceMatcher(None, target_norm[:4000], prev_norm[:4000]).ratio()
        score = max(seq_ratio, jaccard)
        is_modification = (
            seq_ratio >= 0.58
            or jaccard >= 0.52
            or (len(common_tokens) >= 5 and overlap_min >= 0.72 and seq_ratio >= 0.40)
        )
        if is_modification and score > best_score:
            best_score = score
            best_row = {k: row[k] for k in row.keys() if k != "latest_text"}

    return best_row


def sha256_hex(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def count_usage(user_id: str, kind: str) -> int:
    midnight = utc_midnight_iso()
    with db_tx() as conn:
        row = conn.execute(
            "SELECT COUNT(*) AS cnt FROM usage_events WHERE user_id = ? AND kind = ? AND created_at >= ?",
            (user_id, kind, midnight),
        ).fetchone()
    return int(row["cnt"]) if row else 0


def record_usage(user_id: str, kind: str) -> None:
    with db_tx() as conn:
        conn.execute(
            "INSERT INTO usage_events (user_id, kind, created_at) VALUES (?, ?, ?)",
            (user_id, kind, utc_now_iso()),
        )


def normalize_title(raw: str | None) -> str:
    t = " ".join((raw or "").split()).strip() if isinstance(raw, str) else ""
    if not t:
        return "Client request"
    return " ".join(t.split(" ")[:6])


def normalize_profile(raw: Any) -> dict[str, str] | None:
    if not isinstance(raw, dict):
        return None
    clean = lambda val, mx: val.strip()[:mx] if isinstance(val, str) else ""
    size = raw.get("size") if raw.get("size") in ("small", "medium", "large") else ""
    prof = {
        "project_type": clean(raw.get("project_type"), 120),
        "domain": clean(raw.get("domain"), 120),
        "size": size,
        "reasoning": clean(raw.get("reasoning"), 300),
    }
    if not any(prof.values()):
        return None
    return prof


def _ensure_one_line_reason(
    status: str,
    statement: str,
    dev_note: str | None,
    unsettled: str | None = None,
    vague_term: str | None = None,
) -> str:
    """Guarantee every CONFIRMED, UNCLEAR, and MISSING item carries a nonempty one-line reason."""
    cleaned = " ".join(str(dev_note or "").split()).strip()[:240]
    if cleaned:
        return cleaned
    if status == "CONFIRMED":
        return "Concrete requirement verified verbatim in the client request."
    if status == "UNCLEAR":
        if vague_term:
            return f"Subjective or ambiguous wording ('{vague_term}') needs clarification before quoting."
        return "Stated wording lacks concrete, measurable criteria; confirm with client."
    target = " ".join(str(unsettled or statement).split()).strip()[:120]
    return f"Decision omitted from request ({target}); confirm before finalizing scope."


def normalize_items(
    raw: Any,
    dimensions: list[dict[str, Any]],
    original_text: str,
    redaction_map: dict[str, str] | None = None,
) -> list[dict[str, Any]]:
    dim_names = {d["name"] for d in dimensions}
    items: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    entries = raw if isinstance(raw, list) else []

    for entry in entries:
        if not isinstance(entry, dict):
            continue
        status = entry.get("status")
        if status not in STATUSES:
            continue
        dim = entry.get("dimension")
        if not isinstance(dim, str) or dim not in dim_names:
            continue
        statement = entry.get("statement").strip() if isinstance(entry.get("statement"), str) else ""
        if not statement:
            continue

        item_id = entry.get("id").strip() if isinstance(entry.get("id"), str) else ""
        if not item_id:
            item_id = f"item_{len(items) + 1}"
        while item_id in seen_ids:
            item_id = f"{item_id}_{len(items) + 1}"
        seen_ids.add(item_id)

        quote: str | None = None
        rng: dict[str, int] | None = None
        quote_verified = False
        vague_term: str | None = None
        dev_note: str | None = entry.get("dev_note").strip() if isinstance(entry.get("dev_note"), str) else ""
        unsettled: str | None = None

        if status == "MISSING":
            unsettled = (
                entry.get("unsettled_decision").strip()
                if isinstance(entry.get("unsettled_decision"), str)
                else ""
            ) or statement
        else:
            raw_quote = entry.get("quote") if isinstance(entry.get("quote"), str) else ""
            candidate_quote = restore_redactions(raw_quote, redaction_map or {})
            found = verify_quote(original_text, candidate_quote)
            if found:
                quote = original_text[found["start"] : found["end"]]
                rng = found
                quote_verified = True
                if status == "CONFIRMED" and not numbers_match_quote(statement, quote):
                    status = "UNCLEAR"
                    dev_note = "Numeric values in statement do not match verbatim quote"
                elif status == "UNCLEAR":
                    vt = entry.get("vague_term").strip() if isinstance(entry.get("vague_term"), str) else ""
                    if vt and vt.lower() in quote.lower():
                        vague_term = vt
                    else:
                        vague_term = ""
            elif status == "CONFIRMED":
                status = "UNCLEAR"
                dev_note = "Quote could not be verified"
            # For UNCLEAR without a verified quote, keep quote=None and enforce reason below

        dev_note = _ensure_one_line_reason(status, statement, dev_note, unsettled, vague_term)

        srs = entry.get("srs_section") if entry.get("srs_section") in SRS_SECTIONS else ""
        kind = entry.get("kind") if entry.get("kind") in ITEM_KINDS else ""
        actor = entry.get("actor").strip()[:80] if isinstance(entry.get("actor"), str) else ""
        reading = entry.get("reading").strip()[:200] if isinstance(entry.get("reading"), str) else ""
        resolves = entry.get("resolves").strip() if isinstance(entry.get("resolves"), str) else None
        q = entry.get("question") if isinstance(entry.get("question"), dict) else None

        items.append(
            {
                "id": item_id,
                "dimension": dim,
                "status": status,
                "statement": statement,
                "quote": quote,
                "quote_verified": quote_verified,
                "range": rng,
                "vague_term": vague_term,
                "dev_note": dev_note,
                "unsettled_decision": unsettled,
                "srs_section": srs,
                "kind": kind,
                "actor": actor,
                "reading": reading,
                "resolves": resolves,
                "question": q,
            }
        )
    return items


def apply_resolutions(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    by_id = {i["id"]: i for i in items}
    resolved: set[str] = set()
    for item in items:
        target = by_id.get(item["resolves"]) if item.get("resolves") else None
        if target and target.get("status") == "MISSING":
            resolved.add(target["id"])
        item["resolves"] = None
    if not resolved:
        return items
    return [i for i in items if i["id"] not in resolved]


def normalize_item_questions(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    questions: list[dict[str, Any]] = []
    for item in items:
        q = item.get("question")
        if not isinstance(q, dict):
            continue
        prio = q.get("priority")
        if prio not in ("P1", "P2", "P3"):
            continue
        text = q.get("text").strip() if isinstance(q.get("text"), str) else ""
        if not text:
            continue
        questions.append(
            {"id": f"q{len(questions) + 1}", "item_id": item["id"], "priority": prio, "text": text}
        )
    return questions


def _glossary_block(glossary: list[dict[str, str]]) -> str | None:
    if not glossary:
        return None
    lines = ["<glossary>", "The user uses these terms like this (context only, never a status):"]
    for g in glossary:
        note = "the user treats this term as clear" if g.get("status") == "clear" else "the user treats this term as vague"
        meaning = f" — {g['meaning']}" if g.get("meaning") else ""
        lines.append(f"- {g['term']}{meaning} ({note})")
    lines.append("</glossary>")
    return "\n".join(lines)


def _rules_block(rules_data: dict[str, Any], minilm_data: dict[str, Any], history_hits: list[dict[str, Any]]) -> str | None:
    parts: list[str] = []
    vague = rules_data.get("vague_terms") or []
    matches = minilm_data.get("matches") or []
    if vague or matches:
        parts.append("<detected_signals>")
        for v in vague[:12]:
            parts.append(f"- Rule vague term: \"{v['term']}\" ({v['reason']})")
        for m in matches[:12]:
            parts.append(f"- MiniLM lexicon match: \"{m['phrase']}\" ~ \"{m['matched_term']}\" ({m['status']}, score {m['score']})")
        parts.append("</detected_signals>")
    if history_hits:
        parts.append("<earlier_project_snapshots>")
        for h in history_hits[:5]:
            parts.append(f"- {h['text']}")
        parts.append("</earlier_project_snapshots>")
    return "\n".join(parts) if parts else None


def call_one_content(
    text: str,
    glossary: list[dict[str, str]],
    rules_block: str | None = None,
) -> str:
    parts = ["Profile the project and list every requirement the client stated."]
    gb = _glossary_block(glossary)
    if gb:
        parts.extend(["", gb])
    if rules_block:
        parts.extend(["", rules_block])
    parts.extend(["", "<client_message>", text, "</client_message>"])
    return "\n".join(parts)


def call_two_content(
    text: str,
    profile: dict[str, str] | None,
    items: list[dict[str, Any]],
    glossary: list[dict[str, str]],
    rules_block: str | None = None,
) -> str:
    parts = ["Return the decisions that are still unsettled, plus any stated requirement the first pass overlooked."]
    gb = _glossary_block(glossary)
    if gb:
        parts.extend(["", gb])
    if rules_block:
        parts.extend(["", rules_block])
    parts.extend(
        [
            "",
            "<client_message>",
            text,
            "</client_message>",
            "",
            "<profile>",
            json.dumps(profile or {}),
            "</profile>",
            "",
            "<call_1_items>",
            json.dumps(items),
            "</call_1_items>",
        ]
    )
    return "\n".join(parts)


def shape_snapshot(row: dict[str, Any], project: dict[str, Any] | None = None) -> dict[str, Any]:
    result = json.loads(row["result_json"]) if isinstance(row["result_json"], str) else (row.get("result_json") or {})
    counts = json.loads(row["counts_json"]) if isinstance(row["counts_json"], str) else (row.get("counts_json") or {"confirmed": 0, "unclear": 0, "missing": 0})
    draft = json.loads(row["draft_json"]) if row.get("draft_json") else None
    questions = json.loads(row["questions_json"]) if row.get("questions_json") else result.get("questions", [])
    ready = row.get("ready")
    return {
        "id": row["id"],
        "project_id": row["project_id"],
        "version": row["version"],
        "title": row["title"],
        "project_name": (project or {}).get("name") or row["title"],
        "client_name": (project or {}).get("client_name") or "",
        "date_received": (project or {}).get("date_received") or row["created_at"][:10],
        "channel": row["channel"],
        "created_at": row["created_at"],
        "sha256_hash": row["sha256_hash"],
        "ai_status": row.get("ai_status") or "analysed",
        "ready": "-" if ready is None else ready,
        "counts": counts,
        "items": result.get("items", []),
        "questions": questions,
        "draft": draft,
        "segments": result.get("segments", []),
        "dimensions": result.get("dimensions", []),
        "original_text": row["original_text"],
        "redacted_preview": row.get("redacted_text") or row["original_text"],
        "pii_counts": result.get("pii_counts"),
        "config_version": row["config_version"],
        "passes": result.get("passes", 1),
        "profile": result.get("profile"),
        "messages": result.get("messages") or [],
        "source_export": result.get("source_export"),
        "completeness_note": result.get("completeness_note", ""),
        "call_counts": result.get("call_counts"),
        "minilm_matches": result.get("minilm_matches", []),
        "unknown_terms": result.get("unknown_terms", []),
        "minilm_mode": result.get("minilm_mode", "fallback"),
        "conflicts": result.get("conflicts", []),
        "ai_error": result.get("ai_error"),
        "ai_provider": result.get("ai_provider"),
        "read_only": False,
    }


def _recompute_counts_and_ready(items: list[dict[str, Any]], weights: dict[str, float]) -> tuple[dict[str, int], int | None]:
    counts = {"confirmed": 0, "unclear": 0, "missing": 0, "manual_check": 0}
    for item in items:
        key = str(item.get("status", "")).lower()
        if key in counts:
            counts[key] += 1
    r = compute_readiness(items, weights)
    return counts, (int(r) if isinstance(r, int) else None)


def _merge_rules_vague_items(
    items: list[dict[str, Any]],
    rules_data: dict[str, Any],
    original_text: str,
) -> list[dict[str, Any]]:
    """Ensure deterministic Hinglish/vague terms (jaldi, kal, etc.) are never silently dropped."""
    existing_ranges = [
        (i["range"]["start"], i["range"]["end"])
        for i in items
        if i.get("range") and i.get("quote_verified")
    ]
    existing_terms = {str(i.get("vague_term") or "").lower() for i in items if i.get("vague_term")}
    merged = list(items)

    for rule_item in rules_data.get("items", []):
        if rule_item["status"] != "UNCLEAR":
            continue
        vt = (rule_item.get("vague_term") or "").lower()
        if vt and vt in existing_terms:
            continue
        rng = rule_item.get("range")
        if rng and any(s <= rng["start"] < e and s < rng["end"] <= e for s, e in existing_ranges):
            # Already covered inside a verified UNCLEAR item? If inside a CONFIRMED item, flag vague term!
            covered_unclear = any(
                i["status"] == "UNCLEAR" and i.get("range") and i["range"]["start"] <= rng["start"] < i["range"]["end"]
                for i in merged
            )
            if covered_unclear:
                continue
        new_id_val = f"rule_u_{len(merged) + 1}"
        entry = {**rule_item, "id": new_id_val}
        entry["question"] = {
            "priority": "P1",
            "text": f"Could you clarify '{rule_item.get('vague_term')}' ({rule_item.get('dev_note')})?",
        }
        merged.append(entry)
    return merged


_DEDUP_PREFIX_RE = re.compile(
    r"^(?:stated\s+budget|explicit\s+(?:scope\s+)?exclusion\s+stated|core\s+interactive\s+feature\s+specified|"
    r"payment\s*/\s*access\s+requirement\s+specified|content,\s*assets,\s*or\s*task\s+ownership\s+stated|"
    r"platform,\s*performance,\s*or\s*operational\s+constraint\s+stated|unclear\s+wording)\s*:\s*",
    re.I,
)


def _missing_topic_bucket(item: dict[str, Any]) -> str | None:
    blob = f"{item.get('statement') or ''} {item.get('unsettled_decision') or ''}".lower()
    if re.search(r"\b(?:deadline|launch\s+date|delivery\s+date|go[- ]live|calendar\s+date)\b", blob):
        return "deadline"
    if re.search(r"\b(?:budget|cost\s+range|price\s+ceiling)\b", blob):
        return "budget"
    if re.search(r"\b(?:milestone|advance|deposit|approver|payment\s+schedule|payment\s+terms)\b", blob):
        return "commercial_milestones"
    if re.search(r"\b(?:pages?|screens?|sitemap|deliverables\s+breakdown)\b", blob):
        return "pages"
    if re.search(r"\b(?:design\s+direction|brand\s+colou?rs|brand\s+guidelines|reference\s+websites)\b", blob):
        return "design_direction"
    if re.search(r"\b(?:platform|stack|cms|payment\s+gateway)\b", blob):
        return "platform_gateway"
    if re.search(r"\b(?:hosting|domain)\b", blob):
        return "hosting"
    if re.search(r"\b(?:written\s+copy|copywriting|product\s+descriptions|page\s+content)\b", blob):
        return "written_copy"
    if re.search(r"\b(?:images?|photography|photos?|visual\s+assets)\b", blob):
        return "images"
    if re.search(r"\b(?:revision)\b", blob):
        return "revisions"
    if re.search(r"\b(?:definition\s+of\s+done|testing\s+criteria|uat|acceptance)\b", blob):
        return "dod"
    if re.search(r"\b(?:catalog|delivery\s+fees|refund|cancellation)\b", blob):
        return "store_ops"
    if re.search(r"\b(?:daily\s+order\s+volume|target\s+audience|traffic|scale)\b", blob):
        return "audience_scale"
    return None


def _deduplicate_items(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Collapse duplicate extracted items/gaps so each fact or missing decision occurs once."""
    out: list[dict[str, Any]] = []
    seen_missing_buckets: set[str] = set()
    seen_sigs: list[tuple[str, str, set[str], str]] = []

    for item in items:
        status = str(item.get("status") or "")
        dim = str(item.get("dimension") or "")
        raw_stmt = _DEDUP_PREFIX_RE.sub("", str(item.get("statement") or "").strip()).lower()
        tokens = _meaningful_tokens(raw_stmt)
        quote_norm = " ".join(str(item.get("quote") or "").split()).strip().lower()

        if status == "MISSING":
            bucket = _missing_topic_bucket(item)
            if bucket:
                if bucket in seen_missing_buckets:
                    continue
                seen_missing_buckets.add(bucket)

        is_dup = False
        for s_status, s_dim, s_tokens, s_quote in seen_sigs:
            if s_status != status:
                continue
            if quote_norm and s_quote and (quote_norm == s_quote or (s_dim == dim and (quote_norm in s_quote or s_quote in quote_norm))):
                is_dup = True
                break
            if tokens and s_tokens and s_dim == dim:
                union = len(tokens | s_tokens)
                inter = len(tokens & s_tokens)
                if union and (inter / union) >= 0.65:
                    is_dup = True
                    break
        if is_dup:
            continue

        out.append(item)
        seen_sigs.append((status, dim, tokens, quote_norm))
    return out


def _merge_rules_confirmed_facts(
    items: list[dict[str, Any]],
    rules_data: dict[str, Any],
) -> list[dict[str, Any]]:
    """Supplement Gemini items with any concrete stated facts missed cleanly by Pass 1."""
    quote_key = lambda q: " ".join(str(q or "").split()).strip().lower()
    seen_quotes = {quote_key(i.get("quote")) for i in items if i.get("quote")}
    merged = list(items)
    for rule_item in rules_data.get("items", []):
        if rule_item.get("status") != "CONFIRMED" or not rule_item.get("quote"):
            continue
        qk = quote_key(rule_item.get("quote"))
        if qk in seen_quotes:
            continue
        # Also skip if an existing confirmed item already covers this exact span & dimension
        rng = rule_item.get("range")
        dim = rule_item.get("dimension")
        if rng and any(
            i.get("status") == "CONFIRMED"
            and i.get("dimension") == dim
            and i.get("range")
            and i["range"]["start"] <= rng["start"] < i["range"]["end"]
            for i in merged
        ):
            continue
        seen_quotes.add(qk)
        clean_entry = {k: v for k, v in rule_item.items() if k != "source_layer"}
        clean_entry["id"] = f"rule_c_{len(merged) + 1}"
        merged.append(clean_entry)
    return merged


_DEDUP_PREFIX_RE = re.compile(
    r"^(?:stated\s+budget|explicit\s+(?:scope\s+)?exclusion\s+stated|core\s+interactive\s+feature\s+specified|"
    r"payment\s*/\s*access\s+requirement\s+specified|content,\s*assets,\s*or\s*task\s+ownership\s+stated|"
    r"platform,\s*performance,\s*or\s*operational\s+constraint\s+stated|unclear\s+wording)\s*:\s*",
    re.I,
)


def _missing_topic_bucket(item: dict[str, Any]) -> str | None:
    blob = f"{item.get('statement') or ''} {item.get('unsettled_decision') or ''}".lower()
    if re.search(r"\b(?:deadline|launch\s+date|delivery\s+date|go[- ]live|calendar\s+date)\b", blob):
        return "deadline"
    if re.search(r"\b(?:budget|cost\s+range|price\s+ceiling)\b", blob):
        return "budget"
    if re.search(r"\b(?:milestone|advance|deposit|approver|payment\s+schedule|payment\s+terms)\b", blob):
        return "commercial_milestones"
    if re.search(r"\b(?:pages?|screens?|sitemap|deliverables\s+breakdown)\b", blob):
        return "pages"
    if re.search(r"\b(?:design\s+direction|brand\s+colou?rs|brand\s+guidelines|reference\s+websites)\b", blob):
        return "design_direction"
    if re.search(r"\b(?:platform|stack|cms|payment\s+gateway)\b", blob):
        return "platform_gateway"
    if re.search(r"\b(?:hosting|domain)\b", blob):
        return "hosting"
    if re.search(r"\b(?:written\s+copy|copywriting|product\s+descriptions|page\s+content)\b", blob):
        return "written_copy"
    if re.search(r"\b(?:images?|photography|photos?|visual\s+assets)\b", blob):
        return "images"
    if re.search(r"\b(?:revision)\b", blob):
        return "revisions"
    if re.search(r"\b(?:definition\s+of\s+done|testing\s+criteria|uat|acceptance)\b", blob):
        return "dod"
    if re.search(r"\b(?:catalog|delivery\s+fees|refund|cancellation)\b", blob):
        return "store_ops"
    if re.search(r"\b(?:daily\s+order\s+volume|target\s+audience|traffic|scale)\b", blob):
        return "audience_scale"
    return None


def _deduplicate_items(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Collapse duplicate extracted items/gaps so each fact or missing decision occurs once."""
    out: list[dict[str, Any]] = []
    seen_missing_buckets: set[str] = set()
    seen_sigs: list[tuple[str, str, set[str], str]] = []

    for item in items:
        status = str(item.get("status") or "")
        dim = str(item.get("dimension") or "")
        raw_stmt = _DEDUP_PREFIX_RE.sub("", str(item.get("statement") or "").strip()).lower()
        tokens = _meaningful_tokens(raw_stmt)
        quote_norm = " ".join(str(item.get("quote") or "").split()).strip().lower()

        if status == "MISSING":
            bucket = _missing_topic_bucket(item)
            if bucket:
                if bucket in seen_missing_buckets:
                    continue
                seen_missing_buckets.add(bucket)

        is_dup = False
        for s_status, s_dim, s_tokens, s_quote in seen_sigs:
            if s_status != status:
                continue
            if quote_norm and s_quote and (quote_norm == s_quote or (s_dim == dim and (quote_norm in s_quote or s_quote in quote_norm))):
                is_dup = True
                break
            if tokens and s_tokens and s_dim == dim:
                union = len(tokens | s_tokens)
                inter = len(tokens & s_tokens)
                if union and (inter / union) >= 0.65:
                    is_dup = True
                    break
        if is_dup:
            continue

        out.append(item)
        seen_sigs.append((status, dim, tokens, quote_norm))
    return out


async def run_analysis(
    *,
    user: dict[str, Any],
    text: str | None,
    channel: str,
    consent: bool,
    messages: list[dict[str, Any]] | None = None,
    source_export: str | None = None,
    project_id: str | None = None,
    project_name: str | None = None,
    client_name: str | None = None,
    date_received: str | None = None,
    use_ai: bool = True,
) -> dict[str, Any]:
    if consent is not True:
        raise HTTPException(status_code=400, detail="Tick the consent box before analyzing.")
    if channel not in CHANNELS:
        raise HTTPException(status_code=400, detail="Channel must be WhatsApp, Slack or Email.")

    cleaned_messages: list[dict[str, str]] = []
    if messages:
        for m in messages[:500]:
            cleaned_messages.append(
                {
                    "sender": str((m or {}).get("sender") or "")[:80],
                    "time": str((m or {}).get("time") or "")[:40],
                    "text": str((m or {}).get("text") or "")[:20000],
                }
            )
    combined, msg_index = combine_messages(cleaned_messages)
    analyzed_text = combined if cleaned_messages else str(text or "")
    export_snapshot = source_export[:40000] if isinstance(source_export, str) else None

    cfg = get_config()
    dims = [d for d in cfg["dimensions"] if d.get("enabled")]

    # Guardrails: empty, one-word, size cap, prompt-injection scan
    try:
        validate_input_text(analyzed_text, max_chars=int(cfg["gemini"]["max_message_chars"]))
        enforce_no_injection(analyzed_text)
    except GuardrailError as err:
        if err.code == "prompt_injection":
            write_audit(user["id"], user["email"], "guardrail.injection_blocked", f"channel={channel}")
        raise HTTPException(status_code=err.status_code, detail=str(err))

    # Quota check
    used_today = count_usage(user["id"], "run")
    if used_today >= int(cfg["daily_quota"]):
        raise HTTPException(
            status_code=429,
            detail=f"Daily quota reached ({cfg['daily_quota']} analyses). Resets at midnight UTC.",
        )

    # Load user's glossary (I2) — include signature in cache_hash so glossary updates bust cache!
    with db_tx() as conn:
        g_rows = conn.execute(
            "SELECT term, meaning, status FROM glossary WHERE user_id = ? ORDER BY term ASC LIMIT 100",
            (user["id"],),
        ).fetchall()
    glossary = [{"term": r["term"], "meaning": r["meaning"] or "", "status": r["status"]} for r in g_rows]
    glossary_sig = sha256_hex(json.dumps(glossary, sort_keys=True))

    request_sha256 = sha256_hex(analyzed_text)
    cache_hash = sha256_hex(f"r7\n{int(bool(use_ai))}\n{cfg['version']}\n{glossary_sig}\n{analyzed_text}")

    # Verify or resolve project ownership
    project_row: dict[str, Any] | None = None
    if project_id:
        with db_tx() as conn:
            p = conn.execute("SELECT * FROM projects WHERE id = ? AND user_id = ?", (project_id, user["id"])).fetchone()
            if not p:
                raise HTTPException(status_code=404, detail="Project not found.")
            project_row = dict(p)

            # Check cache within this project
            cached = conn.execute(
                "SELECT * FROM snapshots WHERE project_id = ? AND user_id = ? AND cache_hash = ? AND ai_status = 'analysed' ORDER BY version DESC LIMIT 1",
                (project_id, user["id"], cache_hash),
            ).fetchone()
            if cached:
                return {
                    "analysis": shape_snapshot(dict(cached), project_row),
                    "from_cache": True,
                    "passes": 0,
                    "gemini_calls": 0,
                    "quota": {"used": used_today, "limit": cfg["daily_quota"]},
                }
    else:
        # Global user cache check when no explicit project_id is provided
        with db_tx() as conn:
            cached = conn.execute(
                "SELECT * FROM snapshots WHERE user_id = ? AND cache_hash = ? AND ai_status = 'analysed' ORDER BY created_at DESC LIMIT 1",
                (user["id"], cache_hash),
            ).fetchone()
            if cached:
                p = conn.execute("SELECT * FROM projects WHERE id = ?", (cached["project_id"],)).fetchone()
                return {
                    "analysis": shape_snapshot(dict(cached), dict(p) if p else None),
                    "from_cache": True,
                    "passes": 0,
                    "gemini_calls": 0,
                    "quota": {"used": used_today, "limit": cfg["daily_quota"]},
                }

    # Layer 2 & 3: Deterministic Rules + MiniLM term matching + Qdrant prior snapshot retrieval
    rules_data = extract_rule_findings(analyzed_text)
    minilm_data = await asyncio.to_thread(match_terms_with_minilm, analyzed_text, user["id"], glossary)
    history_hits = (
        await asyncio.to_thread(search_project_history_vectors, user["id"], project_id, analyzed_text)
        if project_id
        else []
    )

    # Layer 1 PII redaction before calling Gemini
    redaction = redact_pii(analyzed_text)
    model_input_text = redaction.redacted_text
    rules_hint_block = _rules_block(rules_data, minilm_data, history_hits)

    ai_target = resolve_ai_target(cfg)
    api_key = ai_target["api_key"] if ai_target["api_key"] else effective_api_key(cfg)
    ai_provider = ai_target["provider"]
    ai_model = ai_target["model"] or cfg["gemini"]["model"]
    ai_status = "analysed"
    ai_error: str | None = None
    gemini_calls = 0
    passes = 0
    profile: dict[str, str] | None = None
    completeness_note = ""
    call_counts: dict[str, int] | None = None
    items: list[dict[str, Any]] = []
    questions: list[dict[str, Any]] = []

    if not use_ai:
        ai_status = "not_analysed_yet"
        ai_provider = "rules"
        ai_error = "AI reading pass is turned off — showing deterministic rules & scope gap audit."
    elif not api_key:
        ai_status = "not_analysed_yet"
        ai_provider = "rules"
        ai_error = "No AI API key configured (Gemini/Mistral/Groq). Showing deterministic rules + MiniLM results."
    else:
        per_call_timeout = float(min(int(cfg["gemini"]["timeout_seconds"]), 18))
        stated: list[dict[str, Any]] = []
        try:
            call1 = await generate_json_with_retry(
                retries=1,
                api_key=api_key,
                model=ai_model,
                provider=ai_provider,
                system_instruction=cfg["analyst_instructions"],
                contents=[
                    {"role": "user", "parts": [{"text": call_one_content(model_input_text, glossary, rules_hint_block)}]}
                ],
                response_schema=build_call_one_schema(dims),
                temperature=float(cfg["gemini"]["temperature"]),
                timeout_seconds=per_call_timeout,
            )
            record_usage(user["id"], "call")
            gemini_calls += 1
            passes = 1

            # Fix bug: verify quotes against analyzed_text (not empty text when WhatsApp/Slack messages are used!)
            stated = normalize_items(call1.get("items"), dims, analyzed_text, redaction.replacements)
            profile = normalize_profile(call1.get("profile"))

            discovered: list[dict[str, Any]] = []
            try:
                call2 = await generate_json_with_retry(
                    retries=1,
                    api_key=api_key,
                    model=ai_model,
                    provider=ai_provider,
                    system_instruction=cfg.get("discovery_instructions") or cfg["analyst_instructions"],
                    contents=[
                        {
                            "role": "user",
                            "parts": [
                                {
                                    "text": call_two_content(
                                        model_input_text,
                                        profile,
                                        [
                                            {
                                                "id": i["id"],
                                                "dimension": i["dimension"],
                                                "status": i["status"],
                                                "statement": i["statement"],
                                                "quote": i.get("quote") or "",
                                            }
                                            for i in stated
                                        ],
                                        glossary,
                                        rules_hint_block,
                                    )
                                }
                            ],
                        }
                    ],
                    response_schema=build_call_two_schema(dims),
                    temperature=float(cfg["gemini"]["temperature"]),
                    timeout_seconds=per_call_timeout,
                )
                record_usage(user["id"], "call")
                gemini_calls += 1
                passes = 2
                discovered = normalize_items(call2.get("items"), dims, analyzed_text, redaction.replacements)
                cn = call2.get("completeness_note")
                completeness_note = cn.strip()[:300] if isinstance(cn, str) else ""
            except GeminiError as call2_exc:
                # Preserve Call 1 stated requirements and apply deterministic gap guard even if Call 2 fails
                ai_error = f"Pass 2 discovery skipped ({call2_exc}); deterministic gap audit applied."
                completeness_note = "Pass 1 requirements extracted; gap audit completed deterministically."

            quote_key = lambda q: " ".join(q.split()).strip().lower()
            seen_quotes = {quote_key(i["quote"]) for i in stated if i.get("quote")}
            fresh: list[dict[str, Any]] = []
            for item in discovered:
                if item["status"] == "MISSING" or not item.get("quote"):
                    fresh.append(item)
                    continue
                k = quote_key(item["quote"])
                if k in seen_quotes:
                    continue
                seen_quotes.add(k)
                fresh.append(item)

            call_counts = {
                "call1": len(stated),
                "call2": len(fresh),
                "missing": sum(1 for i in fresh if i["status"] == "MISSING"),
            }

            seen_ids = {i["id"] for i in stated}
            merged = list(stated)
            for item in fresh:
                iid = item["id"]
                while iid in seen_ids:
                    iid = f"{iid}_2"
                seen_ids.add(iid)
                merged.append({**item, "id": iid} if iid != item["id"] else item)

            kept = apply_resolutions(merged)
            kept = _merge_rules_vague_items(kept, rules_data, analyzed_text)
            kept = _merge_rules_confirmed_facts(kept, rules_data)
            kept.extend(detect_missing_baseline_gaps(analyzed_text, kept, dims))
            kept.extend(detect_extended_scope_gaps(analyzed_text, kept, dims))
            kept = _deduplicate_items(kept)
            covered_dims = {i.get("dimension") for i in kept if i.get("dimension")}
            for dim in dims:
                d_name = dim["name"]
                if d_name not in covered_dims:
                    kept.append(
                        {
                            "id": f"gap_dim_{dim['id']}",
                            "dimension": d_name,
                            "status": "MISSING",
                            "statement": f"{d_name} details are not specified in the request",
                            "quote": None,
                            "quote_verified": False,
                            "range": None,
                            "vague_term": None,
                            "dev_note": f"No requirements were stated for {d_name}; confirm before finalizing scope.",
                            "unsettled_decision": f"{d_name} requirements",
                            "srs_section": "Scope" if "Deliverables" in d_name else "Other",
                            "kind": "context",
                            "actor": "not stated",
                            "reading": f"No details found for {d_name}.",
                            "question": {
                                "priority": "P2",
                                "text": f"Could you clarify your expectations and requirements for {d_name}?",
                            },
                        }
                    )
            for idx_item in kept:
                if idx_item["status"] == "UNCLEAR" and not idx_item.get("question"):
                    idx_item["question"] = {
                        "priority": "P1",
                        "text": f"Could you clarify '{idx_item.get('vague_term') or idx_item['statement']}'?",
                    }
            questions = normalize_item_questions(kept)
            items = []
            for it in kept:
                clean_it = {k: v for k, v in it.items() if k not in ("question", "resolves")}
                clean_it["dev_note"] = _ensure_one_line_reason(
                    clean_it["status"],
                    clean_it["statement"],
                    clean_it.get("dev_note"),
                    clean_it.get("unsettled_decision"),
                    clean_it.get("vague_term"),
                )
                items.append(clean_it)
        except GeminiError as exc:
            ai_status = "not_analysed_yet"
            ai_error = f"{exc} Showing deterministic rules + MiniLM results; retry when Gemini is available."

    if ai_status == "not_analysed_yet":
        # Rules-only fallback items + deterministic missing baseline gap audit
        kept_fallback: list[dict[str, Any]] = [
            {k: v for k, v in it.items() if k != "source_layer"}
            for it in rules_data.get("items", [])
        ]
        kept_fallback.extend(detect_missing_baseline_gaps(analyzed_text, kept_fallback, dims))
        kept_fallback.extend(detect_extended_scope_gaps(analyzed_text, kept_fallback, dims))
        kept_fallback = _deduplicate_items(kept_fallback)
        present_dims = {i["dimension"] for i in kept_fallback}
        for dim in dims:
            if dim["name"] not in present_dims:
                kept_fallback.append(
                    {
                        "id": f"rule_missing_{dim['id']}",
                        "dimension": dim["name"],
                        "status": "MISSING",
                        "statement": f"{dim['name']} requirements were not detected; confirm with client.",
                        "quote": None,
                        "quote_verified": False,
                        "range": None,
                        "vague_term": None,
                        "dev_note": f"Not stated in request (AI not analysed yet) — confirm {dim['name']} details.",
                        "unsettled_decision": f"{dim['name']} requirements",
                        "srs_section": "Scope",
                        "kind": "context",
                        "actor": "not stated",
                        "reading": "Deterministic rules fallback (AI not analysed yet).",
                        "question": {
                            "priority": "P2",
                            "text": f"Could you clarify your requirements for {dim['name']}?",
                        },
                    }
                )
        for idx_item in kept_fallback:
            if idx_item["status"] == "UNCLEAR" and not idx_item.get("question"):
                idx_item["question"] = {
                    "priority": "P1",
                    "text": f"Could you clarify '{idx_item.get('vague_term') or idx_item['statement']}'?",
                }
        questions = normalize_item_questions(kept_fallback)
        items = []
        for it in kept_fallback:
            clean_it = {k: v for k, v in it.items() if k not in ("question", "resolves")}
            clean_it["dev_note"] = _ensure_one_line_reason(
                clean_it["status"],
                clean_it["statement"],
                clean_it.get("dev_note"),
                clean_it.get("unsettled_decision"),
                clean_it.get("vague_term"),
            )
            items.append(clean_it)

    # Scan outputs for accidental secret leakage & map message source offsets (I1)
    items = scan_items_for_secrets(items)
    if msg_index:
        for item in items:
            if item.get("range") and item.get("quote_verified"):
                item["source"] = source_for_range(msg_index, item["range"])

    conflicts = detect_conflicts(cleaned_messages if cleaned_messages else None, items)
    segments = build_segments(analyzed_text, items)
    counts, ready = _recompute_counts_and_ready(items, cfg["weights"])

    title_source = (
        f"{profile['domain']} {profile['project_type']}".strip()
        if profile and (profile.get("project_type") or profile.get("domain"))
        else (project_name or (project_row or {}).get("name") or _derive_fallback_title(analyzed_text))
    )
    title = normalize_title(title_source)

    now = utc_now_iso()
    snapshot_id = new_id()

    with db_tx() as conn:
        if not project_row:
            project_row = _find_matching_project_for_modification(conn, user["id"], analyzed_text)
        if not project_row:
            proj_id = new_id()
            p_name = (project_name or "").strip()[:120] or title
            c_name = (client_name or "").strip()[:120]
            d_rec = (date_received or "").strip()[:40] or now[:10]
            conn.execute(
                """
                INSERT INTO projects (id, user_id, name, client_name, channel, date_received, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (proj_id, user["id"], p_name, c_name, channel, d_rec, now, now),
            )
            project_row = {
                "id": proj_id,
                "user_id": user["id"],
                "name": p_name,
                "client_name": c_name,
                "channel": channel,
                "date_received": d_rec,
                "created_at": now,
                "updated_at": now,
            }
            next_version = 1
        else:
            proj_id = project_row["id"]
            ver_row = conn.execute(
                "SELECT COALESCE(MAX(version), 0) AS max_v FROM snapshots WHERE project_id = ?",
                (proj_id,),
            ).fetchone()
            next_version = int(ver_row["max_v"]) + 1
            conn.execute("UPDATE projects SET updated_at = ? WHERE id = ?", (now, proj_id))

        result_payload = {
            "items": items,
            "questions": questions,
            "segments": segments,
            "dimensions": [d["name"] for d in dims],
            "profile": profile,
            "messages": msg_index or None,
            "source_export": export_snapshot,
            "completeness_note": completeness_note,
            "call_counts": call_counts,
            "passes": passes,
            "pii_counts": redaction.pii_counts,
            "minilm_matches": minilm_data.get("matches", []),
            "unknown_terms": minilm_data.get("unknown_candidates", []),
            "minilm_mode": minilm_data.get("mode", "fallback"),
            "conflicts": conflicts,
            "ai_error": ai_error,
            "ai_provider": ai_provider,
        }

        snap_row = {
            "id": snapshot_id,
            "project_id": proj_id,
            "user_id": user["id"],
            "version": next_version,
            "title": title,
            "channel": channel,
            "original_text": analyzed_text,
            "redacted_text": model_input_text,
            "sha256_hash": request_sha256,
            "cache_hash": cache_hash,
            "config_version": cfg["version"],
            "ready": ready,
            "counts_json": json.dumps(counts),
            "result_json": json.dumps(result_payload),
            "draft_json": None,
            "questions_json": json.dumps(questions),
            "ai_status": ai_status,
            "created_at": now,
        }
        conn.execute(
            """
            INSERT INTO snapshots (
                id, project_id, user_id, version, title, channel, original_text, redacted_text,
                sha256_hash, cache_hash, config_version, ready, counts_json, result_json,
                draft_json, questions_json, ai_status, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                snap_row["id"],
                snap_row["project_id"],
                snap_row["user_id"],
                snap_row["version"],
                snap_row["title"],
                snap_row["channel"],
                snap_row["original_text"],
                snap_row["redacted_text"],
                snap_row["sha256_hash"],
                snap_row["cache_hash"],
                snap_row["config_version"],
                snap_row["ready"],
                snap_row["counts_json"],
                snap_row["result_json"],
                snap_row["draft_json"],
                snap_row["questions_json"],
                snap_row["ai_status"],
                snap_row["created_at"],
            ),
        )

    # Index snapshot into tenant-filtered Qdrant off the main event loop
    try:
        await asyncio.to_thread(index_snapshot_vectors, user["id"], proj_id, snapshot_id, analyzed_text)
    except Exception:
        pass

    record_usage(user["id"], "run")
    write_audit(user["id"], user["email"], "analysis.run", f"{proj_id}:v{next_version}")

    return {
        "analysis": shape_snapshot(snap_row, project_row),
        "from_cache": False,
        "passes": passes,
        "gemini_calls": gemini_calls,
        "quota": {"used": used_today + 1, "limit": cfg["daily_quota"]},
    }
