"""World Bank WDI API — Kazakhstan national indicators (CC BY 4.0)."""
from __future__ import annotations

import pandas as pd

from app.etl.base import Ctx, Source, http_get, period_of, quality_of, read_csv, update_source, upsert_df, write_csv

API = "https://api.worldbank.org/v2/country/KAZ/indicator/{code}"
SOURCES = [Source("worldbank_kz", "World Bank WDI: Казахстан", "api", "https://api.worldbank.org/v2/country/KAZ",
                  "economy", "CC BY 4.0")]

# WB code → (our code, name_ru, unit, domain, higher_is_worse)
IND = {
    "SP.POP.TOTL": ("population", "Численность населения", "чел.", "demography", False),
    "SP.URB.TOTL.IN.ZS": ("urban_share", "Доля городского населения", "%", "demography", False),
    "EN.ATM.PM25.MC.M3": ("pm25_exposure", "Средняя годовая экспозиция PM2.5", "мкг/м³", "ecology", True),
    "NY.GDP.PCAP.CD": ("gdp_per_capita", "ВВП на душу населения", "USD", "economy", False),
    "SH.XPD.CHEX.GD.ZS": ("health_exp_gdp", "Расходы на здравоохранение", "% ВВП", "health", False),
    "SP.DYN.LE00.IN": ("life_expectancy", "Ожидаемая продолжительность жизни", "лет", "health", False),
}


def fetch(ctx: Ctx) -> None:
    rows = []
    for wb, (code, *_r) in IND.items():
        js = http_get(API.format(code=wb), {"format": "json", "per_page": 100, "date": "1990:2026"}, ctx=ctx)
        for r in (js[1] if len(js) > 1 and js[1] else []):
            if r.get("value") is not None:
                rows.append({"indicator": code, "geo_code": "KZ", "period": f"{r['date']}-01-01",
                             "value": r["value"], "is_estimate": False, "source_id": "worldbank_kz"})
        ctx.say("fetch", f"WDI {wb}", rows=sum(1 for x in rows if x["indicator"] == code), source="worldbank_kz")
    write_csv("worldbank_kz.csv", pd.DataFrame(rows))


def load(c, ctx: Ctx) -> int:
    ind = pd.DataFrame([{"code": v[0], "name_ru": v[1], "unit": v[2], "domain": v[3], "higher_is_worse": v[4]}
                        for v in IND.values()])
    upsert_df(c, "core.indicators", ind, ["code"])
    df = read_csv("worldbank_kz.csv")
    n = upsert_df(c, "core.observations", df, ["indicator", "geo_code", "period"])
    update_source(c, "worldbank_kz", rows=len(df), period=period_of(df.period, "%Y"), quality=quality_of(df, ["value"]),
                  status="offline_snapshot" if ctx.offline else "ok")
    ctx.say("load", "core.observations (KZ)", rows=len(df), source="worldbank_kz")
    return n


PARTS = {"worldbank_kz": (fetch, load)}
