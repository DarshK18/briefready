"""Local multilingual MiniLM term matching and tenant-filtered Qdrant vector store."""

from __future__ import annotations

import hashlib
import math
import os
import re
import threading
import uuid
from typing import Any

from qdrant_client import QdrantClient
from qdrant_client.models import (
    Distance,
    FieldCondition,
    Filter,
    MatchAny,
    MatchValue,
    PointStruct,
    VectorParams,
)

from .config import ENV

VECTOR_DIM = 384
LEXICON_COLLECTION = "lexicon_terms"
SNAPSHOT_COLLECTION = "project_snapshots"

# Seeded English + Hinglish vague/ambiguous terms for MiniLM lexicon matching.
SEED_LEXICON: list[dict[str, str]] = [
    {"term": "jaldi", "meaning": "subjective urgency; needs an exact deadline", "status": "vague"},
    {"term": "kal", "meaning": "ambiguous in Hindi/Hinglish (tomorrow or yesterday)", "status": "vague"},
    {"term": "kal tak", "meaning": "unclear cutoff time/date", "status": "vague"},
    {"term": "fatafat", "meaning": "informal urgency without concrete schedule", "status": "vague"},
    {"term": "turant", "meaning": "immediate urgency without concrete timeline", "status": "vague"},
    {"term": "sasta", "meaning": "low cost without a numeric budget", "status": "vague"},
    {"term": "mast", "meaning": "subjective quality expectation", "status": "vague"},
    {"term": "thoda", "meaning": "unmeasured quantity or scope", "status": "vague"},
    {"term": "baad mein", "meaning": "deferred decision without milestone", "status": "vague"},
    {"term": "modern", "meaning": "subjective design style; needs reference links", "status": "vague"},
    {"term": "clean and simple", "meaning": "subjective UI scope without feature boundaries", "status": "vague"},
    {"term": "asap", "meaning": "relative speed without calendar date", "status": "vague"},
    {"term": "budget is tight", "meaning": "unquantified budget constraint", "status": "vague"},
    {"term": "premium", "meaning": "subjective quality level", "status": "vague"},
]

COMMON_HINGLISH_HINTS = {
    "jaldi", "jldi", "kal", "parso", "fatafat", "turant", "sasta", "mast", "thoda",
    "bhaiya", "bhai", "karna", "chahiye", "dikha", "bhej", "dena", "bana", "banwana",
    "wala", "wali", "paisa", "paise", "rupaye", "rupees", "lakh", "crore", "kaam",
    "accha", "badiya", "sab", "kuch", "abhi", "baad", "mein", "tak", "aur", "lekin",
}

COMMON_ENGLISH_STOP = {
    "the", "and", "for", "with", "that", "this", "from", "have", "need", "want", "will",
    "would", "could", "should", "make", "website", "app", "site", "page", "pages", "our",
    "your", "client", "team", "work", "please", "thank", "thanks", "hello", "hi", "hey",
    "about", "into", "more", "some", "also", "then", "than", "when", "where", "what",
    "which", "their", "there", "here", "just", "very", "clean", "simple", "modern",
    "fast", "quickly", "budget", "store", "clinic", "images", "photos", "upload",
    "payment", "payments", "card", "upi", "order", "orders", "tracking", "users",
    "people", "mobile", "email", "slack", "whatsapp", "brother", "write", "descriptions",
    "service", "services", "before", "after", "good", "best", "need", "needs", "we",
    "you", "they", "are", "was", "were", "can", "all", "one", "two", "three", "four", "five",
}

_MODEL_LOCK = threading.Lock()
_EMBEDDER: Any = None
_EMBEDDER_MODE: str = "uninitialized"

_QDRANT_LOCK = threading.RLock()
_QDRANT: QdrantClient | None = None
_QDRANT_PATH_USED: str = ""


def _fallback_embed(texts: list[str]) -> list[list[float]]:
    """Deterministic char-ngram projection used only if MiniLM weights cannot load offline."""
    vectors: list[list[float]] = []
    for text in texts:
        vec = [0.0] * VECTOR_DIM
        s = f" {text.lower().strip()} "
        for n in (2, 3, 4):
            for i in range(max(0, len(s) - n + 1)):
                gram = s[i : i + n]
                digest = hashlib.blake2b(gram.encode("utf-8"), digest_size=4).digest()
                idx = int.from_bytes(digest, "little") % VECTOR_DIM
                vec[idx] += 1.0
        norm = math.sqrt(sum(v * v for v in vec)) or 1.0
        vectors.append([v / norm for v in vec])
    return vectors


def get_embedder_status() -> dict[str, Any]:
    return {
        "model": ENV.minilm_model,
        "mode": _EMBEDDER_MODE,
        "vector_dim": VECTOR_DIM,
    }


def preload_embedder() -> str:
    """Load SentenceTransformer MiniLM model once; falls back cleanly if offline."""
    global _EMBEDDER, _EMBEDDER_MODE
    if _EMBEDDER is not None:
        return _EMBEDDER_MODE
    with _MODEL_LOCK:
        if _EMBEDDER is not None:
            return _EMBEDDER_MODE
        if os.getenv("MINILM_OFFLINE_FALLBACK", "").strip() == "1":
            _EMBEDDER = "fallback"
            _EMBEDDER_MODE = "fallback"
            return _EMBEDDER_MODE
        try:
            from sentence_transformers import SentenceTransformer

            try:
                _EMBEDDER = SentenceTransformer(ENV.minilm_model, device="cpu", local_files_only=True)
            except Exception:
                _EMBEDDER = SentenceTransformer(ENV.minilm_model, device="cpu")
            _EMBEDDER_MODE = "minilm"
        except Exception:
            _EMBEDDER = "fallback"
            _EMBEDDER_MODE = "fallback"
    return _EMBEDDER_MODE


def embed_texts(texts: list[str]) -> list[list[float]]:
    if not texts:
        return []
    mode = preload_embedder()
    if mode == "minilm" and _EMBEDDER not in (None, "fallback"):
        arr = _EMBEDDER.encode(texts, normalize_embeddings=True, show_progress_bar=False)
        return [row.tolist() for row in arr]
    return _fallback_embed(texts)


def _point_id(key: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, key))


def get_qdrant() -> QdrantClient:
    global _QDRANT, _QDRANT_PATH_USED
    target = ENV.qdrant_url or str(ENV.qdrant_path)
    with _QDRANT_LOCK:
        if _QDRANT is None or _QDRANT_PATH_USED != target:
            if _QDRANT is not None:
                try:
                    _QDRANT.close()
                except Exception:
                    pass
            if ENV.qdrant_url:
                _QDRANT = QdrantClient(url=ENV.qdrant_url, api_key=ENV.qdrant_api_key or None)
            else:
                ENV.qdrant_path.mkdir(parents=True, exist_ok=True)
                _QDRANT = QdrantClient(path=str(ENV.qdrant_path))
            _QDRANT_PATH_USED = target
            _ensure_collections(_QDRANT)
        return _QDRANT


def reset_qdrant() -> None:
    global _QDRANT, _QDRANT_PATH_USED
    with _QDRANT_LOCK:
        if _QDRANT is not None:
            try:
                _QDRANT.close()
            except Exception:
                pass
            _QDRANT = None
            _QDRANT_PATH_USED = ""


def _ensure_collections(client: QdrantClient) -> None:
    existing = {c.name for c in client.get_collections().collections}
    for name in (LEXICON_COLLECTION, SNAPSHOT_COLLECTION):
        if name not in existing:
            client.create_collection(
                collection_name=name,
                vectors_config=VectorParams(size=VECTOR_DIM, distance=Distance.COSINE),
            )
    seed_default_lexicon(client)


def seed_default_lexicon(client: QdrantClient | None = None) -> None:
    c = client or get_qdrant()
    with _QDRANT_LOCK:
        info = c.count(
            collection_name=LEXICON_COLLECTION,
            count_filter=Filter(
                must=[FieldCondition(key="tenant_id", match=MatchValue(value="system"))]
            ),
        )
        if info.count >= len(SEED_LEXICON):
            return
        vecs = embed_texts([f"{entry['term']} — {entry['meaning']}" for entry in SEED_LEXICON])
        points = [
            PointStruct(
                id=_point_id(f"system:{entry['term'].lower()}"),
                vector=vec,
                payload={
                    "tenant_id": "system",
                    "term": entry["term"],
                    "meaning": entry["meaning"],
                    "status": entry["status"],
                },
            )
            for entry, vec in zip(SEED_LEXICON, vecs)
        ]
        c.upsert(collection_name=LEXICON_COLLECTION, points=points)


def upsert_user_lexicon_term(user_id: str, term: str, meaning: str, status: str) -> None:
    client = get_qdrant()
    vec = embed_texts([f"{term} — {meaning}" if meaning else term])[0]
    with _QDRANT_LOCK:
        client.upsert(
            collection_name=LEXICON_COLLECTION,
            points=[
                PointStruct(
                    id=_point_id(f"user:{user_id}:{term.lower()}"),
                    vector=vec,
                    payload={
                        "tenant_id": user_id,
                        "term": term,
                        "meaning": meaning,
                        "status": status,
                    },
                )
            ],
        )


def delete_user_lexicon_term(user_id: str, term: str) -> None:
    client = get_qdrant()
    with _QDRANT_LOCK:
        client.delete(
            collection_name=LEXICON_COLLECTION,
            points_selector=[_point_id(f"user:{user_id}:{term.lower()}")],
        )


def match_terms_with_minilm(
    text: str,
    user_id: str,
    user_glossary: list[dict[str, str]] | None = None,
    threshold: float = 0.62,
) -> dict[str, Any]:
    """Use MiniLM + tenant-filtered Qdrant lexicon to match Hinglish/vague terms and surface unknown ones."""
    client = get_qdrant()
    raw_tokens = re.findall(r"[A-Za-z\u0900-\u097F]{3,24}", text)
    seen_tok: set[str] = set()
    phrases: list[str] = []
    for tok in raw_tokens:
        low = tok.lower()
        if low in seen_tok:
            continue
        seen_tok.add(low)
        phrases.append(tok)
    for i in range(len(raw_tokens) - 1):
        bigram = f"{raw_tokens[i]} {raw_tokens[i + 1]}"
        low_bi = bigram.lower()
        if low_bi not in seen_tok:
            seen_tok.add(low_bi)
            phrases.append(bigram)

    phrases = phrases[:80]
    if not phrases:
        return {"matches": [], "unknown_candidates": [], "mode": get_embedder_status()["mode"]}

    vecs = embed_texts(phrases)
    user_terms_lower = {str(g.get("term", "")).strip().lower() for g in (user_glossary or [])}
    seed_terms_lower = {s["term"].lower() for s in SEED_LEXICON}

    matches: list[dict[str, Any]] = []
    matched_phrases: set[str] = set()
    tenant_filter = Filter(
        must=[FieldCondition(key="tenant_id", match=MatchAny(any=["system", user_id]))]
    )

    with _QDRANT_LOCK:
        for phrase, vec in zip(phrases, vecs):
            res = client.query_points(
                collection_name=LEXICON_COLLECTION,
                query=vec,
                query_filter=tenant_filter,
                limit=1,
            )
            if not res.points:
                continue
            hit = res.points[0]
            score = float(hit.score or 0.0)
            payload = hit.payload or {}
            # Exact token match or strong MiniLM semantic match
            if phrase.lower() == str(payload.get("term", "")).lower() or score >= threshold:
                if phrase.lower() in COMMON_ENGLISH_STOP and phrase.lower() != str(payload.get("term", "")).lower():
                    continue
                matched_phrases.add(phrase.lower())
                matches.append(
                    {
                        "phrase": phrase,
                        "matched_term": payload.get("term", ""),
                        "meaning": payload.get("meaning", ""),
                        "status": payload.get("status", "vague"),
                        "score": round(score, 3),
                        "tenant_id": payload.get("tenant_id", "system"),
                    }
                )

    unknown_candidates: list[dict[str, str]] = []
    for tok in raw_tokens:
        low = tok.lower()
        if low in user_terms_lower or low in seed_terms_lower or low in matched_phrases:
            continue
        is_non_ascii = any(ord(ch) > 127 for ch in tok)
        is_hinglish_hint = low in COMMON_HINGLISH_HINTS
        if is_non_ascii or is_hinglish_hint:
            if not any(c["term"].lower() == low for c in unknown_candidates):
                unknown_candidates.append(
                    {
                        "term": tok,
                        "reason": "Hinglish / non-English term not yet in your glossary.",
                    }
                )

    return {
        "matches": matches[:20],
        "unknown_candidates": unknown_candidates[:10],
        "mode": get_embedder_status()["mode"],
    }


def index_snapshot_vectors(
    user_id: str,
    project_id: str,
    snapshot_id: str,
    text: str,
) -> None:
    """Store sentence vectors in Qdrant strictly tagged with tenant_id and project_id."""
    sentences = [s.strip() for s in re.split(r"[.!?\n]+", text) if len(s.strip()) >= 8][:60]
    if not sentences:
        return
    vecs = embed_texts(sentences)
    client = get_qdrant()
    points = [
        PointStruct(
            id=_point_id(f"snap:{snapshot_id}:{idx}"),
            vector=vec,
            payload={
                "tenant_id": user_id,
                "project_id": project_id,
                "snapshot_id": snapshot_id,
                "text": sentence[:500],
            },
        )
        for idx, (sentence, vec) in enumerate(zip(sentences, vecs))
    ]
    with _QDRANT_LOCK:
        client.upsert(collection_name=SNAPSHOT_COLLECTION, points=points)


def search_project_history_vectors(
    user_id: str,
    project_id: str,
    query_text: str,
    limit: int = 5,
) -> list[dict[str, Any]]:
    """Retrieve related context from prior snapshots of THIS user's project only."""
    if not query_text.strip():
        return []
    vec = embed_texts([query_text[:1000]])[0]
    client = get_qdrant()
    flt = Filter(
        must=[
            FieldCondition(key="tenant_id", match=MatchValue(value=user_id)),
            FieldCondition(key="project_id", match=MatchValue(value=project_id)),
        ]
    )
    with _QDRANT_LOCK:
        res = client.query_points(
            collection_name=SNAPSHOT_COLLECTION,
            query=vec,
            query_filter=flt,
            limit=limit,
        )
    return [
        {
            "snapshot_id": (p.payload or {}).get("snapshot_id", ""),
            "text": (p.payload or {}).get("text", ""),
            "score": round(float(p.score or 0.0), 3),
        }
        for p in res.points
    ]


def delete_project_vectors(user_id: str, project_id: str) -> None:
    """Remove every Qdrant vector belonging to this user's project (F10)."""
    client = get_qdrant()
    flt = Filter(
        must=[
            FieldCondition(key="tenant_id", match=MatchValue(value=user_id)),
            FieldCondition(key="project_id", match=MatchValue(value=project_id)),
        ]
    )
    with _QDRANT_LOCK:
        client.delete(collection_name=SNAPSHOT_COLLECTION, points_selector=flt)


def delete_user_vectors(user_id: str) -> None:
    """Remove all vectors owned by a deleted user."""
    client = get_qdrant()
    flt = Filter(must=[FieldCondition(key="tenant_id", match=MatchValue(value=user_id))])
    with _QDRANT_LOCK:
        for coll in (LEXICON_COLLECTION, SNAPSHOT_COLLECTION):
            client.delete(collection_name=coll, points_selector=flt)
