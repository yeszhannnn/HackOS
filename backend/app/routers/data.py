"""DATA router: overview, regions, problems/solutions read API, Data Lab, live pipeline (SSE).

All SQL is parameterised. Endpoints degrade gracefully (empty lists / 404) when tables are empty.
"""
from __future__ import annotations

import json
import math
import queue
import threading
import time
from datetime import datetime, timezone

from fastapi import APIRouter, Body, HTTPException
from fastapi.responses import StreamingResponse

from app.db import fetch_all, fetch_one, readiness

router = APIRouter(tags=["data"])

CORE_TABLES = ["air_hourly", "weather_hourly", "weather_forecast", "air_forecast", "river_daily", "observations",
               "regions", "buildings", "objects", "news", "nmu_events", "problems", "solutions", "cost_analogs"]

MONTHS_RU = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"]


def _iso(v) -> str | None:
    return v.isoformat() if hasattr(v, "isoformat") else (str(v) if v is not None else None)


def _safe(sql: str, params=None) -> list[dict]:
    try:
        return fetch_all(sql, params)
    except Exception:  # noqa: BLE001 — table may not exist yet
        return []


def _table_rows() -> dict[str, int]:
    out = {}
    for t in CORE_TABLES:
        r = _safe("SELECT count(*) AS n FROM core." + t)   # table names from a fixed allow-list
        out[t] = int(r[0]["n"]) if r else 0
    return out


# ───────────────────────────── overview
@router.get("/overview")
def overview() -> dict:
    database = readiness()
    if database != "ready":
        raise HTTPException(503, detail={"database": database})
    rows = _table_rows()
    src = _safe("SELECT count(*) AS n, max(last_fetched) AS last FROM core.sources")
    pm = _safe("""SELECT avg(pm25) AS pm, avg(CASE WHEN w.inversion THEN a.pm25 END) AS pm_inv,
                         avg(CASE WHEN NOT w.inversion THEN a.pm25 END) AS pm_noinv
                  FROM core.air_hourly a JOIN core.weather_hourly w USING (ts)
                  WHERE extract(month FROM a.ts) IN (11,12,1,2,3)""")
    headline = f"Собрано {sum(rows.values()):,} строк из {src[0]['n'] if src else 0} источников".replace(",", " ")
    if pm and pm[0]["pm_inv"] and pm[0]["pm_noinv"]:
        k = pm[0]["pm_inv"] / pm[0]["pm_noinv"]
        headline += f"; зимой при инверсии PM2.5 в {k:.1f} раза выше, чем без неё (CAMS + GFS)"
    return {"sources": int(src[0]["n"]) if src else 0, "rows": int(sum(rows.values())),
            "problems": rows.get("problems", 0),
            "last_update": _iso(src[0]["last"]) if src and src[0]["last"] else datetime.now(timezone.utc).isoformat(),
            "headline": headline}


# ───────────────────────────── regions
@router.get("/regions")
def regions() -> dict:
    """problem_index = mean of sign-adjusted z-scores of each region's latest regional indicators
    (sign: higher_is_worse → +z, else −z), min-max scaled to 0..100 across regions.
    Regions without any regional indicator get 0 (no data → no claim)."""
    regs = _safe("SELECT code, name_ru, name_kz, ST_AsGeoJSON(geom, 4) AS g FROM core.regions ORDER BY code")
    obs = _safe("""SELECT DISTINCT ON (o.indicator, o.geo_code) o.indicator, o.geo_code, o.value, i.higher_is_worse
                   FROM core.observations o JOIN core.indicators i ON i.code = o.indicator
                   WHERE o.geo_code LIKE 'KZ-%%' AND o.value IS NOT NULL
                   ORDER BY o.indicator, o.geo_code, o.period DESC""")
    by_ind: dict[str, dict[str, float]] = {}
    worse: dict[str, bool] = {}
    for r in obs:
        by_ind.setdefault(r["indicator"], {})[r["geo_code"]] = float(r["value"])
        worse[r["indicator"]] = bool(r["higher_is_worse"])
    raw: dict[str, list[float]] = {}
    for ind, vals in by_ind.items():
        if len(vals) < 3:
            continue
        xs = list(vals.values())
        mu = sum(xs) / len(xs)
        sd = math.sqrt(sum((x - mu) ** 2 for x in xs) / (len(xs) - 1)) or 1.0
        for code, v in vals.items():
            z = (v - mu) / sd
            raw.setdefault(code, []).append(z if worse[ind] else -z)
    score = {k: sum(v) / len(v) for k, v in raw.items()}
    lo, hi = (min(score.values()), max(score.values())) if score else (0, 1)
    feats = []
    for r in regs:
        s = score.get(r["code"])
        pi = round(100 * (s - lo) / (hi - lo), 1) if s is not None and hi > lo else 0.0
        feats.append({"type": "Feature", "geometry": json.loads(r["g"]) if r["g"] else None,
                      "properties": {"code": r["code"], "name_ru": r["name_ru"], "name_kz": r["name_kz"],
                                     "problem_index": pi,
                                     "indicators": {ind: vals.get(r["code"]) for ind, vals in by_ind.items()}}})
    return {"type": "FeatureCollection", "features": feats}


# ───────────────────────────── problems / solutions (payload filled by INSIGHTS)
def _card(r: dict) -> dict:
    p = r.get("payload") or {}
    loc = p.get("location") or ({"lon": r["lon"], "lat": r["lat"]} if r.get("lon") is not None else {"lon": 82.628, "lat": 49.948})
    card = {"slug": r["slug"], "title": r["title"], "domain": r["domain"], "severity": float(r["severity"]),
            "summary": r["summary"], "location": loc, "metrics": p.get("metrics", [])[:3],
            "detected_by": r.get("detected_by") or p.get("detected_by", ""), "sources": p.get("sources", [])}
    if p.get("zone"):
        card["zone"] = p["zone"]
    return card


_PROBLEM_SQL = """SELECT slug, city, title, domain, severity, summary, detected_by, payload,
                         ST_X(location) AS lon, ST_Y(location) AS lat FROM core.problems"""


@router.get("/problems")
def problems(city: str | None = None) -> list[dict]:
    if city:
        rows = _safe(_PROBLEM_SQL + " WHERE city = %s ORDER BY severity DESC", (city,))
    else:
        rows = _safe(_PROBLEM_SQL + " ORDER BY severity DESC")
    return [_card(r) for r in rows]


@router.get("/problems/{slug}")
def problem(slug: str) -> dict:
    rows = _safe(_PROBLEM_SQL + " WHERE slug = %s", (slug,))
    if not rows:
        raise HTTPException(404, "problem not found")
    r = rows[0]
    p = r.get("payload") or {}
    d = _card(r)
    sols = _safe("SELECT id, problem_slug, title, capex_kzt, payload FROM core.solutions WHERE problem_slug = %s", (slug,))
    d.update({"why": p.get("why", {"name": r["title"]}), "charts": p.get("charts", []),
              "receipt": p.get("receipt", {"data": d["sources"]}),
              "solutions": p.get("solutions") or [_sol_card(s) for s in sols], "scene": p.get("scene", [])})
    return d


def _sol_card(s: dict) -> dict:
    p = s.get("payload") or {}
    return {**p, "id": s["id"], "problem_slug": s["problem_slug"], "title": s["title"],
            "capex_kzt": float(s["capex_kzt"] if s["capex_kzt"] is not None else p.get("capex_kzt", 0)),
            "summary": p.get("summary", ""), "effect_text": p.get("effect_text", ""),
            "lenses": p.get("lenses", {"ecology": 0, "health": 0, "economy": 0, "society": 0, "risk": 0})}


@router.get("/solutions/{sid}")
def solution(sid: str) -> dict:
    rows = _safe("SELECT id, problem_slug, title, capex_kzt, payload FROM core.solutions WHERE id = %s", (sid,))
    if not rows:
        raise HTTPException(404, "solution not found")
    d = _sol_card(rows[0])
    for k, default in (("costs", []), ("timeline", []), ("risks", []), ("affected", []), ("before_after", []),
                       ("analogs", []), ("scene", []), ("receipt", {"data": []})):
        d.setdefault(k, default)
    return d


# ───────────────────────────── Data Lab
@router.get("/datalab/sources")
def datalab_sources() -> list[dict]:
    rows = _safe("SELECT id, name, kind, url, domain, license, rows, period, last_fetched, status, quality "
                 "FROM core.sources ORDER BY rows DESC NULLS LAST, id")
    return [{"id": r["id"], "name": r["name"], "kind": r["kind"], "url": r["url"], "domain": r["domain"],
             "rows": int(r["rows"] or 0), "period": r["period"], "last_fetched": _iso(r["last_fetched"]),
             "status": r["status"] or "ok", "quality": float(r["quality"] if r["quality"] is not None else 1.0),
             "license": r["license"]} for r in rows]


@router.get("/datalab/charts")
def datalab_charts() -> list[dict]:
    charts: list[dict] = []
    src = _safe("SELECT name, rows FROM core.sources WHERE rows > 0 ORDER BY rows DESC")
    if src:
        charts.append({"kind": "bar", "title": "Сколько строк собрано по источникам", "unit": "строк",
                       "x": [r["name"] for r in src],
                       "series": [{"name": "строк", "data": [int(r["rows"]) for r in src], "tone": "data"}],
                       "source": "core.sources"})
    pm = _safe("""SELECT to_char(date_trunc('month', ts), 'YYYY-MM') AS m, round(avg(pm25)::numeric, 1) AS v
                  FROM core.air_hourly GROUP BY 1 ORDER BY 1""")
    if pm:
        charts.append({"kind": "line", "title": "PM2.5 в Оскемене по месяцам", "subtitle": "среднее за месяц, модель CAMS",
                       "unit": "мкг/м³", "x": [r["m"] for r in pm],
                       "series": [{"name": "PM2.5", "data": [float(r["v"]) if r["v"] is not None else None for r in pm],
                                   "tone": "danger"}],
                       "source": "Open-Meteo Air Quality (CAMS)"})
    inv = _safe("""SELECT extract(month FROM ts)::int AS m, round(100 * avg(inversion::int)::numeric, 1) AS v
                   FROM core.weather_hourly WHERE inversion IS NOT NULL GROUP BY 1 ORDER BY 1""")
    if inv:
        charts.append({"kind": "bar", "title": "Как часто над городом «крышка» инверсии",
                       "subtitle": "доля часов, когда на 850 гПа (~1,45 км) теплее, чем у земли",
                       "unit": "% часов", "x": [MONTHS_RU[r["m"] - 1] for r in inv],
                       "series": [{"name": "инверсия", "data": [float(r["v"]) for r in inv], "tone": "warning"}],
                       "source": "GFS (Open-Meteo open data), 2023-11 → сейчас"})
    riv = _safe("""SELECT to_char(date_trunc('week', day), 'YYYY-MM-DD') AS w, river, round(avg(discharge)::numeric) AS q
                   FROM core.river_daily WHERE day >= (current_date - interval '3 years') AND river IN ('irtysh','ulba')
                   GROUP BY 1, 2 ORDER BY 1""")
    if riv:
        weeks = sorted({r["w"] for r in riv})
        ser = {}
        for r in riv:
            ser.setdefault(r["river"], {})[r["w"]] = float(r["q"])
        p95 = _safe("SELECT percentile_cont(0.95) WITHIN GROUP (ORDER BY discharge) AS p FROM core.river_daily WHERE river='ulba'")
        series = [{"name": "Иртыш", "data": [ser.get("irtysh", {}).get(w) for w in weeks], "tone": "data"},
                  {"name": "Ульба", "data": [ser.get("ulba", {}).get(w) for w in weeks], "tone": "ai"}]
        if p95 and p95[0]["p"]:
            series.append({"name": "Ульба: порог паводка (p95 с 1997)", "data": [round(float(p95[0]["p"]))] * len(weeks),
                           "tone": "danger"})
        charts.append({"kind": "area", "title": "Расход воды в реках, м³/с",
                       "subtitle": "паводковый сезон: апрель–июнь (пики Ульбы); включает прогноз GloFAS",
                       "unit": "м³/с", "x": weeks, "series": series, "source": "GloFAS v4 (Open-Meteo Flood API)"})
    news = _safe("SELECT topic, count(*) AS n FROM core.news WHERE topic IS NOT NULL GROUP BY 1 ORDER BY 2 DESC")
    if news:
        charts.append({"kind": "bar", "title": "О чём пишут новости про Оскемен", "unit": "новостей",
                       "x": [r["topic"] for r in news],
                       "series": [{"name": "новостей", "data": [int(r["n"]) for r in news], "tone": "neutral"}],
                       "source": "core.news"})
    return charts


# ───────────────────────────── live pipeline (SSE)
DEMO_SOURCES = ["open_meteo_air", "open_meteo_weather", "open_meteo_forecast", "open_meteo_flood"]


def _ev(stage: str, message: str, rows: int | None = None, source: str | None = None) -> str:
    e = {"ts": datetime.now(timezone.utc).isoformat(timespec="seconds"), "stage": stage, "message": message}
    if source:
        e["source"] = source
    if rows is not None:
        e["rows"] = int(rows)
    return "data: " + json.dumps(e, ensure_ascii=False) + "\n\n"


@router.post("/pipeline/run")
def pipeline_run(body: dict | None = Body(default=None)) -> StreamingResponse:
    from app.etl.base import Ctx
    from app.etl.registry import all_parts
    from app.etl.run_all import run

    source = (body or {}).get("source")
    parts = all_parts()
    if source and source not in parts:
        raise HTTPException(400, f"unknown source; known: {sorted(parts)}")
    targets = [source] if source else [s for s in DEMO_SOURCES if s in parts]
    q: queue.Queue = queue.Queue()

    def emit(stage, message, rows=None, source=None):
        q.put(_ev(stage if stage in ("fetch", "parse", "clean", "load", "analyze", "done", "error") else "parse",
                  message, rows, source))

    def worker():
        total = 0
        try:
            for sid in targets:
                res = run(sid, recent=True, ctx=Ctx(emit=emit))
                total += res.get(sid) or 0
            emit("analyze", "пересчёт сводки по базе", rows=sum(_table_rows().values()))
            emit("done", f"готово: обработано {total} строк", rows=total)
        except Exception as e:  # noqa: BLE001
            emit("error", f"{type(e).__name__}: {str(e)[:200]}")
        finally:
            q.put(None)

    threading.Thread(target=worker, daemon=True).start()

    def stream():
        yield _ev("fetch", f"старт: {', '.join(targets)} (последние 7 дней, upsert)")
        deadline = time.time() + 58
        while True:
            try:
                item = q.get(timeout=max(0.1, deadline - time.time()))
            except queue.Empty:
                yield _ev("done", "время демо вышло — загрузка продолжается в фоне")
                return
            if item is None:
                return
            yield item

    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
