"""Agent tools: function-calling definitions + Python implementations.

Every tool returns a ToolOutcome:
  for_model — compact JSON the LLM sees (big arrays are summarised)
  events    — AgentEvents emitted to the UI right away (scene / chart / metrics)
  summary   — one short Russian line for the tool chip in the chat

Rules: all numbers come from the DB (read-only role) or from the analytics models
(app.analytics.*, imported lazily — if a module is not ready the tool says so, it never invents).
"""
from __future__ import annotations

import dataclasses
import datetime as dt
import decimal
import importlib
import inspect
import json
import logging
import math
import re
from dataclasses import dataclass, field
from typing import Any, Callable

from pydantic import ValidationError

from app.agent import schemas as S
from app.agent.db import ro_fetch
from app.agent.guard import SQLGuardError, guard_sql

log = logging.getLogger("qala.agent.tools")

MAX_CHARTS_PER_ANSWER = 4


# ───────────────────────── context & outcome
@dataclass
class ToolContext:
    user_text: str = ""
    sources: dict[str, dict] = field(default_factory=dict)  # id → SourceRef
    numbers: set[float] = field(default_factory=set)  # every number any tool returned (+ user's numbers)
    tool_receipt: dict | None = None  # receipt returned by a model (fallback if the LLM forgets final_receipt)
    receipt: dict | None = None
    suggestions: list[str] = field(default_factory=list)
    charts_emitted: int = 0
    scene_emitted: list[dict] = field(default_factory=list)

    def add_numbers(self, obj: Any) -> None:
        for n in _iter_numbers(obj):
            self.numbers.add(n)

    def add_sources(self, refs: list[dict] | None) -> None:
        for r in refs or []:
            if isinstance(r, dict) and r.get("id"):
                self.sources.setdefault(str(r["id"]), {k: v for k, v in r.items() if v is not None})

    def number_known(self, v: float) -> bool:
        if not isinstance(v, (int, float)) or math.isnan(v):
            return True
        if abs(v) < 1e-9 or v in (1, 100):
            return True
        nums = list(self.numbers)
        for cand in (v, v / 100, v * 100, -v, v * 1000, v / 1000, v * 1e6, v / 1e6, v * 1e9, v / 1e9):
            for n in nums:
                if abs(cand - n) <= max(abs(n) * 0.025, 0.051 if abs(n) >= 2 else 0.0):
                    return True
        return False


@dataclass
class ToolOutcome:
    for_model: Any
    summary: str
    events: list[dict] = field(default_factory=list)
    ok: bool = True


def _err(msg: str, summary: str | None = None) -> ToolOutcome:
    return ToolOutcome({"error": msg}, summary or msg, ok=False)


# ───────────────────────── JSON helpers
def jsonable(obj: Any) -> Any:
    """Convert pydantic models / dataclasses / numpy / dates / decimals into plain JSON values."""
    if obj is None or isinstance(obj, (bool, str, int)):
        return obj
    if isinstance(obj, float):
        return None if (math.isnan(obj) or math.isinf(obj)) else obj
    if isinstance(obj, decimal.Decimal):
        return float(obj)
    if isinstance(obj, (dt.datetime, dt.date)):
        return obj.isoformat()
    if hasattr(obj, "model_dump"):
        return jsonable(obj.model_dump(exclude_none=True))
    if dataclasses.is_dataclass(obj) and not isinstance(obj, type):
        return jsonable(dataclasses.asdict(obj))
    if isinstance(obj, dict):
        return {str(k): jsonable(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple, set)):
        return [jsonable(v) for v in obj]
    if hasattr(obj, "tolist"):  # numpy
        return jsonable(obj.tolist())
    if hasattr(obj, "item"):
        return jsonable(obj.item())
    return str(obj)


def _iter_numbers(obj: Any, depth: int = 0):
    if depth > 12:
        return
    if isinstance(obj, bool):
        return
    if isinstance(obj, (int, float)):
        if not (isinstance(obj, float) and (math.isnan(obj) or math.isinf(obj))):
            yield float(obj)
    elif isinstance(obj, str):
        for m in re.finditer(r"-?\d+(?:[.,]\d+)?", obj.replace(" ", "").replace(" ", "")):
            try:
                yield float(m.group(0).replace(",", "."))
            except ValueError:
                pass
    elif isinstance(obj, dict):
        for v in obj.values():
            yield from _iter_numbers(v, depth + 1)
    elif isinstance(obj, (list, tuple)):
        for v in obj[:5000]:
            yield from _iter_numbers(v, depth + 1)


def compact(obj: Any, max_list: int = 24, max_str: int = 600, depth: int = 0) -> Any:
    """Shrink a tool result for the LLM: long numeric lists → stats + a few samples."""
    if depth > 8:
        return "…"
    if isinstance(obj, str):
        return obj if len(obj) <= max_str else obj[:max_str] + "…"
    if isinstance(obj, float):
        return round(obj, 4)
    if isinstance(obj, dict):
        return {k: compact(v, max_list, max_str, depth + 1) for k, v in obj.items()}
    if isinstance(obj, list):
        if len(obj) > max_list:
            nums = [x for x in obj if isinstance(x, (int, float)) and not isinstance(x, bool)]
            if len(nums) == len(obj):
                return {"n": len(nums), "min": round(min(nums), 4), "max": round(max(nums), 4),
                        "mean": round(sum(nums) / len(nums), 4), "first": nums[:3], "last": nums[-3:]}
            return [compact(v, max_list, max_str, depth + 1) for v in obj[:max_list]] + [f"…(+{len(obj) - max_list})"]
        return [compact(v, max_list, max_str, depth + 1) for v in obj]
    return obj


def _call_model(module: str, names: tuple[str, ...], *args, **kwargs) -> Any:
    """Import app.analytics.<module> lazily and call the first available function name."""
    try:
        mod = importlib.import_module(module)
    except ImportError as e:
        raise ModuleNotReady(f"{module} is not ready yet ({e.name or e})") from e
    for n in names:
        fn = getattr(mod, n, None)
        if callable(fn):
            sig = inspect.signature(fn)
            accepted = {k: v for k, v in kwargs.items() if k in sig.parameters or any(
                p.kind == p.VAR_KEYWORD for p in sig.parameters.values())}
            return fn(*args, **accepted)
    raise ModuleNotReady(f"{module}.{names[0]} is not ready yet")


class ModuleNotReady(RuntimeError):
    pass


def _visuals_from(result: Any, ctx: ToolContext, *, max_charts: int = 2, scene: bool = True,
                  metrics: bool = True) -> list[dict]:
    """Pull standard visual payloads (scene / charts / metrics / receipt) out of a model result."""
    ev: list[dict] = []
    if not isinstance(result, dict):
        return ev
    if scene and isinstance(result.get("scene"), list) and result["scene"]:
        ok, _ = S.validate_scene_actions(result["scene"])
        if ok:
            ev.append({"type": "scene", "actions": ok})
            ctx.scene_emitted.extend(ok)
    charts = result.get("charts") or ([result["chart"]] if isinstance(result.get("chart"), dict) else [])
    for c in charts[:max_charts]:
        if ctx.charts_emitted >= MAX_CHARTS_PER_ANSWER:
            break
        try:
            spec = S.ChartSpec.model_validate(c).model_dump(exclude_none=True)
            ev.append({"type": "chart", "spec": spec})
            ctx.charts_emitted += 1
        except ValidationError:
            pass
    if metrics and isinstance(result.get("metrics"), list) and result["metrics"]:
        items = []
        for m in result["metrics"][:6]:
            try:
                items.append(S.Metric.model_validate(m).model_dump(exclude_none=True))
            except ValidationError:
                pass
        if items:
            ev.append({"type": "metrics", "items": items})
    rec = result.get("receipt")
    if isinstance(rec, dict):
        ctx.tool_receipt = rec
        ctx.add_sources(rec.get("data"))
    return ev


def _model_view(result: Any) -> Any:
    """What the LLM sees of an analytics result: charts reduced to title + series stats."""
    if not isinstance(result, dict):
        return compact(result)
    out = {}
    for k, v in result.items():
        if k in ("charts",) and isinstance(v, list):
            out[k] = [{"title": c.get("title"), "kind": c.get("kind"), "unit": c.get("unit"),
                       "x": compact(c.get("x"), 12), "series": compact(c.get("series"), 12),
                       "value": c.get("value")} for c in v if isinstance(c, dict)]
        elif k == "scene":
            out[k] = f"{len(v) if isinstance(v, list) else 0} actions (already shown on the map)"
        else:
            out[k] = compact(v)
    return out


# ───────────────────────── sources lookup
def _sources_for(ids: list[str]) -> list[dict]:
    ids = [i for i in {str(i) for i in ids if i}]
    if not ids:
        return []
    try:
        rows = ro_fetch("SELECT id, name, url, period, rows FROM core.sources WHERE id = ANY(%s)", (ids,))
        found = {r["id"]: {k: v for k, v in jsonable(r).items() if v is not None} for r in rows}
    except Exception:  # noqa: BLE001
        found = {}
    return [found.get(i, {"id": i, "name": i}) for i in ids]


# ───────────────────────── insight tools (core.problems / core.solutions)
def t_list_problems(ctx: ToolContext, city: str = "oskemen") -> ToolOutcome:
    rows = ro_fetch(
        """SELECT slug, title, domain, severity, summary, detected_by, payload->'metrics' AS metrics,
                  ST_X(location) AS lon, ST_Y(location) AS lat
           FROM core.problems WHERE city = %s ORDER BY severity DESC LIMIT 20""",
        (city or "oskemen",),
    )
    rows = jsonable(rows)
    if not rows:
        return ToolOutcome({"problems": [], "note": "core.problems is empty (insights not computed yet)"},
                           "Список проблем пока пуст", ok=False)
    ctx.add_numbers(rows)
    chart = {"kind": "bar", "title": "Проблемы города по остроте", "unit": "из 100",
             "x": [r["title"][:28] for r in rows[:8]],
             "series": [{"name": "Острота", "data": [round(r["severity"], 1) for r in rows[:8]], "tone": "danger"}],
             "source": "Qala AI · Problem Radar"}
    events = []
    if ctx.charts_emitted < MAX_CHARTS_PER_ANSWER:
        events.append({"type": "chart", "spec": chart})
        ctx.charts_emitted += 1
    return ToolOutcome({"problems": compact(rows, 20)}, f"Найдено проблем: {len(rows)}", events)


def t_get_problem(ctx: ToolContext, slug: str) -> ToolOutcome:
    rows = ro_fetch(
        """SELECT slug, title, domain, severity, summary, detected_by, payload,
                  ST_X(location) AS lon, ST_Y(location) AS lat
           FROM core.problems WHERE slug = %s""", (slug,))
    if not rows:
        return _err(f"problem '{slug}' not found; call list_problems first", "Проблема не найдена")
    p = jsonable(rows[0])
    payload = p.pop("payload") or {}
    sols = jsonable(ro_fetch(
        "SELECT id, title, capex_kzt, payload->>'effect_text' AS effect, payload->'lenses' AS lenses, "
        "(payload->>'recommended')::boolean AS recommended FROM core.solutions WHERE problem_slug = %s "
        "ORDER BY (payload->>'recommended')::boolean DESC NULLS LAST, capex_kzt LIMIT 8", (slug,)))
    ctx.add_numbers([p, payload, sols])
    ctx.add_sources(payload.get("sources"))
    scene = payload.get("scene") or [{"type": "focusProblem", "slug": slug}]
    events = _visuals_from({**payload, "scene": scene}, ctx, max_charts=1)
    view = {**p, "metrics": payload.get("metrics"), "why": payload.get("why"),
            "receipt": payload.get("receipt"), "solutions": sols,
            "charts": _model_view({"charts": payload.get("charts") or []})["charts"]}
    return ToolOutcome(compact(view), f"«{p['title']}»: острота {round(p['severity'])}/100", events)


def t_get_solution(ctx: ToolContext, id: str) -> ToolOutcome:
    rows = ro_fetch("SELECT id, problem_slug, title, capex_kzt, payload FROM core.solutions WHERE id = %s", (id,))
    if not rows:
        return _err(f"solution '{id}' not found; use get_problem to list solution ids", "Решение не найдено")
    s = jsonable(rows[0])
    payload = s.pop("payload") or {}
    ctx.add_numbers([s, payload])
    ctx.add_sources(payload.get("analogs"))
    vis: dict[str, Any] = {"scene": payload.get("scene"), "receipt": payload.get("receipt"),
                           "metrics": payload.get("before_after") or payload.get("affected")}
    costs = payload.get("costs") or []
    if costs:
        vis["charts"] = [{"kind": "waterfall", "title": "Из чего складывается смета", "unit": "₸",
                          "x": [c.get("name") for c in costs],
                          "series": [{"name": "Стоимость", "data": [c.get("value_kzt") for c in costs], "tone": "money"}],
                          "source": "core.cost_analogs"}]
    events = _visuals_from(vis, ctx, max_charts=1)
    view = {**s, **{k: payload.get(k) for k in ("summary", "effect_text", "payback_years", "opex_kzt_year",
                                                 "costs", "before_after", "monte_carlo", "risks", "timeline",
                                                 "lenses", "receipt", "analogs")}}
    return ToolOutcome(compact(view), f"Решение «{s['title']}»", events)


# ───────────────────────── data tools
DATASETS: dict[str, dict] = {
    "air": {"table": "core.air_hourly", "ts": "ts", "label": "качество воздуха",
            "metrics": {"pm25": "PM2.5, мкг/м³", "pm10": "PM10, мкг/м³", "so2": "SO₂, мкг/м³",
                        "no2": "NO₂, мкг/м³", "co": "CO, мкг/м³", "o3": "O₃, мкг/м³"}},
    "weather": {"table": "core.weather_hourly", "ts": "ts", "label": "погода",
                "metrics": {"temp_2m": "Температура, °C", "temp_850": "Температура на 850 гПа, °C",
                            "wind_speed": "Ветер, м/с", "wind_dir": "Направление ветра, °",
                            "pressure": "Давление, гПа", "humidity": "Влажность, %", "precip": "Осадки, мм",
                            "inversion": "Доля часов с инверсией"}},
    "river": {"table": "core.river_daily", "ts": "day", "label": "реки",
              "metrics": {"discharge": "Расход воды, м³/с"}},
}
PERIODS = {"24h": "24 hours", "7d": "7 days", "30d": "30 days", "90d": "90 days", "1y": "1 year",
           "3y": "3 years", "5y": "5 years", "all": None}
BUCKETS = {"hour": "hour", "day": "day", "week": "week", "month": "month", "year": "year"}
AGGS = {"avg": "avg", "max": "max", "min": "min", "sum": "sum"}
MONTHS_RU = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"]


def _downsample(x: list, ys: list[list], n: int) -> tuple[list, list[list]]:
    if len(x) <= n:
        return x, ys
    step = len(x) / n
    idx = [int(i * step) for i in range(n)]
    return [x[i] for i in idx], [[y[i] for i in idx] for y in ys]


def _series_stats(y: list) -> dict:
    v = [a for a in y if isinstance(a, (int, float))]
    if not v:
        return {}
    return {"min": round(min(v), 2), "max": round(max(v), 2), "mean": round(sum(v) / len(v), 2), "last": round(v[-1], 2)}


def t_query_data(ctx: ToolContext, dataset: str, metric: str, period: str = "30d", agg: str = "avg",
                 group_by: str = "day", geo: str | None = None, months: list[int] | None = None,
                 chart: bool = True) -> ToolOutcome:
    if dataset == "observations":
        return _query_observations(ctx, metric, period, geo, chart)
    d = DATASETS.get(dataset)
    if not d:
        return _err(f"unknown dataset '{dataset}'. Use one of: air, weather, river, observations")
    if metric not in d["metrics"]:
        return _err(f"unknown metric '{metric}' for {dataset}. Allowed: {', '.join(d['metrics'])}")
    if period not in PERIODS:
        return _err(f"period must be one of {list(PERIODS)}")
    fn = AGGS.get(agg, "avg")
    table, ts = d["table"], d["ts"]
    col = f"({metric})::int" if metric == "inversion" else metric
    where = [f"{metric} IS NOT NULL"]
    params: list[Any] = []
    if PERIODS[period]:
        where.append(f"{ts} > (SELECT max({ts}) FROM {table}) - %s::interval")
        params.append(PERIODS[period])
    if dataset == "river":
        where.append("NOT is_forecast")
    if months:
        mm = [int(m) for m in months if 1 <= int(m) <= 12]
        if mm:
            where.append(f"EXTRACT(month FROM {ts}) = ANY(%s)")
            params.append(mm)
    tz = f"({ts} AT TIME ZONE 'Asia/Almaty')" if ts == "ts" else ts
    if group_by == "hour_of_day":
        key, label = f"EXTRACT(hour FROM {tz})::int", "Час суток"
    elif group_by == "month_of_year":
        key, label = f"EXTRACT(month FROM {tz})::int", "Месяц"
    elif group_by in BUCKETS:
        key, label = f"date_trunc('{BUCKETS[group_by]}', {tz})", None
    else:
        return _err("group_by must be hour|day|week|month|year|hour_of_day|month_of_year")
    split = "river" if dataset == "river" else "NULL::text"
    sql = (f"SELECT {key} AS k, {split} AS s, {fn}({col})::float AS v, count(*) AS n, "
           f"array_agg(DISTINCT source_id) AS src FROM {table} WHERE {' AND '.join(where)} "
           f"GROUP BY 1, 2 ORDER BY 1 LIMIT 5000")
    rows = ro_fetch(sql, tuple(params))
    if not rows:
        return ToolOutcome({"error": f"no data in {table} for this period", "dataset": dataset},
                           f"Нет данных: {d['label']}", ok=False)
    keys = sorted({r["k"] for r in rows}, key=lambda k: (str(type(k)), k))
    names = sorted({r["s"] or d["metrics"][metric].split(",")[0] for r in rows})
    grid = {(r["k"], r["s"] or names[0]): r["v"] for r in rows}

    def fmt(k: Any) -> str | int:
        if group_by == "month_of_year":
            return MONTHS_RU[int(k) - 1]
        if group_by == "hour_of_day":
            return f"{int(k):02d}:00"
        if isinstance(k, dt.datetime):
            return k.strftime({"hour": "%Y-%m-%d %H:00", "month": "%Y-%m", "year": "%Y"}.get(group_by, "%Y-%m-%d"))
        return str(k)

    x = [fmt(k) for k in keys]
    ys = [[(round(grid[(k, n)], 3) if grid.get((k, n)) is not None else None) for k in keys] for n in names]
    if metric == "inversion":
        ys = [[(round(v * 100, 1) if v is not None else None) for v in y] for y in ys]
    total_n = sum(int(r["n"]) for r in rows)
    src_ids = sorted({s for r in rows for s in (r["src"] or []) if s})
    refs = _sources_for(src_ids)
    period_txt = f"{x[0]} — {x[-1]}" if group_by in BUCKETS else period
    for r in refs:
        r.setdefault("period", period_txt)
    ctx.add_sources(refs)
    stats = {n: _series_stats(y) for n, y in zip(names, ys)}
    unit = d["metrics"][metric].split(", ")[-1] if ", " in d["metrics"][metric] else ("%" if metric == "inversion" else "")
    cx, cys = _downsample(x, ys, 120)
    ctx.add_numbers([ys, stats])
    events = []
    if chart and ctx.charts_emitted < MAX_CHARTS_PER_ANSWER:
        kind = "bar" if group_by in ("hour_of_day", "month_of_year") else ("line" if len(cx) > 12 else "bar")
        tone = {"air": "danger", "weather": "data", "river": "data"}[dataset]
        title = d["metrics"][metric].split(",")[0]
        if group_by == "month_of_year":
            title += " по месяцам"
        elif group_by == "hour_of_day":
            title += " по часам суток"
        spec = {"kind": kind, "title": title, "subtitle": f"{fn} · {period_txt}", "unit": unit, "x": cx,
                "series": [{"name": n, "data": y, "tone": tone} for n, y in zip(names, cys)],
                "source": ", ".join(r.get("name", r["id"]) for r in refs)[:150] or table}
        events.append({"type": "chart", "spec": spec})
        ctx.charts_emitted += 1
    mx, mys = _downsample(x, ys, 24)
    view = {"dataset": dataset, "metric": metric, "unit": unit, "agg": fn, "group_by": group_by,
            "rows_used": total_n, "period": period_txt, "stats": stats,
            "x": mx, "series": {n: y for n, y in zip(names, mys)},
            "sources": [{"id": r["id"], "name": r.get("name")} for r in refs],
            "chart_shown": bool(events)}
    first = next(iter(stats.values()), {})
    summary = f"{d['label'].capitalize()}: {total_n} записей" + (f", среднее {first.get('mean')}" if first else "")
    return ToolOutcome(view, summary, events)


def _query_observations(ctx: ToolContext, indicator: str, period: str, geo: str | None, chart: bool) -> ToolOutcome:
    meta = ro_fetch("SELECT code, name_ru, unit, domain, higher_is_worse FROM core.indicators WHERE code = %s", (indicator,))
    if not meta:
        codes = ro_fetch("SELECT code, name_ru FROM core.indicators ORDER BY code LIMIT 80")
        return _err(f"unknown indicator '{indicator}'. Available: " +
                    ", ".join(f"{c['code']} ({c['name_ru']})" for c in codes) if codes else
                    "core.indicators is empty (statistics not loaded yet)")
    m = jsonable(meta[0])
    unit = m.get("unit") or ""
    if geo in (None, "", "regions"):
        rows = ro_fetch(
            """SELECT DISTINCT ON (o.geo_code) o.geo_code, coalesce(r.name_ru, o.geo_code) AS name, o.period,
                      o.value, o.is_estimate, o.source_id
               FROM core.observations o LEFT JOIN core.regions r ON r.code = o.geo_code
               WHERE o.indicator = %s AND o.value IS NOT NULL AND o.geo_code LIKE 'KZ-%%'
               ORDER BY o.geo_code, o.period DESC""", (indicator,))
        rows = sorted(jsonable(rows), key=lambda r: -(r["value"] or 0))
        if not rows:
            if geo == "regions":
                return _err(f"no regional data for {indicator}")
            geo = "oskemen"
        else:
            refs = _sources_for([r["source_id"] for r in rows])
            ctx.add_sources(refs)
            ctx.add_numbers(rows)
            events = []
            if chart and ctx.charts_emitted < MAX_CHARTS_PER_ANSWER:
                events.append({"type": "chart", "spec": {
                    "kind": "bar", "title": f"{m['name_ru']} по регионам", "unit": unit,
                    "subtitle": f"последний период: {max(r['period'] for r in rows)[:7]}",
                    "x": [r["name"].replace(" область", " обл.") for r in rows],
                    "series": [{"name": m["name_ru"], "data": [r["value"] for r in rows],
                                "tone": "danger" if m.get("higher_is_worse") else "data"}],
                    "source": ", ".join(r.get("name", r["id"]) for r in refs)[:150]}})
                ctx.charts_emitted += 1
            view = {"indicator": m, "by_region": [{k: r[k] for k in ("geo_code", "name", "period", "value", "is_estimate")}
                                                  for r in rows], "chart_shown": bool(events)}
            return ToolOutcome(view, f"{m['name_ru']}: {len(rows)} регионов", events)
    where, params = "indicator = %s AND geo_code = %s AND value IS NOT NULL", [indicator, geo]
    if PERIODS.get(period):
        where += " AND period > (SELECT max(period) FROM core.observations WHERE indicator = %s) - %s::interval"
        params += [indicator, PERIODS[period]]
    rows = jsonable(ro_fetch(f"SELECT period, value, is_estimate, source_id FROM core.observations WHERE {where} "
                             "ORDER BY period LIMIT 500", tuple(params)))
    if not rows:
        geos = ro_fetch("SELECT DISTINCT geo_code FROM core.observations WHERE indicator = %s LIMIT 40", (indicator,))
        return _err(f"no data for {indicator} at {geo}. Available geo codes: {[g['geo_code'] for g in geos]}")
    refs = _sources_for([r["source_id"] for r in rows])
    ctx.add_sources(refs)
    ctx.add_numbers(rows)
    x = [r["period"][:7] for r in rows]
    y = [r["value"] for r in rows]
    events = []
    if chart and ctx.charts_emitted < MAX_CHARTS_PER_ANSWER:
        events.append({"type": "chart", "spec": {
            "kind": "line" if len(x) > 6 else "bar", "title": m["name_ru"], "unit": unit, "subtitle": geo,
            "x": x, "series": [{"name": m["name_ru"], "data": y, "tone": "data"}],
            "source": ", ".join(r.get("name", r["id"]) for r in refs)[:150]}})
        ctx.charts_emitted += 1
    mx, (my,) = _downsample(x, [y], 24)
    view = {"indicator": m, "geo": geo, "x": mx, "values": my, "stats": _series_stats(y),
            "any_estimate": any(r["is_estimate"] for r in rows), "chart_shown": bool(events)}
    return ToolOutcome(view, f"{m['name_ru']}: {len(rows)} значений", events)


def t_describe_data(ctx: ToolContext) -> ToolOutcome:
    out: dict[str, Any] = {}
    for name, d in DATASETS.items():
        r = ro_fetch(f"SELECT count(*) AS n, min({d['ts']})::text AS start, max({d['ts']})::text AS end "
                     f"FROM {d['table']}")[0]
        out[name] = {**jsonable(r), "metrics": d["metrics"]}
    out["observations"] = {"indicators": jsonable(ro_fetch(
        """SELECT i.code, i.name_ru, i.unit, i.domain, count(o.*) AS n,
                  count(DISTINCT o.geo_code) AS geos, max(o.period)::text AS last
           FROM core.indicators i LEFT JOIN core.observations o ON o.indicator = i.code
           GROUP BY 1,2,3,4 ORDER BY i.domain, i.code LIMIT 80"""))}
    out["objects"] = jsonable(ro_fetch("SELECT kind, count(*) AS n FROM core.objects GROUP BY 1 ORDER BY 2 DESC"))
    out["problems"] = ro_fetch("SELECT count(*) AS n FROM core.problems")[0]["n"]
    out["sources"] = jsonable(ro_fetch("SELECT id, name, domain, rows, period, status FROM core.sources ORDER BY rows DESC LIMIT 40"))
    ctx.add_numbers(out)
    total = sum(int(s.get("rows") or 0) for s in out["sources"])
    return ToolOutcome(compact(out, 80), f"Источников: {len(out['sources'])}, строк: {total}")


def t_list_objects(ctx: ToolContext, kind: str, limit: int = 60) -> ToolOutcome:
    rows = jsonable(ro_fetch(
        "SELECT id, kind, name, round(ST_X(geom)::numeric, 5) AS lon, round(ST_Y(geom)::numeric, 5) AS lat, attrs "
        "FROM core.objects WHERE kind = %s ORDER BY name LIMIT %s", (kind, max(1, min(int(limit), 150)))))
    if not rows:
        kinds = ro_fetch("SELECT kind, count(*) AS n FROM core.objects GROUP BY 1")
        return _err(f"no objects of kind '{kind}'. Available: {jsonable(kinds)}", "Объекты не найдены")
    ctx.add_numbers(rows)
    ctx.add_sources(_sources_for([r.get("source_id") for r in rows if isinstance(r, dict)]))
    return ToolOutcome({"kind": kind, "count": len(rows), "objects": compact(rows, 150)}, f"Объектов «{kind}»: {len(rows)}")


def t_run_sql(ctx: ToolContext, query: str) -> ToolOutcome:
    try:
        safe = guard_sql(query)
    except SQLGuardError as e:
        return _err(f"SQL rejected by guard: {e}", "Запрос отклонён защитой")
    try:
        rows = jsonable(ro_fetch(safe))
    except Exception as e:  # noqa: BLE001
        return _err(f"SQL error: {str(e).splitlines()[0][:300]}", "Ошибка SQL")
    ctx.add_numbers(rows)
    return ToolOutcome({"rows": compact(rows, 60), "row_count": len(rows)}, f"Выборка: {len(rows)} строк")


# ───────────────────────── model tools (app.analytics.*)
SCENARIO_KINDS = ("population", "hospitals", "schools", "emissions", "flood", "custom")


def t_simulate_scenario(ctx: ToolContext, kind: str, params: dict | None = None) -> ToolOutcome:
    if kind not in SCENARIO_KINDS:
        return _err(f"kind must be one of {SCENARIO_KINDS}")
    params = {k: v for k, v in (params or {}).items() if isinstance(v, (int, float, str))}
    res = jsonable(_call_model("app.analytics.scenarios", ("simulate",), kind, params))
    if not isinstance(res, dict):
        return _err("scenario model returned no result")
    if res.get("error"):
        return ToolOutcome({"error": res["error"], "hint": "No model for this scenario. Use data instead: e.g. "
                            "query_data(weather, wind_speed, agg=max, group_by=month_of_year), list_objects(hospital), "
                            "list_problems — then answer from those."}, "Модели для такого сценария нет", ok=False)
    ctx.add_numbers(res)
    events = _visuals_from(res, ctx, max_charts=2)
    return ToolOutcome(_model_view(res), res.get("title") or f"Сценарий: {kind}", events)


def t_forecast_nmu(ctx: ToolContext) -> ToolOutcome:
    res = jsonable(_call_model("app.analytics.forecast", ("nmu_forecast", "forecast")))
    if not isinstance(res, dict):
        return _err("forecast model returned no result")
    ctx.add_numbers(res)
    events = _visuals_from(res, ctx, max_charts=1)
    view = _model_view(res)
    risk, hours = res.get("risk") or [], res.get("hours") or []
    if risk and hours and len(risk) == len(hours):
        i = max(range(len(risk)), key=lambda j: risk[j] or 0)
        view["peak"] = {"hour": hours[i], "risk": risk[i]}
        view["by_6h"] = [{"hour": hours[j], "risk": risk[j]} for j in range(0, len(hours), 6)]
    return ToolOutcome(view, res.get("summary") or "Прогноз НМУ готов", events)


def t_plume(ctx: ToolContext, wind_dir_deg: float | None = None, wind_speed: float | None = None,
            emission_scale: float = 1.0) -> ToolOutcome:
    kw = {k: v for k, v in dict(wind_dir_deg=wind_dir_deg, wind_speed=wind_speed,
                                emission_scale=emission_scale).items() if v is not None}
    res = jsonable(_call_model("app.analytics.plume", ("compute_grid", "plume"), **kw))
    if not isinstance(res, dict):
        return _err("plume model returned no result")
    vals = [v for v in (res.get("values") or []) if isinstance(v, (int, float))]
    summ = {k: v for k, v in res.items() if k not in ("values", "grid")}
    if vals:
        summ["max"] = round(max(vals), 2)
        summ["mean"] = round(sum(vals) / len(vals), 2)
        summ["cells_above_25"] = sum(1 for v in vals if v > 25)
    ctx.add_numbers(summ)
    action = {"type": "plume", "enabled": True, **kw}
    ok, _ = S.validate_scene_actions([action])
    ctx.scene_emitted.extend(ok)
    events = [{"type": "scene", "actions": ok}] + _visuals_from(res, ctx, scene=False, max_charts=1)
    return ToolOutcome(compact(summ), f"Шлейф: максимум {summ.get('max', '—')} {res.get('unit', 'мкг/м³')}", events)


def t_correlations(ctx: ToolContext) -> ToolOutcome:
    res = jsonable(_call_model("app.analytics.patterns", ("correlations", "correlation_matrix")))
    spec = res if isinstance(res, dict) and res.get("kind") else (res or {}).get("chart") if isinstance(res, dict) else None
    ctx.add_numbers(res)
    events = _visuals_from({"charts": [spec]} if spec else res, ctx, max_charts=1, scene=False)
    return ToolOutcome(_model_view(res if not spec else {"chart": compact(spec, 40)}), "Матрица корреляций", events)


def t_compare(ctx: ToolContext, x: str, y: str) -> ToolOutcome:
    res = jsonable(_call_model("app.analytics.patterns", ("compare",), x, y))
    if not isinstance(res, dict):
        return _err("compare returned no result")
    ctx.add_numbers(res)
    events = _visuals_from(res, ctx, max_charts=1, scene=False)
    stat = res.get("r") or res.get("stat")
    return ToolOutcome(_model_view(res), f"{x} ↔ {y}: r = {stat}" if stat is not None else f"{x} ↔ {y}", events)


def t_flood(ctx: ToolContext, level_m: float) -> ToolOutcome:
    level_m = max(0.0, min(float(level_m), 15.0))
    action = {"type": "flood", "level_m": level_m}
    ctx.scene_emitted.append(action)
    events: list[dict] = [{"type": "scene", "actions": [action]}]
    try:
        res = jsonable(_call_model("app.analytics.flood", ("inundation",), level_m))
    except ModuleNotReady as e:
        return ToolOutcome({"error": str(e), "shown_on_map": True}, f"Вода +{level_m} м (оценка ущерба недоступна)",
                           events, ok=False)
    if isinstance(res, dict):
        ctx.add_numbers(res)
        if not res.get("metrics") and res.get("area_km2") is not None:
            res["metrics"] = [m for m in [
                {"label": "Под водой", "value": round(res["area_km2"], 1), "unit": "км²", "tone": "data", "is_estimate": True},
                {"label": "Зданий в зоне", "value": res.get("buildings"), "tone": "danger", "is_estimate": True},
                {"label": "Жителей в зоне", "value": res.get("residents_est"), "tone": "danger", "is_estimate": True},
            ] if m["value"] is not None]
        ctx.add_sources([{"id": "terrarium_dem", "name": "Рельеф AWS Terrarium (HAND)"},
                         {"id": "ms_buildings", "name": "Microsoft Building Footprints"}])
        events += _visuals_from({k: v for k, v in res.items() if k != "scene"}, ctx, max_charts=1, scene=False)
        res = {k: v for k, v in res.items() if k != "polygon"}
    return ToolOutcome(_model_view(res), f"Подтопление при +{level_m} м", events)


def t_smog_causes(ctx: ToolContext) -> ToolOutcome:
    inv = jsonable(_call_model("app.analytics.inversion", ("stats",)))
    try:
        contrib = jsonable(_call_model("app.analytics.plume", ("contributions_by_kind",)))
    except ModuleNotReady:
        contrib = []
    ctx.add_numbers([inv, contrib])
    events = _visuals_from(inv, ctx, max_charts=2, scene=False) if isinstance(inv, dict) else []
    if contrib and ctx.charts_emitted < MAX_CHARTS_PER_ANSWER:
        events.append({"type": "chart", "spec": {
            "kind": "pie", "title": "Кто даёт PM2.5 у земли", "unit": "%",
            "x": [c["name"] for c in contrib],
            "series": [{"name": "Вклад", "data": [round(c["share"] * 100, 1) for c in contrib], "tone": "danger"}],
            "source": "Гауссова модель шлейфа (Briggs), реестр источников"}})
        ctx.charts_emitted += 1
    ctx.add_sources([{"id": "open_meteo_air", "name": "Open-Meteo Air Quality (CAMS)"},
                     {"id": "open_meteo_weather", "name": "Open-Meteo ERA5: погода и 850 гПа"}])
    view = {"inversion": _model_view(inv) if isinstance(inv, dict) else inv,
            "contributions_by_source_kind": contrib}
    return ToolOutcome(view, (inv or {}).get("headline", "Причины смога")[:80] if isinstance(inv, dict) else "Причины смога", events)


def t_radar(ctx: ToolContext) -> ToolOutcome:
    res = jsonable(_call_model("app.analytics.radar", ("detect",)))
    ctx.add_numbers(res)
    events = _visuals_from(res, ctx, max_charts=1) if isinstance(res, dict) else []
    n = len(res) if isinstance(res, list) else len((res or {}).get("anomalies", []) if isinstance(res, dict) else [])
    return ToolOutcome(_model_view(res) if isinstance(res, dict) else compact(res, 20), f"Аномалий: {n}", events)


# ───────────────────────── presentation tools
def t_show_on_map(ctx: ToolContext, actions: list[dict]) -> ToolOutcome:
    ok, errors = S.validate_scene_actions(actions)
    if not ok:
        return ToolOutcome({"shown": 0, "errors": errors}, "Сцена не построена", ok=False)
    ctx.scene_emitted.extend(ok)
    kinds = ", ".join(sorted({a["type"] for a in ok}))
    return ToolOutcome({"shown": len(ok), "errors": errors or None}, f"На карте: {kinds}",
                       [{"type": "scene", "actions": ok}])


def _unknown_numbers(ctx: ToolContext, values: list[float]) -> list[float]:
    return [v for v in values if not ctx.number_known(v)]


def t_show_chart(ctx: ToolContext, spec: dict) -> ToolOutcome:
    try:
        c = S.ChartSpec.model_validate(spec).model_dump(exclude_none=True)
    except ValidationError as e:
        return _err(f"invalid ChartSpec: {e.errors()[0]['loc']} {e.errors()[0]['msg']}", "График не построен")
    vals = [v for v in _iter_numbers([s.get("data") for s in c.get("series", [])] + [c.get("value"),
            [lk.get("value") for lk in c.get("links", [])]])]
    unknown = _unknown_numbers(ctx, vals)
    if vals and len(unknown) > max(1, len(vals) * 0.2):
        return _err(f"chart rejected: {len(unknown)} of {len(vals)} values were not returned by any tool "
                    f"(e.g. {unknown[:5]}). Only plot numbers from tool results.", "График отклонён: числа не из данных")
    if ctx.charts_emitted >= MAX_CHARTS_PER_ANSWER:
        return _err("chart limit for one answer reached", "Лимит графиков")
    ctx.charts_emitted += 1
    return ToolOutcome({"shown": True}, f"График: {c['title']}", [{"type": "chart", "spec": c}])


def t_show_metrics(ctx: ToolContext, items: list[dict]) -> ToolOutcome:
    good, rejected = [], []
    for it in (items or [])[:6]:
        try:
            m = S.Metric.model_validate(it).model_dump(exclude_none=True)
        except ValidationError:
            continue
        if ctx.number_known(m["value"]):
            good.append(m)
        else:
            rejected.append(m["label"])
    if not good:
        return _err(f"metrics rejected: values not found in tool results ({rejected})", "Цифры отклонены")
    return ToolOutcome({"shown": len(good), "rejected_not_from_tools": rejected or None},
                       f"Ключевых цифр: {len(good)}", [{"type": "metrics", "items": good}])


def t_final_receipt(ctx: ToolContext, receipt: dict, suggestions: list[str] | None = None) -> ToolOutcome:
    try:
        r = S.DIReceipt.model_validate(receipt or {}).model_dump(exclude_none=True)
    except ValidationError as e:
        return _err(f"invalid receipt: {e.errors()[0]['loc']} {e.errors()[0]['msg']}")
    # numbers inside the receipt must come from tools too: drop unverified cause shares / costs
    prob = r.get("problem") or {}
    if prob.get("causes"):
        prob["causes"] = [c for c in prob["causes"] if c["share"] > 0 and ctx.number_known(c["share"])] or None
        if not prob["causes"]:
            prob.pop("causes")
    for sol in r.get("solutions") or []:
        if sol.get("cost_kzt") is not None and not ctx.number_known(sol["cost_kzt"]):
            sol.pop("cost_kzt")
    # data provenance is filled by the server from what tools actually used — the model can't invent sources
    known = dict(ctx.sources)
    for s in r.get("data") or []:
        if s["id"] in known:
            known[s["id"]] = {**s, **known[s["id"]]}
    r["data"] = list(known.values())[:8]
    if not r.get("confidence") and ctx.tool_receipt and ctx.tool_receipt.get("confidence"):
        r["confidence"] = ctx.tool_receipt["confidence"]
    ctx.receipt = r
    ctx.suggestions = [s.strip()[:90] for s in (suggestions or []) if isinstance(s, str) and s.strip()][:3]
    return ToolOutcome({"ok": True}, "DI-чек собран", [])


# ───────────────────────── registry
@dataclass
class ToolSpec:
    name: str
    fn: Callable[..., ToolOutcome]
    description: str
    parameters: dict
    step: str  # Russian progress label


def _obj(props: dict, required: list[str] | None = None) -> dict:
    return {"type": "object", "properties": props, "required": required or []}


TOOLS: list[ToolSpec] = [
    ToolSpec("describe_data", t_describe_data,
             "Overview of what data exists: datasets with periods and row counts, statistical indicators "
             "(codes for query_data dataset=observations), map object kinds, sources. Call when unsure what data exists.",
             _obj({}), "Смотрю, какие данные есть…"),
    ToolSpec("list_problems", t_list_problems,
             "Problems detected in the city by Qala AI (slug, title, severity 0-100, summary, metrics, location). "
             "Shows a severity bar chart automatically.",
             _obj({"city": {"type": "string", "description": "city id, default 'oskemen'"}}),
             "Смотрю найденные проблемы города…"),
    ToolSpec("get_problem", t_get_problem,
             "Full problem: cause tree (why), metrics, charts, DI receipt, solution ids. Focuses the map on it automatically.",
             _obj({"slug": {"type": "string"}}, ["slug"]), "Открываю проблему и её причины…"),
    ToolSpec("get_solution", t_get_solution,
             "Full solution: costs (from real analog projects), timeline, before/after, Monte Carlo, risks, receipt. "
             "Plays its construction scene and shows the cost waterfall automatically.",
             _obj({"id": {"type": "string"}}, ["id"]), "Изучаю решение и смету…"),
    ToolSpec("query_data", t_query_data,
             "Read a time series and AUTO-SHOW it as a chart. datasets: air (pm25, pm10, so2, no2, co, o3 — hourly), "
             "weather (temp_2m, temp_850, wind_speed, wind_dir, pressure, humidity, precip, inversion — hourly), "
             "river (discharge — daily, per river irtysh/ulba), observations (metric = indicator code from describe_data; "
             "geo='regions' compares all regions of Kazakhstan, or a geo code like 'oskemen'/'KZ-VOS'). "
             "Period is relative to the latest data. group_by month_of_year / hour_of_day gives seasonal / daily profiles.",
             _obj({
                 "dataset": {"type": "string", "enum": ["air", "weather", "river", "observations"]},
                 "metric": {"type": "string"},
                 "period": {"type": "string", "enum": list(PERIODS)},
                 "agg": {"type": "string", "enum": list(AGGS)},
                 "group_by": {"type": "string", "enum": [*BUCKETS, "hour_of_day", "month_of_year"]},
                 "geo": {"type": "string", "description": "observations only: 'regions' or a geo code"},
                 "months": {"type": "array", "items": {"type": "integer"}, "description": "filter months, e.g. [12,1,2] = winter"},
                 "chart": {"type": "boolean", "description": "show chart (default true)"},
             }, ["dataset", "metric"]), "Ищу данные…"),
    ToolSpec("list_objects", t_list_objects,
             "Map objects in Oskemen with coordinates (kind: stack, tets, plant, school, hospital, clinic, bridge, "
             "station, district, …). Use for real coordinates of builds/callouts.",
             _obj({"kind": {"type": "string"}, "limit": {"type": "integer"}}, ["kind"]), "Ищу объекты на карте…"),
    ToolSpec("run_sql", t_run_sql,
             "Read-only SQL (PostgreSQL+PostGIS) over schemas core/mart: core.air_hourly, core.weather_hourly, "
             "core.river_daily, core.indicators, core.observations(indicator, geo_code, period, value), core.regions, "
             "core.objects(kind, name, geom), core.problems, core.solutions, core.cost_analogs, core.sources, core.news. "
             "Single SELECT only, max 200 rows. Prefer query_data when it fits.",
             _obj({"query": {"type": "string"}}, ["query"]), "Делаю выборку из базы…"),
    ToolSpec("simulate_scenario", t_simulate_scenario,
             "Run a documented what-if model. kinds: population (params: delta — people, e.g. 500000), "
             "hospitals (count, beds?), schools (count, seats?), emissions (reduction_pct or scale), flood (level_m), "
             "custom (description). Returns metrics/charts/receipt and AUTO-SHOWS them + its map scene.",
             _obj({"kind": {"type": "string", "enum": list(SCENARIO_KINDS)},
                   "params": {"type": "object", "description": "scenario parameters, numbers or strings"}}, ["kind"]),
             "Считаю сценарий…"),
    ToolSpec("forecast_nmu", t_forecast_nmu,
             "72-hour forecast of НМУ (неблагоприятные метеоусловия — smog risk) from weather forecast + inversion model. "
             "AUTO-SHOWS the risk chart.", _obj({}), "Прогнозирую НМУ на 3 дня…"),
    ToolSpec("plume", t_plume,
             "Gaussian plume model of industrial emissions for given wind; returns concentration summary and turns on "
             "the plume on the map.",
             _obj({"wind_dir_deg": {"type": "number"}, "wind_speed": {"type": "number"},
                   "emission_scale": {"type": "number", "description": "1 = current emissions, 0.6 = −40%"}}),
             "Моделирую шлейф выбросов…"),
    ToolSpec("correlations", t_correlations,
             "Correlation matrix between air quality, weather and other series (patterns). AUTO-SHOWS a heatmap.",
             _obj({}), "Ищу закономерности…"),
    ToolSpec("smog_causes", t_smog_causes,
             "Why smog happens: temperature-inversion statistics vs PM2.5 (ratios, p-values, by month) and the share "
             "of ground-level PM2.5 from each source kind (private-sector stoves, TETs, plants) from the plume model. "
             "AUTO-SHOWS charts. Use for any 'почему смог / откуда грязный воздух' question.",
             _obj({}), "Ищу причины смога…"),
    ToolSpec("compare", t_compare, "Statistical relation between two series x and y (e.g. 'pm25' and 'inversion'): r, p, lag.",
             _obj({"x": {"type": "string"}, "y": {"type": "string"}}, ["x", "y"]), "Сравниваю два ряда…"),
    ToolSpec("flood", t_flood,
             "Raise river water level by level_m above normal: shows flood on the map and returns inundation impact "
             "(area, buildings, people) from the flood model.",
             _obj({"level_m": {"type": "number"}}, ["level_m"]), "Считаю зону подтопления…"),
    ToolSpec("radar", t_radar, "Problem Radar: anomaly detection over all series (z-scores, change points).",
             _obj({}), "Сканирую город на аномалии…"),
    ToolSpec("show_on_map", t_show_on_map,
             "Drive the 3D map. Actions: flyTo (preset globe|kazakhstan|oskemen|industrial|center|rivers or {lon,lat}), "
             "weather (clear|rain|snow|fog|smog|storm|tornado, intensity 0..1), flood (level_m), plume, inversion, "
             "build (kind, count, at {lon,lat} or zone, label), route (kind, coords [[lon,lat],…]), highlight, "
             "heatmap (layer, enabled), callout (at, title, value, unit, tone), timeOfDay, focusProblem, clearScenario, reset.",
             _obj({"actions": {"type": "array", "items": S.SCENE_ACTION_SCHEMA, "minItems": 1}}, ["actions"]),
             "Строю сцену на карте…"),
    ToolSpec("show_chart", t_show_chart,
             "Show an extra chart. EVERY value must come from a previous tool result (checked by the server).",
             _obj({"spec": S.CHART_SPEC_SCHEMA}, ["spec"]), "Рисую график…"),
    ToolSpec("show_metrics", t_show_metrics,
             "Show up to 4 key number tiles. Values must come from tool results (checked by the server).",
             _obj({"items": {"type": "array", "items": S.METRIC_SCHEMA, "maxItems": 4}}, ["items"]),
             "Готовлю ключевые цифры…"),
    ToolSpec("final_receipt", t_final_receipt,
             "Call ONCE at the end of every substantive answer: the DI receipt (pattern → problem+causes → solutions → "
             "confidence 0..1 with method and limitations) + exactly 3 short follow-up questions the user may ask next. "
             "Data sources are filled in by the server.",
             _obj({"receipt": S.RECEIPT_SCHEMA,
                   "suggestions": {"type": "array", "items": {"type": "string"}, "maxItems": 3}},
                  ["receipt", "suggestions"]), "Собираю DI-чек…"),
]
TOOL_BY_NAME = {t.name: t for t in TOOLS}
PRESENTATION_TOOLS = {"show_on_map", "show_chart", "show_metrics", "final_receipt"}

DATASET_STEP = {"air": "Ищу данные о качестве воздуха…", "weather": "Смотрю погоду и инверсии…",
                "river": "Смотрю уровень рек…", "observations": "Ищу статистику…"}


def step_label(name: str, args: dict) -> str:
    if name == "query_data":
        return DATASET_STEP.get(str(args.get("dataset")), "Ищу данные…")
    spec = TOOL_BY_NAME.get(name)
    return spec.step if spec else f"{name}…"


def openai_tools() -> list[dict]:
    return [{"type": "function", "name": t.name, "description": t.description, "parameters": t.parameters}
            for t in TOOLS]


def run_tool(ctx: ToolContext, name: str, args: dict) -> ToolOutcome:
    spec = TOOL_BY_NAME.get(name)
    if not spec:
        return _err(f"unknown tool {name}")
    try:
        sig = inspect.signature(spec.fn)
        kwargs = {k: v for k, v in (args or {}).items() if k in sig.parameters and k != "ctx"}
        return spec.fn(ctx, **kwargs)
    except ModuleNotReady as e:
        return _err(f"{e}. Do not guess numbers — say this model is not available yet.", "Модель ещё не готова")
    except TypeError as e:
        return _err(f"bad arguments: {e}")
    except Exception as e:  # noqa: BLE001
        log.exception("tool %s failed", name)
        msg = str(e).splitlines()[0][:300] if str(e) else type(e).__name__
        return _err(f"tool failed: {msg}", "Ошибка инструмента")


def dumps(obj: Any) -> str:
    return json.dumps(obj, ensure_ascii=False, default=str)
