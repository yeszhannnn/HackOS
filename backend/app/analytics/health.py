"""Health impact of PM2.5 (WHO / GBD-style health impact assessment).

* Concentration–response function: log-linear, RR = 1.08 (95 % CI 1.06–1.09) per 10 µg/m³ long-term PM2.5
  for natural-cause mortality — Chen J., Hoek G. (2020) "Long-term exposure to PM and all-cause and
  cause-specific mortality: a systematic review and meta-analysis", Environ. Int. 143:105974,
  doi:10.1016/j.envint.2020.105974 — the review commissioned for the WHO Global Air Quality Guidelines (2021).
  RR(c) = exp(β·(c − cf)), β = ln(1.08)/10; attributable fraction AF = 1 − 1/RR.
* Counterfactual cf = 5 µg/m³ = WHO 2021 annual AQG level.
* Baseline crude death rate: core.observations (indicator death_rate / mortality_rate, East Kazakhstan),
  else Kazakhstan 6.709 ‰ (2023) — World Bank WDI SP.DYN.CDRT.IN (UN WPP), retrieved 2026-11-27.
  Crude all-age rate × all-age population approximates the adult (25+/30+) natural-cause rate used in the
  cohorts: a documented simplification.
* Monetisation (VSL benefit transfer, World Bank & IHME 2016 "The Cost of Air Pollution", §3):
  VSL_KZ = VSL_OECD × (Y_KZ / Y_OECD)^e, VSL_OECD = US$3.83 million (2011 USD), e = 1.2 (sensitivity 0.8–1.2);
  Y = GDP per capita, PPP, constant 2021 intl $ (World Bank NY.GDP.PCAP.PP.KD, 2024: KZ 35 974, OECD 53 798);
  2011→2024 US inflation × 1.3946 (WB FP.CPI.TOTL USA 143.86/103.16); intl $ → KZT by the PPP conversion factor
  162.10 KZT per intl $ (WB PA.NUS.PPP, KZ 2024).
"""
from __future__ import annotations

import math

from app.analytics import common as C

PARAMS = {
    "rr_per_10": {"value": 1.08, "ci95": [1.06, 1.09],
                  "source": "Chen & Hoek (2020) Environ. Int. 143:105974; WHO Global AQG 2021"},
    "cf": {"value": 5.0, "source": "WHO Global Air Quality Guidelines 2021, annual PM2.5 AQG level 5 µg/m³"},
    "crude_death_rate_per_1000": {"value": 6.709, "year": 2023,
                                  "source": "World Bank WDI SP.DYN.CDRT.IN, Kazakhstan 2023 (UN WPP)",
                                  "url": "https://data.worldbank.org/indicator/SP.DYN.CDRT.IN?locations=KZ"},
    "vsl_oecd_usd_2011": {"value": 3.83e6, "source": "World Bank & IHME (2016) The Cost of Air Pollution, base VSL"},
    "income_elasticity": {"value": 1.2, "range": [0.8, 1.2], "source": "World Bank & IHME (2016), central for LMIC"},
    "gdp_pc_ppp_kz": {"value": 35973.96, "year": 2024, "source": "World Bank NY.GDP.PCAP.PP.KD (const. 2021 intl $)"},
    "gdp_pc_ppp_oecd": {"value": 53798.06, "year": 2024, "source": "World Bank NY.GDP.PCAP.PP.KD, OECD members"},
    "us_cpi_2011_2024": {"value": 143.857 / 103.157, "source": "World Bank FP.CPI.TOTL, USA (2010 = 100)"},
    "ppp_kzt_per_intl": {"value": 162.0987, "year": 2024, "source": "World Bank PA.NUS.PPP, Kazakhstan"},
}


def _p(k: str) -> float:
    return float(PARAMS[k]["value"])


def baseline_death_rate() -> tuple[float, str]:
    r = C.q1("""SELECT value, period, source_id FROM core.observations
                WHERE indicator IN ('death_rate', 'mortality_rate', 'crude_death_rate')
                  AND geo_code IN ('KZ-VOS', 'KZ-63', 'vko', 'oskemen') AND value IS NOT NULL
                ORDER BY period DESC LIMIT 1""")
    if r:
        return float(r["value"]), f"core.observations {r['source_id']} {r['period']} (Восточно-Казахстанская обл.)"
    return _p("crude_death_rate_per_1000"), PARAMS["crude_death_rate_per_1000"]["source"]


def vsl_kzt(elasticity: float | None = None) -> float:
    e = _p("income_elasticity") if elasticity is None else elasticity
    usd = _p("vsl_oecd_usd_2011") * _p("us_cpi_2011_2024") * (_p("gdp_pc_ppp_kz") / _p("gdp_pc_ppp_oecd")) ** e
    return usd * _p("ppp_kzt_per_intl")


def rr(pm25: float, cf: float = 5.0, rr10: float | None = None) -> float:
    beta = math.log(rr10 or _p("rr_per_10")) / 10
    return math.exp(beta * max(0.0, pm25 - cf))


def attributable_deaths(pm25: float, population: float, cf: float = 5.0) -> dict:
    """Deaths per year attributable to annual-mean PM2.5 above the counterfactual ``cf``."""
    rate, rate_src = baseline_death_rate()
    base = rate / 1000 * population
    out = {}
    for tag, r10 in (("p50", _p("rr_per_10")), ("low", PARAMS["rr_per_10"]["ci95"][0]), ("high", PARAMS["rr_per_10"]["ci95"][1])):
        R = rr(pm25, cf, r10)
        out[tag] = {"rr": R, "af": 1 - 1 / R, "deaths": base * (1 - 1 / R)}
    return C.clean({
        "pm25": pm25, "population": population, "cf": cf,
        "baseline_deaths_per_year": base, "baseline_rate_per_1000": rate, "baseline_source": rate_src,
        "relative_risk": out["p50"]["rr"], "attributable_fraction": out["p50"]["af"],
        "deaths_per_year": out["p50"]["deaths"], "deaths_ci95": [out["low"]["deaths"], out["high"]["deaths"]],
        "method": "Log-linear CRF RR 1.08/10 мкг/м³ (Chen & Hoek 2020, ВОЗ 2021), AF = 1 − 1/RR",
        "is_estimate": True, "params": PARAMS,
    })


def benefit_of_reduction(pm25_before: float, pm25_after: float, population: float) -> dict:
    """Avoided deaths per year and their monetised value (KZT) when annual PM2.5 drops from before to after."""
    a = attributable_deaths(pm25_before, population)
    b = attributable_deaths(pm25_after, population)
    avoided = a["deaths_per_year"] - b["deaths_per_year"]
    lo = a["deaths_ci95"][0] - b["deaths_ci95"][0]
    hi = a["deaths_ci95"][1] - b["deaths_ci95"][1]
    v = vsl_kzt()
    v_lo, v_hi = vsl_kzt(1.2), vsl_kzt(0.8)
    return C.clean({
        "pm25_before": pm25_before, "pm25_after": pm25_after, "population": population,
        "avoided_deaths_per_year": avoided, "avoided_deaths_ci95": [lo, hi],
        "vsl_kzt": v, "vsl_range_kzt": [v_lo, v_hi],
        "benefit_kzt_per_year": avoided * v, "benefit_range_kzt_per_year": [lo * v_lo, hi * v_hi],
        "method": "Разница атрибутивных смертей (Chen & Hoek 2020) × VSL (перенос World Bank & IHME 2016, e = 1,2)",
        "is_estimate": True,
    })
