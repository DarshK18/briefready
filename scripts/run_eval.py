"""Run live Gemini semantic meaning check and 30-request evaluation (T1, T2) using .env settings."""

from __future__ import annotations

import asyncio
import json
import os
import sys
import tempfile
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from dotenv import load_dotenv  # noqa: E402

load_dotenv(ROOT / ".env")
os.environ.setdefault("HF_HOME", str(ROOT / "data" / "hf_cache"))

from backend.analyzer import run_analysis  # noqa: E402
from backend.config import ENV  # noqa: E402
from backend.db import get_connection, reset_connection, save_config  # noqa: E402
from backend.embeddings import preload_embedder, reset_qdrant  # noqa: E402
from backend.eval_service import score_request  # noqa: E402
from backend.security import create_guest_session  # noqa: E402


SEMANTIC_TEST_MSG = (
    "Photo upload for before and after work. "
    "I will provide the clinic images myself. "
    "Payments by card and UPI. "
    "My brother will write the cake descriptions."
)


async def main() -> int:
    if not ENV.gemini_api_key:
        print("ERROR: GEMINI_API_KEY is not set in .env")
        return 1

    mode = preload_embedder()
    print(f"MiniLM mode: {mode} (model={ENV.minilm_model})")
    print(f"Gemini model: {ENV.gemini_model}")

    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        os.environ["DATABASE_PATH"] = str(tmp_path / "eval.db")
        os.environ["QDRANT_PATH"] = str(tmp_path / "qdrant")
        reset_connection(tmp_path / "eval.db")
        reset_qdrant()
        get_connection(tmp_path / "eval.db")

        # Raise daily quota inside isolated eval DB so all 30 requests finish cleanly
        from backend.config import default_config

        cfg = default_config()
        cfg["daily_quota"] = 200
        cfg["gemini"]["model"] = ENV.gemini_model
        save_config(cfg, None, "eval", "config.eval")

        _sess, user, _tok = create_guest_session("127.0.0.1")

        print("\n--- 1. BUG FIX: SEMANTIC MEANING TEST ---")
        sem_res = await run_analysis(
            user=user,
            text=SEMANTIC_TEST_MSG,
            channel="WhatsApp",
            consent=True,
        )
        sem_a = sem_res["analysis"]
        print(f"ai_status={sem_a['ai_status']} counts={sem_a['counts']}")
        for item in sem_a["items"]:
            print(
                f"  [{item['status']}] kind={item.get('kind')} actor={item.get('actor')} "
                f"quote={item.get('quote')!r} | {item['statement']}"
            )

        print("\n--- 2. T2: 30-REQUEST EVALUATION SET ---")
        eval_file = json.loads((ROOT / "eval" / "requests.json").read_text(encoding="utf-8"))
        requests = eval_file["requests"]
        rows = []

        for idx, entry in enumerate(requests, start=1):
            t0 = time.time()
            res = await run_analysis(
                user=user,
                text=entry["text"],
                channel="Email",
                consent=True,
            )
            analysis = res["analysis"]
            sc = score_request(analysis, entry["expected"])
            elapsed = round(time.time() - t0, 1)
            row = {
                "id": entry["id"],
                "ai_status": analysis["ai_status"],
                "precision": round(sc["precision"], 4),
                "recall": round(sc["recall"], 4),
                "f1": round(sc["f1"], 4),
                "unclear_recall": round(sc["unclearRecall"], 4),
                "missing_recall": round(sc["missingRecall"], 4),
                "unverified_confirmed": sc["unverified"],
                "agreement": round(sc["agreement"], 4),
                "counts": sc["counts"],
                "seconds": elapsed,
            }
            rows.append(row)
            print(
                f"[{idx:02d}/{len(requests)}] {entry['id']} "
                f"ai={analysis['ai_status']} F1={row['f1']:.2f} "
                f"unclear={row['unclear_recall']:.2f} missing={row['missing_recall']:.2f} "
                f"agree={row['agreement']*100:.1f}% unverified={row['unverified_confirmed']} ({elapsed}s)"
            )
            # Gentle pacing for free-tier RPM limits
            await asyncio.sleep(1.5)

        n = len(rows)
        mean_f1 = sum(r["f1"] for r in rows) / n
        mean_unclear = sum(r["unclear_recall"] for r in rows) / n
        mean_missing = sum(r["missing_recall"] for r in rows) / n
        agreement = (mean_f1 + mean_unclear) / 2.0
        total_unverified = sum(r["unverified_confirmed"] for r in rows)

        summary = {
            "model": ENV.gemini_model,
            "minilm_mode": mode,
            "count": n,
            "mean_confirmed_f1": round(mean_f1, 4),
            "mean_unclear_recall": round(mean_unclear, 4),
            "mean_missing_recall": round(mean_missing, 4),
            "agreement": round(agreement, 4),
            "pass_85pct": agreement >= 0.85,
            "total_unverified_confirmed": total_unverified,
            "rows": rows,
        }
        out_path = ROOT / "data" / "eval_report.json"
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
        print(
            f"\nSUMMARY: count={n} confirmed_F1={mean_f1*100:.1f}% "
            f"unclear_recall={mean_unclear*100:.1f}% missing_recall={mean_missing*100:.1f}% "
            f"agreement={agreement*100:.1f}% unverified={total_unverified} -> "
            f"{'PASS' if agreement >= 0.85 else 'NEEDS_TUNING'}"
        )
        print(f"Report saved to {out_path}")
        reset_qdrant()
        reset_connection()
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
