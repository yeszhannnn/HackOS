"""Temperature inversions and air stagnation vs PM2.5 in Oskemen.

Definitions
* Inversion hour: T(850 hPa) > T(2 m) (strong inversion in the lowest ~1.2 km; derived by the DATA loader,
  see app/etl/open_meteo.py). Gradient = T850 − T2m, °C.
* "Trap" (ловушка): inversion AND 10-m wind < 1.5 m/s. 1.5 m/s is the upper bound of Beaufort force 1
  ("light air", 0.3–1.5 m/s; WMO No. 8, Annex 4.B), i.e. practically no ventilation.
Statistics
* Medians and ratio of PM2.5 with vs without inversion; Mann–Whitney U test (two-sided, scipy.stats).
  Hourly values are autocorrelated, so the test is repeated on daily means (≥ 12 inversion hours vs 0) —
  the daily p-value is the one to quote.
* Heating season (Oct–Apr) is analysed separately to avoid the season confounding (both inversions and stove
  emissions peak in winter).
"""
from __future__ import annotations

import functools

import numpy as np
import pandas as pd
from scipy import stats as st

from app.analytics import common as C

TRAP_WIND_MS = 1.5
HEATING = [10, 11, 12, 1, 2, 3, 4]


def _cmp(a: pd.Series, b: pd.Series) -> dict:
    a, b = a.dropna(), b.dropna()
    if len(a) < 5 or len(b) < 5:
        return {"n_with": len(a), "n_without": len(b), "median_with": None, "median_without": None, "ratio": None,
                "p_value": None}
    p = float(st.mannwhitneyu(a, b, alternative="two-sided").pvalue)
    mw, mo = float(a.median()), float(b.median())
    return {"n_with": len(a), "n_without": len(b), "median_with": mw, "median_without": mo,
            "mean_with": float(a.mean()), "mean_without": float(b.mean()),
            "ratio": mw / mo if mo > 0 else None, "p_value": p}


def _p_text(p: float | None) -> str:
    if p is None:
        return "мало данных"
    return "p < 0.001" if p < 0.001 else f"p = {p:.3f}"


@functools.lru_cache(maxsize=2)
def _stats_cached(version: str) -> dict:
    h = C.hourly_frame()
    h = h[h["inversion"].notna()]
    if h.empty:
        return {"ok": False, "note": "Нет погодных данных (core.weather_hourly) — статистика инверсий недоступна",
                "charts": []}
    inv = h["inversion"] == 1.0
    trap = inv & (h["wind_speed"] < TRAP_WIND_MS)
    hs = h[h["month"].isin(HEATING)]
    inv_hs = hs["inversion"] == 1.0
    trap_hs = inv_hs & (hs["wind_speed"] < TRAP_WIND_MS)

    hourly_all = _cmp(h.loc[inv, "pm25"], h.loc[~inv, "pm25"])
    hourly_hs = _cmp(hs.loc[inv_hs, "pm25"], hs.loc[~inv_hs, "pm25"])
    trap_cmp = _cmp(hs.loc[trap_hs, "pm25"], hs.loc[~trap_hs, "pm25"])

    d = C.daily_frame(h)
    dh = d[d["month"].isin(HEATING)]
    daily = _cmp(dh.loc[dh["inv_hours"] >= 12, "pm25"], dh.loc[dh["inv_hours"] == 0, "pm25"])

    m = h.groupby("month")
    share_inv = (m["inversion"].mean() * 100).reindex(range(1, 13))
    share_trap = (trap.groupby(h["month"]).mean() * 100).reindex(range(1, 13))
    pm_inv = h[inv].groupby("month")["pm25"].median().reindex(range(1, 13))
    pm_no = h[~inv].groupby("month")["pm25"].median().reindex(range(1, 13))
    by_hour = (hs.groupby("hour")["inversion"].mean() * 100).reindex(range(24))
    # PM2.5 by inversion strength (gradient bins), heating season
    bins = [-30, -8, -4, 0, 2, 4, 30]
    labels = ["< −8", "−8…−4", "−4…0", "0…2", "2…4", "> 4"]
    gb = hs.groupby(pd.cut(hs["grad"], bins, labels=labels), observed=False)["pm25"].median()
    rho = st.spearmanr(hs["grad"], hs["pm25"], nan_policy="omit")

    src = "Open-Meteo/CAMS + 850 гПа; " + (C.period_of(h["ts"]) or "")
    ratio = hourly_hs["ratio"]
    charts = [
        C.chart("bar", "Как часто воздух «заперт» инверсией", subtitle="доля часов с инверсией и «ловушкой» "
                "(инверсия + ветер < 1,5 м/с), по месяцам", unit="% часов", x=C.MONTHS_RU,
                series=[C.series("Инверсия", share_inv.round(1).tolist(), "warning"),
                        C.series("Ловушка: инверсия и штиль", share_trap.round(1).tolist(), "danger")], source=src),
        C.chart("bar", "Смог при инверсии и без неё", subtitle="медиана PM2.5 по месяцам", unit="мкг/м³",
                x=C.MONTHS_RU, series=[C.series("С инверсией", pm_inv.round(1).tolist(), "danger"),
                                       C.series("Без инверсии", pm_no.round(1).tolist(), "data")], source=src),
        C.chart("bar", "Чем сильнее инверсия, тем грязнее воздух",
                subtitle=f"медиана PM2.5 по силе инверсии (T850−T2м), отопительный сезон; Spearman ρ = "
                         f"{rho.statistic:.2f}, {_p_text(float(rho.pvalue))}", unit="мкг/м³",
                x=[f"{l} °C" for l in labels], series=[C.series("PM2.5", gb.round(1).tolist(), "danger")], source=src),
        C.chart("line", "Когда возникают инверсии", subtitle="доля часов с инверсией по часу суток, отопительный сезон",
                unit="%", x=list(range(24)), series=[C.series("Инверсия", by_hour.round(1).tolist(), "warning")],
                source=src),
    ]
    headline = None
    if ratio:
        headline = (f"Когда над городом инверсия, PM2.5 в отопительный сезон в {ratio:.1f} раза выше "
                    f"(медиана {hourly_hs['median_with']:.0f} против {hourly_hs['median_without']:.0f} мкг/м³).")
    return {
        "ok": True,
        "headline": headline,
        "share_inversion_hours": float(inv.mean()),
        "share_inversion_hours_heating": float(inv_hs.mean()) if len(hs) else None,
        "share_trap_hours_heating": float(trap_hs.mean()) if len(hs) else None,
        "pm25_inversion_all_hours": hourly_all,
        "pm25_inversion_heating_hours": hourly_hs,
        "pm25_trap_heating_hours": trap_cmp,
        "pm25_inversion_heating_days": daily,
        "spearman_gradient_pm25": {"rho": float(rho.statistic), "p_value": float(rho.pvalue)},
        "by_month": {"month": list(range(1, 13)), "inversion_pct": share_inv.tolist(), "trap_pct": share_trap.tolist()},
        "charts": charts,
        "pattern": {"text": headline or "", "stat": f"Mann–Whitney по суткам: {_p_text(daily['p_value'])}; "
                                                     f"n = {daily['n_with']}/{daily['n_without']} дней"},
        "method": "Инверсия: T850 > T2м; «ловушка»: инверсия + ветер < 1,5 м/с (WMO Beaufort 1); "
                  "медианы, Mann–Whitney U (часы и суточные средние), Spearman ρ",
        "sources": [C.src_ref("air", int(h["pm25"].notna().sum()), C.period_of(h["ts"])),
                    C.src_ref("weather", int(h["temp_850"].notna().sum()), C.period_of(h["ts"]))],
        "limitations": ["PM2.5 — модельные данные CAMS (≈ 40 км), локальные пики занижены",
                        "Инверсия определена по двум уровням (2 м и 850 гПа): приподнятые слабые инверсии не видны",
                        "Почасовые значения автокоррелированы — основной p-value берётся по суточным средним"],
    }


def stats() -> dict:
    return C.clean(_stats_cached(C.data_version()))
