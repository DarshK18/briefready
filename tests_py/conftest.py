"""Pytest fixtures isolating SQLite and Qdrant in a temporary directory per test."""

from __future__ import annotations

import os
from pathlib import Path

import pytest

# Fast deterministic MiniLM fallback in unit tests unless MINILM_LIVE=1 is set.
os.environ.setdefault("MINILM_OFFLINE_FALLBACK", "1")


@pytest.fixture()
def isolated_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    data_dir = tmp_path / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setenv("DATA_DIR", str(data_dir))
    monkeypatch.setenv("DATABASE_PATH", str(data_dir / "test.db"))
    monkeypatch.setenv("QDRANT_PATH", str(data_dir / "qdrant"))
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("MISTRAL_API_KEY", "")
    monkeypatch.setenv("GROQ_API_KEY", "")
    monkeypatch.setenv("ADMIN_EMAIL", "admin@test.local")
    monkeypatch.setenv("ADMIN_PASSWORD", "AdminPass#2026")
    monkeypatch.setenv("SESSION_SECRET", "test-secret-pepper")

    from backend.db import reset_connection
    from backend.embeddings import reset_qdrant

    reset_connection(data_dir / "test.db")
    reset_qdrant()
    yield data_dir
    reset_qdrant()
    reset_connection()
