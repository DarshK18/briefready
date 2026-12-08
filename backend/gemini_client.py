"""Server-only Gemini REST API client (v1beta) and runtime JSON schemas."""

from __future__ import annotations

import asyncio
import json
import re
from typing import Any
from urllib.parse import quote

import httpx

from .config import ENV, ITEM_KINDS, SRS_SECTIONS

GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta/models/"
MISTRAL_CHAT_URL = "https://api.mistral.ai/v1/chat/completions"
GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"


class GeminiError(Exception):
    def __init__(self, message: str, retryable: bool = False, status_code: int = 502):
        super().__init__(message)
        self.retryable = retryable
        self.status_code = status_code


def build_call_one_schema(dimensions: list[dict[str, Any]]) -> dict[str, Any]:
    names = [d["name"] for d in dimensions]
    return {
        "type": "OBJECT",
        "properties": {
            "profile": {
                "type": "OBJECT",
                "properties": {
                    "project_type": {"type": "STRING"},
                    "domain": {"type": "STRING"},
                    "size": {"type": "STRING", "enum": ["small", "medium", "large"]},
                    "reasoning": {"type": "STRING"},
                },
            },
            "items": {
                "type": "ARRAY",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "id": {"type": "STRING"},
                        "dimension": {"type": "STRING", "enum": names},
                        "status": {"type": "STRING", "enum": ["CONFIRMED", "UNCLEAR"]},
                        "statement": {"type": "STRING"},
                        "srs_section": {"type": "STRING", "enum": SRS_SECTIONS},
                        "quote": {"type": "STRING"},
                        "vague_term": {"type": "STRING"},
                        "dev_note": {"type": "STRING"},
                        "kind": {"type": "STRING", "enum": ITEM_KINDS},
                        "actor": {"type": "STRING"},
                        "reading": {"type": "STRING"},
                    },
                    "required": ["id", "dimension", "status", "statement"],
                },
            },
        },
        "required": ["items"],
    }


def build_call_two_schema(dimensions: list[dict[str, Any]]) -> dict[str, Any]:
    names = [d["name"] for d in dimensions]
    return {
        "type": "OBJECT",
        "properties": {
            "items": {
                "type": "ARRAY",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "id": {"type": "STRING"},
                        "dimension": {"type": "STRING", "enum": names},
                        "status": {"type": "STRING", "enum": ["CONFIRMED", "UNCLEAR", "MISSING"]},
                        "statement": {"type": "STRING"},
                        "srs_section": {"type": "STRING", "enum": SRS_SECTIONS},
                        "quote": {"type": "STRING"},
                        "vague_term": {"type": "STRING"},
                        "dev_note": {"type": "STRING"},
                        "unsettled_decision": {"type": "STRING"},
                        "kind": {"type": "STRING", "enum": ITEM_KINDS},
                        "actor": {"type": "STRING"},
                        "reading": {"type": "STRING"},
                        "resolves": {"type": "STRING"},
                        "question": {
                            "type": "OBJECT",
                            "properties": {
                                "priority": {"type": "STRING", "enum": ["P1", "P2", "P3"]},
                                "text": {"type": "STRING"},
                            },
                            "required": ["priority", "text"],
                        },
                    },
                    "required": ["id", "dimension", "status", "statement"],
                },
            },
            "completeness_note": {"type": "STRING"},
        },
        "required": ["items"],
    }


def _extract_text(payload: dict[str, Any]) -> str:
    candidate = (payload.get("candidates") or [{}])[0]
    parts = (candidate.get("content") or {}).get("parts") or []
    return "".join(p.get("text", "") for p in parts if isinstance(p, dict)).strip()


def _detect_provider(model: str, provider: str | None) -> str:
    p = (provider or "auto").strip().lower()
    if p in ("gemini", "mistral", "groq"):
        return p
    ml = (model or "").strip().lower()
    if ml.startswith(("mistral", "open-mistral", "codestral", "ministral", "pixtral")):
        return "mistral"
    if ml.startswith(("openai/", "qwen/", "llama", "mixtral", "deepseek")):
        return "groq"
    return "gemini"


def _strip_json_fences(raw_text: str) -> str:
    txt = (raw_text or "").strip()
    m = re.match(r"^```(?:json)?\s*(.*?)\s*```$", txt, re.S | re.I)
    return m.group(1).strip() if m else txt


def _contents_to_prompt_text(contents: list[dict[str, Any]]) -> str:
    chunks: list[str] = []
    for entry in contents or []:
        for p in entry.get("parts") or []:
            t = p.get("text") if isinstance(p, dict) else ""
            if isinstance(t, str) and t.strip():
                chunks.append(t.strip())
    return "\n\n".join(chunks)


async def _generate_openai_compat_json(
    *,
    provider: str,
    api_key: str,
    model: str,
    system_instruction: str,
    contents: list[dict[str, Any]],
    response_schema: dict[str, Any],
    temperature: float,
    timeout_seconds: float,
    max_output_tokens: int,
) -> dict[str, Any]:
    url = MISTRAL_CHAT_URL if provider == "mistral" else GROQ_CHAT_URL
    label = "Mistral" if provider == "mistral" else "Groq"
    schema_hint = json.dumps(response_schema, ensure_ascii=False)[:3000]
    sys_prompt = (
        f"{system_instruction}\n\n"
        f"IMPORTANT: Respond with a single valid JSON object matching this JSON schema specification:\n{schema_hint}"
    )
    user_prompt = _contents_to_prompt_text(contents)
    body = {
        "model": model,
        "temperature": temperature,
        "max_tokens": min(max_output_tokens, 4096),
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": sys_prompt},
            {"role": "user", "content": user_prompt},
        ],
    }
    try:
        async with httpx.AsyncClient(timeout=timeout_seconds) as client:
            res = await client.post(
                url,
                headers={"Content-Type": "application/json", "Authorization": f"Bearer {api_key}"},
                json=body,
            )
    except httpx.TimeoutException as exc:
        raise GeminiError(f"{label} request timed out.", retryable=True, status_code=504) from exc
    except httpx.HTTPError as exc:
        raise GeminiError(f"{label} network error: {exc}", retryable=True, status_code=502) from exc

    if not res.is_success:
        detail = ""
        try:
            err_json = res.json()
            msg = (err_json.get("error") or {}).get("message") or err_json.get("message")
            if isinstance(msg, str):
                detail = f": {msg[:180]}"
        except Exception:
            pass
        retryable = res.status_code == 429 or res.status_code >= 500
        raise GeminiError(
            f"{label} request failed ({res.status_code}{detail}).",
            retryable=retryable,
            status_code=res.status_code,
        )

    payload = res.json()
    content = (((payload.get("choices") or [{}])[0]).get("message") or {}).get("content") or ""
    cleaned = _strip_json_fences(content)
    if not cleaned:
        raise GeminiError(f"{label} returned no content.", retryable=True)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise GeminiError(f"{label} returned malformed JSON.") from exc


async def generate_json(
    *,
    api_key: str,
    model: str,
    system_instruction: str,
    contents: list[dict[str, Any]],
    response_schema: dict[str, Any],
    temperature: float = 0.1,
    timeout_seconds: float = 25.0,
    max_output_tokens: int = 8192,
    provider: str | None = None,
) -> dict[str, Any]:
    active_provider = _detect_provider(model, provider)
    if active_provider in ("mistral", "groq"):
        return await _generate_openai_compat_json(
            provider=active_provider,
            api_key=api_key,
            model=model,
            system_instruction=system_instruction,
            contents=contents,
            response_schema=response_schema,
            temperature=temperature,
            timeout_seconds=timeout_seconds,
            max_output_tokens=max_output_tokens,
        )
    url = f"{GEMINI_BASE}{quote(model, safe='')}:generateContent"
    body = {
        "systemInstruction": {"parts": [{"text": system_instruction}]},
        "contents": contents,
        "generationConfig": {
            "temperature": temperature,
            "responseMimeType": "application/json",
            "responseSchema": response_schema,
            "maxOutputTokens": max_output_tokens,
        },
    }
    try:
        async with httpx.AsyncClient(timeout=timeout_seconds) as client:
            res = await client.post(
                url,
                headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
                json=body,
            )
    except httpx.TimeoutException as exc:
        raise GeminiError("Gemini request timed out.", retryable=True, status_code=504) from exc
    except httpx.HTTPError as exc:
        raise GeminiError(f"Gemini network error: {exc}", retryable=True, status_code=502) from exc

    if not res.is_success:
        detail = ""
        try:
            err_json = res.json()
            msg = ((err_json or {}).get("error") or {}).get("message")
            if isinstance(msg, str):
                detail = f": {msg[:180]}"
        except Exception:
            pass
        retryable = res.status_code == 429 or res.status_code >= 500
        raise GeminiError(
            f"Gemini request failed ({res.status_code}{detail}).",
            retryable=retryable,
            status_code=res.status_code,
        )

    payload = res.json()
    text = _extract_text(payload)
    if not text:
        reason = ((payload.get("candidates") or [{}])[0]).get("finishReason") or "no content"
        raise GeminiError(
            f"Gemini returned no content ({reason}).",
            retryable=(reason == "MAX_TOKENS"),
        )
    try:
        return json.loads(text)
    except json.JSONDecodeError as exc:
        raise GeminiError("Gemini returned malformed JSON.") from exc


async def generate_json_with_retry(*, retries: int = 2, **kwargs: Any) -> dict[str, Any]:
    last_err: GeminiError | None = None
    for attempt in range(retries + 1):
        if attempt > 0:
            await asyncio.sleep(0.75 * attempt)
        try:
            return await generate_json(**kwargs)
        except GeminiError as exc:
            last_err = exc
            if not exc.retryable:
                raise
    raise last_err or GeminiError("Gemini request failed.")


async def list_gemini_models(api_key: str, timeout_seconds: float = 15.0, provider: str = "gemini") -> list[str]:
    if provider == "mistral":
        return [ENV.mistral_model, "mistral-small-latest", "open-mistral-nemo", "mistral-large-latest"]
    if provider == "groq":
        return [ENV.groq_model, "openai/gpt-oss-120b", "qwen/qwen3.8-27b", "llama-3.3-70b-versatile"]
    async with httpx.AsyncClient(timeout=timeout_seconds) as client:
        res = await client.get(f"{GEMINI_BASE}?pageSize=100", headers={"x-goog-api-key": api_key})
    if not res.is_success:
        detail = ""
        try:
            msg = ((res.json() or {}).get("error") or {}).get("message")
            if isinstance(msg, str):
                detail = f": {msg[:120]}"
        except Exception:
            pass
        raise GeminiError(f"Gemini model list failed ({res.status_code}{detail})")
    payload = res.json()
    models: list[str] = []
    for entry in payload.get("models") or []:
        methods = entry.get("supportedGenerationMethods") or []
        if "generateContent" in methods:
            name = str(entry.get("name") or "").removeprefix("models/")
            if name:
                models.append(name)
    return sorted(set(models))


async def check_gemini_model(api_key: str, model: str, timeout_seconds: float = 15.0, provider: str | None = None) -> dict[str, Any]:
    active = _detect_provider(model, provider)
    if active in ("mistral", "groq"):
        url = MISTRAL_CHAT_URL if active == "mistral" else GROQ_CHAT_URL
        try:
            async with httpx.AsyncClient(timeout=timeout_seconds) as client:
                res = await client.post(
                    url,
                    headers={"Content-Type": "application/json", "Authorization": f"Bearer {api_key}"},
                    json={
                        "model": model,
                        "temperature": 0,
                        "max_tokens": 16,
                        "messages": [{"role": "user", "content": "Reply with the single word: ok"}],
                    },
                )
            if res.is_success:
                return {"ok": True, "status": 200, "message": f"{active} model responded to a test call"}
            return {"ok": False, "status": res.status_code, "message": f"{active} returned {res.status_code}."}
        except httpx.TimeoutException:
            return {"ok": False, "status": 0, "message": "test call timed out"}
        except Exception:
            return {"ok": False, "status": 0, "message": "test call failed"}
    url = f"{GEMINI_BASE}{quote(model, safe='')}:generateContent"
    try:
        async with httpx.AsyncClient(timeout=timeout_seconds) as client:
            res = await client.post(
                url,
                headers={"Content-Type": "application/json", "x-goog-api-key": api_key},
                json={
                    "contents": [{"role": "user", "parts": [{"text": "Reply with the single word: ok"}]}],
                    "generationConfig": {"maxOutputTokens": 16, "temperature": 0},
                },
            )
        if res.is_success:
            return {"ok": True, "status": 200, "message": "model responded to a test call"}
        reason = ""
        try:
            msg = ((res.json() or {}).get("error") or {}).get("message")
            if isinstance(msg, str):
                reason = msg[:160]
        except Exception:
            pass
        return {"ok": False, "status": res.status_code, "message": reason or f"Gemini returned {res.status_code}."}
    except httpx.TimeoutException:
        return {"ok": False, "status": 0, "message": "test call timed out"}
    except Exception:
        return {"ok": False, "status": 0, "message": "test call failed"}
