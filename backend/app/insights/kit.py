"""Building blocks for problems & solutions: metrics, charts, severity formula, cost estimation from analogs,
Monte Carlo, multi-criteria lens scoring.

SEVERITY (documented, same for every problem):
    severity = 100 · (0.45·I + 0.35·S + 0.20·T)
    I — intensity: how far the indicator is beyond its norm, mapped to 0..1 (problem-specific, stated in detected_by)
    S — scale: share of the city's population (or assets) exposed, 0..1
    T — trend/urgency: 1 = worsening or an event within 12 months, 0.5 = stable, 0 = improving

LENSES (documented, same for every solution; inputs are the solution's own numbers):
    ecology  = 100 · eco_effect / max(eco_effect over the problem's alternatives)
    health   = 100 · health_effect / max(...)
    economy  = 100 · (0.5 · (1 − capex / max capex) + 0.5 · min(1, benefit_per_year·horizon / capex))
    society  = 100 · people_benefiting / max(...)
    risk     = 100 · (1 − Σ p_i · w(impact_i) / n_risks),  w(low,medium,high) = (0.3, 0.6, 1.0)   (higher = safer)
    SCORE    = 0.25·ecology + 0.25·health + 0.20·economy + 0.15·society + 0.15·risk → recommended = argmax
"""
from __future__ import annotations

from typing import Any, Callable

import numpy as np

from app.insights.analogs import analog
from app.insights.common import clean, try_import, safe_call

costs_mod = try_import("app.analytics.costs")
mc_mod = try_import("app.analytics.montecarlo")

SEVERITY_FORMULA = "severity = 100·(0,45·I + 0,35·S + 0,20·T); I — интенсивность (превышение нормы), S — доля жителей, T — тренд/срочность"
LENS_RULE = ("Линзы: экология/здоровье/общество — эффект решения относительно лучшей альтернативы (лучшее = 100); "
             "экономика = 50·(1 − capex/max capex) + 50·min(1, выгода×горизонт/capex); риск = 100·(1 − Σp·w/n), "
             "w = 0,3/0,6/1,0; итог = 0,25·эко + 0,25·здоровье + 0,20·экономика + 0,15·общество + 0,15·риск")
W_IMPACT = {"low": 0.3, "medium": 0.6, "high": 1.0}


def severity(I: float, S: float, T: float) -> tuple[float, str]:
    I, S, T = (float(min(1, max(0, v))) for v in (I, S, T))
    v = round(100 * (0.45 * I + 0.35 * S + 0.20 * T), 1)
    return v, f"I={I:.2f}, S={S:.2f}, T={T:.2f} → {v:.0f}/100"


def metric(label, value, unit=None, source=None, is_estimate=False, tone=None, delta=None) -> dict:
    m = {"label": label, "value": float(round(value, 3)) if value is not None else 0.0}
    if unit:
        m["unit"] = unit
    if delta is not None:
        m["delta"] = float(round(delta, 4))
    if tone:
        m["tone"] = tone
    if source:
        m["source"] = source
    if is_estimate:
        m["is_estimate"] = True
    return m


def src(id_, name, rows=None, period=None, url=None) -> dict:
    d = {"id": id_, "name": name}
    if rows is not None:
        d["rows"] = int(rows)
    if period:
        d["period"] = period
    if url:
        d["url"] = url
    return d


def chart(kind, title, *, x=None, series=None, unit=None, subtitle=None, source=None, **kw) -> dict:
    c = {"kind": kind, "title": title}
    if subtitle:
        c["subtitle"] = subtitle
    if unit:
        c["unit"] = unit
    if x is not None:
        c["x"] = list(x)
    if series is not None:
        c["series"] = [{k: v for k, v in s.items() if v is not None} for s in series]
    if source:
        c["source"] = source
    c.update({k: v for k, v in kw.items() if v is not None})
    return clean(c)


def ser(name, data, tone=None) -> dict:
    return {"name": name, "data": [None if v is None else float(round(v, 3)) for v in data], "tone": tone}


def gp(lon, lat, h=None):
    p = {"lon": float(lon), "lat": float(lat)}
    if h is not None:
        p["height"] = float(h)
    return p


# ───────────────────────────── costs
def cost_item(name: str, analog_id: str, quantity: float = 1.0, scale: float = 1.0, note: str = "") -> dict:
    """value = analog unit cost × quantity × scale. Every item names the real analog it comes from."""
    a = analog(analog_id)
    v = float(a["cost_kzt"]) * quantity * scale
    label = f"{a['name']} ({a['year']}, {a['city']})"
    if quantity != 1 or scale != 1:
        label += f"; {fmt_qty(quantity)} × {fmt_kzt(a['cost_kzt'])} ({a['unit']})" + (f" × {scale:g}" if scale != 1 else "")
    if note:
        label += f"; {note}"
    return {"name": name, "value_kzt": round(v, -3), "analog": label, "_analog_id": analog_id}


def fmt_qty(q):
    return f"{q:,.0f}".replace(",", " ") if q >= 10 else f"{q:g}"


def fmt_kzt(v: float | None) -> str:
    if v is None:
        return "—"
    a = abs(v)
    if a >= 1e9:
        return f"{v / 1e9:.1f} млрд ₸".replace(".", ",")
    if a >= 1e6:
        return f"{v / 1e6:.1f} млн ₸".replace(".", ",")
    if a >= 1e3:
        return f"{v / 1e3:.0f} тыс ₸"
    return f"{v:.0f} ₸"


def analog_refs(items: list[dict]) -> list[dict]:
    seen, out = set(), []
    for it in items:
        aid = it.get("_analog_id")
        if aid and aid not in seen:
            seen.add(aid)
            a = analog(aid)
            out.append(src(aid, f"{a['name']} — {fmt_kzt(a['cost_kzt'])} ({a['unit']}, {a['year']})", url=a["url"]))
    return out


# ───────────────────────────── Monte Carlo
def monte_carlo(fn: Callable[[np.random.Generator], float], unit: str, n: int = 2000, seed: int = 7) -> dict:
    res = safe_call(mc_mod, "simulate", fn, n=n, seed=seed, unit=unit)
    if not res or res.get("p50") is None:
        rng = np.random.default_rng(seed)
        s = np.array([fn(rng) for _ in range(n)], float)
        s = s[np.isfinite(s)]
        p10, p50, p90 = np.percentile(s, [10, 50, 90])
        srt = np.sort(s)
        res = {"p10": p10, "p50": p50, "p90": p90, "samples": srt[np.linspace(0, len(srt) - 1, 200).astype(int)].tolist()}
    return clean({"p10": float(res["p10"]), "p50": float(res["p50"]), "p90": float(res["p90"]), "unit": unit,
                  "samples": [float(round(v, 4)) for v in (res.get("samples") or [])][:200]})


def tri(rng, lo, mode, hi):
    return float(rng.triangular(lo, mode, hi)) if hi > lo else float(mode)


# ───────────────────────────── lenses & recommendation
def score_solutions(sols: list[dict], horizon_years: int = 15) -> None:
    """In-place: fill lenses, receipt score, recommended flag. Each sol has sol['_raw'] =
    {eco, health, people, benefit_year}."""
    for s in sols:
        s.setdefault("capex_kzt", float(round(sum(c["value_kzt"] for c in s["costs"]), -6)))

    def mx(k):
        return max((s["_raw"].get(k) or 0) for s in sols) or 1.0
    m_eco, m_h, m_p = mx("eco"), mx("health"), mx("people")
    m_cap = max(s["capex_kzt"] for s in sols) or 1.0
    for s in sols:
        r = s["_raw"]
        eco = 100 * (r.get("eco") or 0) / m_eco
        hl = 100 * (r.get("health") or 0) / m_h
        soc = 100 * (r.get("people") or 0) / m_p
        ben = (r.get("benefit_year") or 0) * horizon_years
        econ = 50 * (1 - s["capex_kzt"] / m_cap) + 50 * min(1.0, ben / s["capex_kzt"] if s["capex_kzt"] else 0)
        risks = s.get("risks") or []
        rk = 100 * (1 - sum(x["probability"] * W_IMPACT[x["impact"]] for x in risks) / max(1, len(risks)))
        s["lenses"] = {k: float(round(min(100, max(0, v)), 1)) for k, v in
                       dict(ecology=eco, health=hl, economy=econ, society=soc, risk=rk).items()}
        s["_score"] = round(0.25 * eco + 0.25 * hl + 0.20 * econ + 0.15 * soc + 0.15 * rk, 1)
    best = max(sols, key=lambda s: s["_score"])
    for s in sols:
        s["recommended"] = s is best


CARD_KEYS = ("id", "problem_slug", "title", "summary", "capex_kzt", "opex_kzt_year", "payback_years", "effect_text",
             "lenses", "recommended")
DETAIL_KEYS = CARD_KEYS + ("costs", "timeline", "risks", "affected", "before_after", "monte_carlo", "analogs", "scene",
                           "receipt")


def card(s: dict) -> dict:
    return {k: s[k] for k in CARD_KEYS if s.get(k) is not None}


def detail(s: dict) -> dict:
    d = {k: s[k] for k in DETAIL_KEYS if s.get(k) is not None}
    d["costs"] = [{k: v for k, v in c.items() if not k.startswith("_")} for c in d["costs"]]
    return clean(d)


def finish_solution(s: dict, problem_slug: str, data_refs: list[dict], confidence: float, limitations: list[str]) -> dict:
    """Fill capex from cost items, analogs, receipt."""
    s["problem_slug"] = problem_slug
    s["capex_kzt"] = float(round(sum(c["value_kzt"] for c in s["costs"]), -6))
    s.setdefault("analogs", [])
    s["analogs"] = analog_refs(s["costs"]) + s["analogs"]
    if s.get("_benefit_year") and s["capex_kzt"]:
        net = s["_benefit_year"] - (s.get("opex_kzt_year") or 0)
        s["payback_years"] = float(round(s["capex_kzt"] / net, 1)) if net > 0 else None
    s["receipt"] = {
        "question": f"Сколько стоит и что даст: {s['title']}?",
        "data": data_refs + s["analogs"],
        "pattern": s.get("_pattern"),
        "problem": s.get("_problem"),
        "solutions": [{"title": s["title"], "cost_kzt": s["capex_kzt"], "effect": s["effect_text"], "score": s.get("_score")}],
        "confidence": {"value": confidence, "method": "Capex — сумма статей по реальным аналогам (ссылки); эффект — модель "
                                                      "(см. before_after); неопределённость — Monte Carlo. " + LENS_RULE,
                       "limitations": limitations},
    }
    if not s["receipt"]["pattern"]:
        del s["receipt"]["pattern"]
    if not s["receipt"]["problem"]:
        del s["receipt"]["problem"]
    return s


def mc_capex(s: dict, lo: float = 0.8, hi: float = 1.9) -> None:
    """Monte Carlo of capex: every cost item × triangular(lo, 1, hi); right tail from the Almaty TETs-2 overrun
    (98 → 388 bn ₸, ×3.9 over 4 years) softened to ×1.9. Result in bn ₸."""
    items = [c["value_kzt"] for c in s["costs"]]

    def f(rng):
        return sum(v * tri(rng, lo, 1.0, hi) for v in items) / 1e9
    s["monte_carlo"] = monte_carlo(f, "млрд ₸")


def assemble(*, slug, title, domain, I, S, T, summary, location, zone, metrics, detected, data_refs, why, charts,
             scene, sols, pattern, problem_text, causes, confidence, limitations, question) -> tuple[dict, list[dict]]:
    sev, sev_txt = severity(I, S, T)
    limitations = list(limitations) + ["Где нет физической модели, эффект для линз «экология/здоровье» задан экспертной шкалой 0..1 "
                                       "(указано в эффекте решения); стоимость — только из реальных аналогов"]
    for s in sols:
        if "monte_carlo" not in s:
            mc_capex(s)
    score_solutions(sols)
    for s in sols:
        finish_solution(s, slug, data_refs[:3], confidence, limitations)
    receipt = {
        "question": question, "data": data_refs, "pattern": pattern,
        "problem": {"text": problem_text, "causes": causes},
        "solutions": [{"title": s["title"], "cost_kzt": s["capex_kzt"], "effect": s["effect_text"], "score": s["_score"]} for s in sols],
        "confidence": {"value": confidence, "method": detected.split(" | ")[-1] + ". " + SEVERITY_FORMULA, "limitations": limitations},
    }
    p = {"slug": slug, "title": title, "domain": domain, "severity": sev, "summary": summary, "location": location,
         "zone": zone, "metrics": metrics[:3], "detected_by": f"{detected}. {SEVERITY_FORMULA}: {sev_txt}",
         "sources": data_refs, "why": why, "charts": charts, "receipt": receipt,
         "solutions": [card(s) for s in sols], "scene": scene}
    if not zone:
        p.pop("zone")
    return clean(p), sols
