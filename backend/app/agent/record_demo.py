"""Record real successful agent streams for the showcase prompts into data/snapshot/agent_cache/*.jsonl.

    cd backend && .venv/bin/python -m app.agent.record_demo            # all prompts
    cd backend && .venv/bin/python -m app.agent.record_demo why_smog   # just some ids

A stream is saved only if it finished with a receipt, text and no error event.
"""
from __future__ import annotations

import asyncio
import datetime as dt
import json
import sys
import time

from app.agent import cache
from app.agent.runner import run_agent
from app.config import settings


async def record(entry: cache.CacheEntry, attempts: int = 2) -> bool:
    for attempt in range(1, attempts + 1):
        t0 = time.monotonic()
        rows: list[dict] = []
        try:
            async for ev in run_agent([{"role": "user", "content": entry.prompt}]):
                rows.append({"t": int((time.monotonic() - t0) * 1000), "event": ev})
        except Exception as e:  # noqa: BLE001
            print(f"  [{entry.id}] attempt {attempt}: failed: {e}")
            continue
        types = [r["event"]["type"] for r in rows]
        text = "".join(r["event"].get("delta", "") for r in rows if r["event"]["type"] == "text")
        ok = "receipt" in types and text.strip() and "error" not in types and ("scene" in types or "chart" in types)
        print(f"  [{entry.id}] attempt {attempt}: {len(rows)} events, {rows[-1]['t'] if rows else 0} ms, "
              f"scene={types.count('scene')} chart={types.count('chart')} metrics={types.count('metrics')} "
              f"receipt={'receipt' in types} errors={types.count('error')}  → {'OK' if ok else 'rejected'}")
        if ok:
            cache.CACHE_DIR.mkdir(parents=True, exist_ok=True)
            with entry.path.open("w", encoding="utf-8") as f:
                meta = {"prompt": entry.prompt, "model": settings.openai_model,
                        "recorded_at": dt.datetime.now().isoformat(timespec="seconds"), "events": len(rows)}
                f.write(json.dumps({"meta": meta}, ensure_ascii=False) + "\n")
                for r in rows:
                    f.write(json.dumps(r, ensure_ascii=False, default=str) + "\n")
            print(f"     text: {text[:200]}")
            return True
    return False


async def main(ids: list[str]) -> None:
    entries = [e for e in cache.SHOWCASE if not ids or e.id in ids]
    results = {}
    for e in entries:
        print(f"→ {e.id}: {e.prompt}")
        results[e.id] = await record(e)
    print("\nsummary:", json.dumps(results, ensure_ascii=False))


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1:]))
