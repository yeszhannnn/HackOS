"""Build all insights end-to-end (re-runnable):

    python -m app.insights.build            # registry + analogs + regional stats + problems/solutions → DB + snapshot
    python -m app.insights.build --offline  # load registry/analogs/insights from snapshot JSON only (no models)

Writes core.objects, core.cost_analogs, core.indicators/observations (regional 2024), core.problems, core.solutions,
core.meta('headline'), and backend/data/snapshot/{registry,cost_analogs,insights}.json.
"""
from __future__ import annotations

import argparse
import importlib
import json
import time
import traceback

from app.insights import analogs, regional, registry
from app.insights import kit as K
from app.insights.common import connect, read_json, write_json
from app.insights.schemas import validate_problem, validate_solution

PROBLEM_MODULES = ["app.insights.p_air:build", "app.insights.p_city:build_energy", "app.insights.p_city:build_flood",
                   "app.insights.p_city:build_transport", "app.insights.p_city:build_metals",
                   "app.insights.p_city:build_schools", "app.insights.p_city:build_health",
                   "app.insights.p_city:build_demography"]

META_SQL = "CREATE TABLE IF NOT EXISTS core.meta (key text PRIMARY KEY, value text, updated_at timestamptz DEFAULT now())"


def write_db(problems: list[dict], solutions: list[dict], headline: str) -> None:
    with connect() as c:
        c.execute(META_SQL)
        c.execute("DELETE FROM core.solutions")
        c.execute("DELETE FROM core.problems")
        for p in problems:
            zone = p.get("zone")
            zone_wkt = None
            if zone and len(zone) >= 4:
                ring = list(zone) + ([zone[0]] if zone[0] != zone[-1] else [])
                zone_wkt = "POLYGON((" + ",".join(f"{x} {y}" for x, y in ring) + "))"
            c.execute("""INSERT INTO core.problems(slug,city,title,domain,severity,summary,location,zone,detected_by,payload,updated_at)
                         VALUES (%s,'oskemen',%s,%s,%s,%s,ST_SetSRID(ST_MakePoint(%s,%s),4326),
                                 CASE WHEN %s::text IS NULL THEN NULL ELSE ST_MakeValid(ST_GeomFromText(%s,4326)) END,%s,%s::jsonb,now())""",
                      (p["slug"], p["title"], p["domain"], p["severity"], p["summary"], p["location"]["lon"], p["location"]["lat"],
                       zone_wkt, zone_wkt, p["detected_by"], json.dumps(p, ensure_ascii=False)))
        for s in solutions:
            c.execute("INSERT INTO core.solutions(id,problem_slug,title,capex_kzt,payload) VALUES (%s,%s,%s,%s,%s::jsonb)",
                      (s["id"], s["problem_slug"], s["title"], s["capex_kzt"], json.dumps(s, ensure_ascii=False)))
        c.execute("""INSERT INTO core.meta(key,value,updated_at) VALUES ('headline',%s,now())
                     ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()""", (headline,))
        c.execute("GRANT SELECT ON core.meta TO qala_reader")


def headline_of(problems: list[dict]) -> str:
    top = sorted(problems, key=lambda p: -p["severity"])[:3]
    return (f"Найдено {len(problems)} проблем Оскемена в {len({p['domain'] for p in problems})} сферах; самые острые: "
            + ", ".join(f"{p['title'].lower()} ({p['severity']:.0f}/100)" for p in top))


def build_all(only: list[str] | None = None) -> dict:
    problems, solutions, errors = [], [], []
    for name in PROBLEM_MODULES:
        if only and not any(o in name for o in only):
            continue
        t0 = time.time()
        try:
            mname, fn = name.split(":")
            mod = importlib.import_module(mname)
            p, sols = getattr(mod, fn)()
            for s in sols:
                for c in s.get("costs", []):
                    c.pop("_analog_id", None)
            dets = [K.detail(s) for s in sols]
            validate_problem(p)
            for d in dets:
                validate_solution(d)
            problems.append(json.loads(json.dumps(p, ensure_ascii=False, default=str)))
            solutions.extend(dets)
            print(f"  ✓ {p['slug']:<12} severity {p['severity']:5.1f}  {len(sols)} solutions  ({time.time() - t0:.1f}s)")
        except Exception as e:  # noqa: BLE001 — one broken problem must not kill the others
            errors.append(f"{name}: {type(e).__name__}: {e}")
            traceback.print_exc()
    return {"problems": problems, "solutions": solutions, "errors": errors}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", action="store_true", help="load snapshot JSON into DB, do not recompute")
    ap.add_argument("--only", nargs="*", help="substrings of module:function, e.g. p_air flood")
    a = ap.parse_args()
    if a.offline:
        load_snapshot()
        return
    registry.snapshot()
    print("objects:", registry.load())
    write_json("cost_analogs.json", analogs.ANALOGS)
    print("cost analogs:", analogs.load())
    print("regional observations:", regional.load())
    res = build_all(a.only)
    if a.only:  # merge with existing snapshot so a partial rebuild keeps the other problems
        old = read_json("insights.json") or {}
        keep = {p["slug"] for p in res["problems"]}
        res["problems"] = [p for p in old.get("problems", []) if p["slug"] not in keep] + res["problems"]
        res["solutions"] = [s for s in old.get("solutions", []) if s["problem_slug"] not in keep] + res["solutions"]
    res["problems"].sort(key=lambda p: -p["severity"])
    head = headline_of(res["problems"]) if res["problems"] else ""
    write_db(res["problems"], res["solutions"], head)
    write_json("insights.json", {"headline": head, "problems": res["problems"], "solutions": res["solutions"],
                                 "built_at": time.strftime("%Y-%m-%dT%H:%M:%S")})
    print(f"problems {len(res['problems'])}, solutions {len(res['solutions'])}; headline: {head}")
    if res["errors"]:
        print("ERRORS:\n  " + "\n  ".join(res["errors"]))


def load_snapshot() -> dict:
    """Offline loader (also called from app.etl.load_snapshot): snapshot JSON → DB, zero internet, no models."""
    out = {}
    out["objects"] = registry.load_from_snapshot()
    snap_a = read_json("cost_analogs.json")
    if snap_a:
        analogs.ANALOGS[:] = snap_a
    out["cost_analogs"] = analogs.load()
    out["regional"] = regional.load()
    ins = read_json("insights.json") or {}
    if ins.get("problems"):
        write_db(ins["problems"], ins["solutions"], ins.get("headline", ""))
    out["problems"] = len(ins.get("problems", []))
    out["solutions"] = len(ins.get("solutions", []))
    print("insights snapshot loaded:", out)
    return out


if __name__ == "__main__":
    main()
