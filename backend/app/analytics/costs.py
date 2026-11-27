"""Cost estimation from real analog projects (core.cost_analogs), capacity scaling, inflation, uncertainty, NPV.

* Analogs: rows of core.cost_analogs (real projects with URLs, filled by the INSIGHTS agent). If no row fits,
  the documented FALLBACK_ANALOGS below (also real, public, with URLs) are used.
* Capacity scaling ("six-tenths rule"): C2 = C1 · (Q2/Q1)^n, n ∈ [0.6, 0.7] — Williams R. (1947) "Six-tenths
  factor aids in approximating costs", Chemical Engineering 54(12):124. Applied when the analog is a whole project
  with a known capacity. Cross-check on Kazakh data: the «Комфортная школа» normative (8.392 mln KZT/seat for
  300 seats vs 3.692 mln for 2 500 seats, 2022 prices) implies n = 1 + ln(8.392/3.692)/ln(300/2500) ≈ 0.61.
  Per-unit analogs (per_bed, per_seat, per_m2, per_km) are scaled linearly.
* Inflation to 2025 prices with the Kazakhstan CPI (World Bank FP.CPI.TOTL, 2010 = 100).
* Regional factor: 1.0 (no official regional construction-cost index in the DB yet) — documented assumption.
* Uncertainty: triangular (−25 %, 0, +45 %) around the point estimate — inside the AACE International
  Class 4 (feasibility) accuracy range −15…−30 % / +20…+50 % (AACE RP 18R-97).
* Discounting: ADB (2017) "Guidelines for the Economic Analysis of Projects": 9 % real, 6 % for social sectors.
"""
from __future__ import annotations

import math
import re

import numpy as np

from app.analytics import common as C
from app.analytics import montecarlo as MC

CPI_KZ = {2011: 108.45, 2012: 114.09, 2013: 120.87, 2014: 129.15, 2015: 137.77, 2016: 157.56, 2017: 169.28,
          2018: 179.72, 2019: 189.30, 2020: 202.18, 2021: 218.28, 2022: 251.01, 2023: 287.46, 2024: 312.40,
          2025: 347.94}  # World Bank FP.CPI.TOTL, Kazakhstan, retrieved 2026-11-27
PRICE_YEAR = 2025

PARAMS = {
    "scale_exponent": {"value": [0.6, 0.7], "source": "Williams (1947) Chem. Eng. 54(12):124; KZ check n≈0.61"},
    "triangular": {"value": [0.75, 1.0, 1.45], "source": "AACE RP 18R-97, Class 4 estimate accuracy"},
    "regional_factor": {"value": 1.0, "is_estimate": True, "source": "нет регионального индекса в БД — 1,0"},
    "discount_rate": {"value": {"general": 0.09, "social": 0.06},
                      "source": "ADB (2017) Guidelines for the Economic Analysis of Projects, §5"},
    "cpi_kz": {"value": CPI_KZ, "source": "World Bank FP.CPI.TOTL (Kazakhstan)",
               "url": "https://data.worldbank.org/indicator/FP.CPI.TOTL?locations=KZ"},
}

UNIT_FOR = {"hospital": "per_bed", "school": "per_seat", "kindergarten": "per_seat", "housing": "per_m2",
            "road": "per_km", "heatnet": "per_km", "levee": "per_km", "pipeline": "per_km"}
KEYWORDS = {
    "hospital": ["больниц", "стационар", "hospital", "койк", "медцентр"],
    "school": ["школ", "school", "ученич"],
    "kindergarten": ["детск", "детсад", "сад", "kindergarten", "дошкол"],
    "housing": ["жил", "housing", "квартир", "дом"],
    "filter": ["фильтр", "электрофильтр", "газоочист", "filter", "пылеулав"],
    "gasification": ["газиф", "газ ", "gas"],
    "tets": ["тэц", "tets", "chp"],
    "levee": ["дамб", "берегоукреп", "levee", "dam"],
}

FALLBACK_ANALOGS = [
    {"id": "fb_ridder_hospital", "kind": "hospital", "name": "Больничный комплекс в Риддере (ВКО): стационар на 200 коек "
     "+ поликлиника на 500 посещений", "city": "Риддер", "year": 2024, "cost_kzt": 34.8e9, "unit": "project",
     "capacity": 200, "url": "https://kapital.kz/gosudarstvo/140778/v-riddere-otkroyut-bolnichnyj-kompleks-stoimostyu-okolo-35-mlrd-tenge.html"},
    {"id": "fb_comfort_school_300", "kind": "school", "name": "«Комфортная школа»: норматив на 300 мест (8,392 млн ₸ за место)",
     "city": "РК", "year": 2022, "cost_kzt": 8.392e6 * 300, "unit": "project", "capacity": 300,
     "url": "https://bizmedia.kz/2023-11-29-v-kazahstane-postroyat-menshe-komfortnyh-shkol-i-snizyat-finansirovanie/"},
    {"id": "fb_comfort_school_2500", "kind": "school", "name": "«Комфортная школа»: норматив на 2 500 мест (3,692 млн ₸ за место)",
     "city": "РК", "year": 2022, "cost_kzt": 3.692e6 * 2500, "unit": "project", "capacity": 2500,
     "url": "https://bizmedia.kz/2023-11-29-v-kazahstane-postroyat-menshe-komfortnyh-shkol-i-snizyat-finansirovanie/"},
]


def inflate(cost: float, year: int | None) -> float:
    y = min(max(year or PRICE_YEAR, min(CPI_KZ)), PRICE_YEAR)
    return cost * CPI_KZ[PRICE_YEAR] / CPI_KZ[y]


def _capacity_from_name(name: str) -> float | None:
    m = re.search(r"(\d[\d\s]{1,6})\s*(коек|койк|мест|учени|beds|seats|м²|м2|кв\.?\s*м)", name or "", re.I)
    if not m:
        return None
    try:
        return float(m.group(1).replace(" ", ""))
    except ValueError:
        return None


def find_analogs(item_kind: str, unit: str | None = None) -> list[dict]:
    want = unit or UNIT_FOR.get(item_kind)
    kws = KEYWORDS.get(item_kind, [item_kind])
    rows = C.q("SELECT id, name, city, year, cost_kzt, unit, url FROM core.cost_analogs WHERE cost_kzt > 0")
    hits = []
    for r in rows:
        name = (r["name"] or "").lower() + " " + (r["id"] or "").lower()
        if not any(k in name for k in kws):
            continue
        cap = _capacity_from_name(r["name"])
        if r["unit"] == want or (r["unit"] == "project" and cap):
            hits.append({**r, "capacity": cap, "from_db": True})
    if not hits:
        hits = [dict(a, from_db=False) for a in FALLBACK_ANALOGS if a["kind"] == item_kind]
    return hits


def _point(a: dict, quantity: float, n: float, want_unit: str | None) -> float:
    c = inflate(float(a["cost_kzt"]), a.get("year")) * PARAMS["regional_factor"]["value"]
    if a["unit"] == "project" and a.get("capacity"):
        return c * (quantity / a["capacity"]) ** n
    if a["unit"] == "project":
        return c * quantity
    return c * quantity  # per-unit analog → linear


def estimate(item_kind: str, quantity: float, unit: str | None = None) -> dict:
    """CAPEX estimate in KZT (prices of PRICE_YEAR) with P10/P50/P90 and the analog used."""
    an = find_analogs(item_kind, unit)
    if not an:
        return C.clean({"p10": None, "p50": None, "p90": None, "analog": None, "is_estimate": True,
                        "note": f"Нет аналогов для «{item_kind}» в core.cost_analogs"})
    # choose the analog with capacity closest (in log terms) to the request; else the most recent
    def dist(a):
        return abs(math.log(max(quantity, 1) / a["capacity"])) if a.get("capacity") else 99 - (a.get("year") or 0) / 1e4
    a = min(an, key=dist)
    lo, mo, hi = PARAMS["triangular"]["value"]
    n_lo, n_hi = PARAMS["scale_exponent"]["value"]

    def draw(rng):
        n = rng.uniform(n_lo, n_hi)
        return _point(a, quantity, n, unit) * MC.triangular(rng, lo, mo, hi)

    mc = MC.simulate(draw, n=2000, unit="KZT")
    return C.clean({
        "p10": mc["p10"], "p50": mc["p50"], "p90": mc["p90"], "point": _point(a, quantity, 0.65, unit),
        "quantity": quantity, "unit": unit or UNIT_FOR.get(item_kind, "project"), "price_year": PRICE_YEAR,
        "analog": {"name": a["name"], "url": a.get("url"), "year": a.get("year"), "city": a.get("city"),
                   "cost_kzt": a["cost_kzt"], "capacity": a.get("capacity"), "from_db": a.get("from_db", False)},
        "n_analogs": len(an), "is_estimate": True,
        "method": "Аналог × (Q/Qa)^0,6–0,7 (правило шести десятых) × ИПЦ РК → цены 2025; треугольная "
                  "неопределённость AACE Class 4; Monte Carlo 2000",
        "samples": mc["samples"],
    })


def npv(capex: float, annual_benefit: float, annual_opex: float = 0.0, years: int = 25, rate: float = 0.06) -> dict:
    flows = [-capex] + [annual_benefit - annual_opex] * years
    v = sum(f / (1 + rate) ** t for t, f in enumerate(flows))
    cum, payback = -capex, None
    for t in range(1, years + 1):
        cum += (annual_benefit - annual_opex) / (1 + rate) ** t
        if cum >= 0:
            payback = t
            break
    return C.clean({"npv_kzt": v, "discounted_payback_years": payback, "rate": rate, "years": years,
                    "source": PARAMS["discount_rate"]["source"]})


def fmt_kzt(v: float | None) -> str:
    if v is None or not np.isfinite(v):
        return "—"
    if abs(v) >= 1e12:
        return f"{v / 1e12:.1f} трлн ₸"
    if abs(v) >= 1e9:
        return f"{v / 1e9:.1f} млрд ₸"
    if abs(v) >= 1e6:
        return f"{v / 1e6:.0f} млн ₸"
    return f"{v:,.0f} ₸".replace(",", " ")
