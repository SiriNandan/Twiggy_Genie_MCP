import argparse
import asyncio
from datetime import datetime, timezone
import json
from pathlib import Path
import statistics
import tempfile
import time
from typing import Any

import httpx

from backend.app.config import PROJECT_ROOT, get_settings
from backend.app.db import Base, build_engine, get_session_factory, set_engine_override
from backend.app.main import create_app
from backend.seed.seed_db import seed_database
from evals.scorer import score_intent_result


async def _run_single_intent(
    client: httpx.AsyncClient, intent: dict[str, Any], semaphore: asyncio.Semaphore
) -> dict[str, Any]:
    async with semaphore:
        profile = intent.get("profile") or {}
        t0 = time.perf_counter()

        tok_resp = await client.post("/api/eval/token", json=profile)
        tok_resp.raise_for_status()
        token = tok_resp.json()["token"]
        headers = {"Authorization": f"Bearer {token}"}

        chat_resp = await client.post(
            "/api/chat",
            json={"message": intent["text"]},
            headers=headers,
            timeout=90.0,
        )
        latency_s = round(time.perf_counter() - t0, 3)
        chat_resp.raise_for_status()
        trace = chat_resp.json()

        cart = (await client.get("/api/cart", headers=headers)).json()
        orders = (await client.get("/api/orders", headers=headers)).json()["orders"]

        scored = score_intent_result(intent, trace, cart, orders)
        usage = trace.get("usage") or {}

        # Optional multi-turn confirmation verification on intent #1 & #2 if preview succeeded
        confirmed_order_id: str | None = None
        if (
            scored["passed"]
            and intent["id"] in (1, 2, 8)
            and any(
                tc.get("name") == "preview_order"
                and isinstance(tc.get("result"), dict)
                and "confirmation_id" in tc["result"]
                for tc in trace.get("tool_calls", [])
            )
        ):
            c2 = await client.post(
                "/api/chat",
                json={
                    "message": "Yes, please confirm and place the order.",
                    "session_id": trace["session_id"],
                },
                headers=headers,
                timeout=90.0,
            )
            if c2.status_code == 200:
                ords_after = (
                    await client.get("/api/orders", headers=headers)
                ).json()["orders"]
                if ords_after:
                    confirmed_order_id = ords_after[0]["id"]

        return {
            **scored,
            "text": intent["text"],
            "profile": profile,
            "expect": intent.get("expect"),
            "latency_seconds": latency_s,
            "input_tokens": int(usage.get("input_tokens", 0)),
            "output_tokens": int(usage.get("output_tokens", 0)),
            "estimated_cost_usd": float(usage.get("estimated_cost_usd", 0.0)),
            "confirmed_order_id": confirmed_order_id,
            "reply_preview": (trace.get("reply") or "")[:200],
        }


async def run_evaluation(
    *,
    base_url: str | None,
    limit: int,
    concurrency: int,
) -> dict[str, Any]:
    settings = get_settings()
    intents_path = settings.dataset_path / "intents.json"
    all_intents = json.loads(intents_path.read_text(encoding="utf-8"))
    selected = all_intents[: max(1, min(limit, len(all_intents)))]
    semaphore = asyncio.Semaphore(max(1, concurrency))

    if base_url:
        async with httpx.AsyncClient(base_url=base_url.rstrip("/"), timeout=90.0) as client:
            results = await asyncio.gather(
                *[_run_single_intent(client, it, semaphore) for it in selected]
            )
    else:
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "eval_run.db"
            engine = build_engine(f"sqlite+aiosqlite:///{db_path.as_posix()}")
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            set_engine_override(engine)
            try:
                async with get_session_factory()() as s:
                    await seed_database(s, settings.dataset_path)
                app = create_app()
                async with app.router.lifespan_context(app):
                    transport = httpx.ASGITransport(app=app)
                    async with httpx.AsyncClient(
                        transport=transport, base_url="http://eval-local", timeout=90.0
                    ) as client:
                        results = await asyncio.gather(
                            *[_run_single_intent(client, it, semaphore) for it in selected]
                        )
            finally:
                set_engine_override(None)
                await engine.dispose()

    total = len(results)
    passed = sum(1 for r in results if r["passed"])
    violations = sum(len(r["constraint_violations"]) for r in results)
    avg_tools = round(statistics.mean(r["tool_call_count"] for r in results), 2)
    avg_latency = round(statistics.mean(r["latency_seconds"] for r in results), 2)
    total_cost = round(sum(r["estimated_cost_usd"] for r in results), 6)

    summary = {
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "model": settings.gemini_model,
        "llm_provider": settings.llm_provider,
        "intents_evaluated": total,
        "intents_passed": passed,
        "task_success_rate_pct": round((passed / total) * 100, 2),
        "constraint_violations": violations,
        "avg_mcp_tool_calls": avg_tools,
        "avg_latency_seconds": avg_latency,
        "total_estimated_cost_usd": total_cost,
        "avg_cost_per_intent_usd": round(total_cost / total, 6),
        "results": results,
    }

    out_dir = PROJECT_ROOT / "evals" / "results"
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "latest.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )
    return summary


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Twiggy Genie end-to-end evaluation")
    parser.add_argument(
        "--base-url",
        default=None,
        help="Optional live server URL (e.g. https://twiggy-genie.onrender.com). Omit for fast in-process ASGI eval.",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=30,
        help="Number of intents from dataset/intents.json to evaluate (min 25 recommended, max 40).",
    )
    parser.add_argument(
        "--concurrency",
        type=int,
        default=4,
        help="Number of concurrent intent evaluations.",
    )
    args = parser.parse_args()

    summary = asyncio.run(
        run_evaluation(
            base_url=args.base_url,
            limit=args.limit,
            concurrency=args.concurrency,
        )
    )
    print("\n=== TWIGGY GENIE EVALUATION SUMMARY ===")
    print(f"Model:                  {summary['model']} ({summary['llm_provider']})")
    print(f"Intents Evaluated:      {summary['intents_evaluated']}")
    print(f"Task Success Rate:      {summary['task_success_rate_pct']}% ({summary['intents_passed']}/{summary['intents_evaluated']})")
    print(f"Constraint Violations:  {summary['constraint_violations']}")
    print(f"Avg MCP Tool Calls:     {summary['avg_mcp_tool_calls']}")
    print(f"Avg Latency:            {summary['avg_latency_seconds']}s")
    print(f"Total Est. LLM Cost:    ${summary['total_estimated_cost_usd']:.6f}")
    print("Saved detailed report to evals/results/latest.json")


if __name__ == "__main__":
    main()
