"""Run parsers: fetch → parse → clean → load.

    python -m app.etl.run_all                     # every source, full history
    python -m app.etl.run_all --source open_meteo_air
    python -m app.etl.run_all --offline           # skip network, load from snapshot
    python -m app.etl.run_all --recent            # demo window (last days only), merged into snapshot
"""
from __future__ import annotations

import argparse
import traceback

from app.config import settings
from app.etl.base import Ctx, connect, finish_run, register_source, start_run, update_source
from app.etl.registry import all_parts, all_sources


def run(source: str | None = None, offline: bool = False, recent: bool = False, ctx: Ctx | None = None) -> dict:
    ctx = ctx or Ctx()
    ctx.offline = offline or settings.offline
    ctx.recent = recent
    parts = all_parts()
    if source and source not in parts:
        raise SystemExit(f"unknown source {source}; known: {', '.join(parts)}")
    targets = [source] if source else list(parts)
    result = {}
    with connect() as c:
        for s in all_sources():
            register_source(c, s)
        for sid in targets:
            _, fetch, load = parts[sid]
            run_id = start_run(c, sid)
            start_log = len(ctx.log)
            status = "ok"
            try:
                if not ctx.offline:
                    try:
                        ctx.say("fetch", "fetching from network", source=sid)
                        fetch(ctx)
                    except Exception as e:  # network down → replay snapshot
                        ctx.say("error", f"live fetch failed ({str(e)[:160]}); replaying offline snapshot", source=sid)
                        ctx.offline = True
                        status = "offline_snapshot"
                with c.transaction():
                    rows = load(c, ctx)
                if status == "offline_snapshot":
                    c.execute("UPDATE core.sources SET status='offline_snapshot' WHERE id=%s", (sid,))
                    ctx.offline = offline or settings.offline
                result[sid] = rows
                finish_run(c, run_id, rows or 0, status, "\n".join(ctx.log[start_log:]))
            except Exception as e:
                traceback.print_exc()
                ctx.say("error", f"{type(e).__name__}: {str(e)[:200]}", source=sid)
                c.execute("UPDATE core.sources SET status='error' WHERE id=%s", (sid,))
                finish_run(c, run_id, 0, "error", "\n".join(ctx.log[start_log:]) + "\n" + traceback.format_exc())
                result[sid] = None
    return result


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--source")
    ap.add_argument("--offline", action="store_true")
    ap.add_argument("--recent", action="store_true")
    a = ap.parse_args()
    res = run(a.source, a.offline, a.recent)
    for k, v in res.items():
        print(f"{k:28} {v}")


if __name__ == "__main__":
    main()
