"""Patterns in the hourly air + weather data: Spearman correlations, lagged correlation, profiles, trends.

* Spearman rank correlation (robust to skew/outliers; scipy.stats.spearmanr), pairwise-complete hours.
* Lagged correlation: Spearman ρ between x(t) and y(t + lag), lag = 0…max_lag_h.
* Trend: Theil–Sen slope (Sen 1968, JASA 63:1379) of annual means + Mann–Kendall test (Kendall τ vs year,
  Mann 1945 / Kendall 1975) — for air/weather columns or for core.observations indicators.
"""
from __future__ import annotations

import functools

import numpy as np
import pandas as pd
from scipy import stats as st

from app.analytics import common as C

VARS = {"pm25": "PM2.5", "so2": "SO₂", "no2": "NO₂", "co": "CO", "temp_2m": "Температура", "wind_speed": "Ветер",
        "humidity": "Влажность", "inversion": "Инверсия", "grad": "Сила инверсии", "blh": "Слой перемешивания",
        "hour": "Час", "month": "Месяц"}


@functools.lru_cache(maxsize=2)
def _corr_cached(version: str) -> dict:
    h = C.hourly_frame()
    cols = [c for c in VARS if c in h.columns and h[c].notna().sum() > 100]
    if len(cols) < 2:
        return C.chart("heatmap", "Что с чем связано", matrix={"x": [], "y": [], "values": []})
    rho = h[cols].corr(method="spearman")
    labels = [VARS[c] for c in cols]
    vals = [[i, j, round(float(rho.iloc[i, j]), 2)] for i in range(len(cols)) for j in range(len(cols))]
    top = sorted(((abs(rho.loc["pm25", c]), c) for c in cols if c != "pm25"), reverse=True)[:3] if "pm25" in cols else []
    sub = "; ".join(f"PM2.5 и {VARS[c].lower()}: ρ = {rho.loc['pm25', c]:+.2f}" for _, c in top)
    return C.chart("heatmap", "Что с чем связано в воздухе Оскемена", subtitle=f"корреляция Спирмена по часам. {sub}",
                   matrix={"x": labels, "y": labels, "values": vals},
                   source=f"Open-Meteo/CAMS, {C.period_of(h['ts'])}, n = {int(h['pm25'].notna().sum())} ч")


def correlations() -> dict:
    return C.clean(_corr_cached(C.data_version()))


def compare(x: str, y: str, max_lag_h: int = 48) -> dict:
    h = C.hourly_frame().set_index("ts").sort_index()
    if x not in h or y not in h:
        return {"error": f"Нет ряда {x} или {y}"}
    h = h[[x, y]].asfreq("h")
    lags = list(range(0, max_lag_h + 1, 1 if max_lag_h <= 48 else 3))
    rs = [float(h[x].corr(h[y].shift(-L), method="spearman")) for L in lags]
    best = int(np.nanargmax(np.abs(rs)))
    return C.clean({
        "x": x, "y": y, "best_lag_h": lags[best], "rho": rs[best], "rho_lag0": rs[0],
        "chart": C.chart("line", f"{VARS.get(x, x)} → {VARS.get(y, y)}: связь с задержкой",
                         subtitle=f"сильнее всего через {lags[best]} ч (ρ = {rs[best]:+.2f})", unit="ρ",
                         x=lags, series=[C.series("Спирмен ρ", [round(r, 3) for r in rs], "ai")], source="Open-Meteo/CAMS"),
    })


@functools.lru_cache(maxsize=2)
def _profiles_cached(version: str) -> list:
    h = C.hourly_frame()
    if h["pm25"].notna().sum() < 100:
        return []
    m = h.groupby("month")["pm25"].median().reindex(range(1, 13))
    win = h[h["month"].isin([11, 12, 1, 2, 3])].groupby("hour")["pm25"].median().reindex(range(24))
    sm = h[h["month"].isin([6, 7, 8])].groupby("hour")["pm25"].median().reindex(range(24))
    src = f"Open-Meteo/CAMS, {C.period_of(h['ts'])}"
    return [C.chart("bar", "Когда воздух грязнее: по месяцам", subtitle="медиана PM2.5", unit="мкг/м³", x=C.MONTHS_RU,
                    series=[C.series("PM2.5", m.round(1).tolist(), "danger")], source=src),
            C.chart("line", "Когда воздух грязнее: по часам", subtitle="медиана PM2.5, местное время", unit="мкг/м³",
                    x=list(range(24)), series=[C.series("Зима (ноя–мар)", win.round(1).tolist(), "danger"),
                                               C.series("Лето (июн–авг)", sm.round(1).tolist(), "success")], source=src)]


def profiles() -> list:
    return C.clean(_profiles_cached(C.data_version()))


def trend(indicator: str, geo_code: str = "KZ") -> dict:
    h = C.hourly_frame()
    if indicator in h.columns:
        g = h.groupby("year")[indicator]
        s = g.mean()[g.count() >= 24 * 300]  # complete years only
        src = "Open-Meteo/CAMS (годовые средние, полные годы)"
    else:
        rows = C.q("""SELECT extract(year FROM period)::int y, avg(value) v FROM core.observations
                      WHERE indicator = %s AND geo_code = %s GROUP BY 1 ORDER BY 1""", (indicator, geo_code))
        s = pd.Series({r["y"]: r["v"] for r in rows}, dtype=float).dropna()
        src = f"core.observations ({geo_code})"
    if len(s) < 3:
        return C.clean({"indicator": indicator, "error": "Мало лет для тренда", "n": len(s)})
    yrs = np.array(s.index, float)
    slope, icpt, lo, hi = st.theilslopes(s.values, yrs)
    tau = st.kendalltau(yrs, s.values)
    word = "растёт" if slope > 0 and tau.pvalue < 0.05 else "снижается" if slope < 0 and tau.pvalue < 0.05 else "без явного тренда"
    return C.clean({
        "indicator": indicator, "slope_per_year": slope, "slope_ci95": [lo, hi], "kendall_tau": tau.statistic,
        "p_value": tau.pvalue, "direction": word, "n_years": len(s),
        "chart": C.chart("line", f"{VARS.get(indicator, indicator)}: {word}",
                         subtitle=f"Theil–Sen {slope:+.3g}/год, Mann–Kendall p = {tau.pvalue:.3f}", x=[int(y) for y in yrs],
                         series=[C.series("Факт", s.round(3).tolist(), "data"),
                                 C.series("Тренд", [round(icpt + slope * y, 3) for y in yrs], "ai")], source=src),
    })
