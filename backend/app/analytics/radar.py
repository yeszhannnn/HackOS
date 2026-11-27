"""Problem Radar: automatic detection of issues in the data.

1. Air episodes: daily mean PM2.5 robust z-score vs a centred 30-day rolling median and MAD
   (z = (x − median)/(1.4826·MAD), Iglewicz & Hoaglin 1993), episodes = consecutive days with z > 3.
2. Exceedances: days above WHO 2021 24-h AQG 15 µg/m³, annual mean vs AQG 5 µg/m³ (WHO Global Air Quality
   Guidelines 2021, Table 0.1); hours above the Kazakhstan PM2.5 ПДК м.р. 160 µg/m³ and days above ПДК с.с.
   35 µg/m³ (order МЗ РК № ҚР ДСМ-70, 02.08.2022; values consistent with Kazhydromet 2025 bulletin ratios).
3. Inversion trap share (from inversion.stats).
4. Regional / national indicator outliers: z-score across regions of the latest period; Theil–Sen slope sign
   (core.observations, uses core.indicators.higher_is_worse for the direction).
"""
from __future__ import annotations

import functools

import numpy as np
import pandas as pd
from scipy import stats as st

from app.analytics import common as C
from app.analytics import inversion as INV

WHO_24H, WHO_ANNUAL = 15.0, 5.0
PDK_MR, PDK_SS = 160.0, 35.0


def _sev(x: float) -> int:
    return int(max(0, min(100, round(x))))


@functools.lru_cache(maxsize=2)
def _detect_cached(version: str) -> list:
    out: list[dict] = []
    h = C.hourly_frame()
    d = C.daily_frame()
    if not d.empty and d["pm25"].notna().sum() > 60:
        pm = d["pm25"]
        med = pm.rolling(31, center=True, min_periods=10).median()
        mad = (pm - med).abs().rolling(31, center=True, min_periods=10).median()
        z = (pm - med) / (1.4826 * mad.replace(0, np.nan))
        flag = (z > 3).fillna(False)
        grp = (flag != flag.shift()).cumsum()
        eps = [g for _, g in pm[flag].groupby(grp[flag])]
        eps = sorted(eps, key=lambda g: g.index.max(), reverse=True)
        for g in eps[:3]:
            zz = float(z[g.index].max())
            out.append({"signal_id": f"air_episode_{g.index.min().date()}", "domain": "ecology",
                        "title": f"Всплеск смога {g.index.min():%d.%m.%Y}" + (f"–{g.index.max():%d.%m}" if len(g) > 1 else ""),
                        "severity": _sev(15 + 5 * zz + 40 * float(g.max()) / PDK_SS),
                        "evidence": {"days": len(g), "pm25_max_daily": float(g.max()), "robust_z": zz,
                                     "baseline_median": float(med[g.index].mean())},
                        "method": "Robust z-score (медиана/MAD, окно 31 день) по суточному PM2.5, z > 3"})
        last = h[h["ts"] > h["ts"].max() - np.timedelta64(365, "D")]
        dl = d[d.index > d.index.max() - pd.Timedelta(days=365)]
        annual = float(last["pm25"].mean())
        n_who = int((dl["pm25"] > WHO_24H).sum())
        out.append({"signal_id": "air_who_exceedance", "domain": "health",
                    "title": f"Воздух хуже нормы ВОЗ: {n_who} дней за год",
                    "severity": _sev(30 + 50 * min(1, annual / WHO_ANNUAL / 4) + n_who / 10),
                    "evidence": {"annual_mean_pm25": annual, "who_annual": WHO_ANNUAL, "ratio_to_who": annual / WHO_ANNUAL,
                                 "days_over_who_24h": n_who, "days_over_pdk_ss": int((dl["pm25"] > PDK_SS).sum()),
                                 "hours_over_pdk_mr": int((last["pm25"] > PDK_MR).sum()),
                                 "note": "CAMS (≈40 км) занижает местные пики — реальное число дней скорее больше"},
                    "method": "Сравнение с ВОЗ 2021 (15 сут / 5 год) и ПДК РК (160 м.р. / 35 с.с.)"})
        for col, name in (("so2", "SO₂"), ("no2", "NO₂")):
            if h[col].notna().sum() > 1000:
                w = h[h["month"].isin([11, 12, 1, 2])][col].median()
                s_ = h[h["month"].isin([6, 7, 8])][col].median()
                if s_ and w / s_ > 1.5:
                    out.append({"signal_id": f"air_{col}_winter", "domain": "ecology",
                                "title": f"{name} зимой в {w / s_:.1f} раза выше, чем летом",
                                "severity": _sev(30 + 10 * w / s_), "evidence": {"winter_median": float(w), "summer_median": float(s_)},
                                "method": "Сезонные медианы"})
    s = INV.stats()
    if s.get("ok") and s.get("pm25_trap_heating_hours", {}).get("ratio"):
        tr = s["pm25_trap_heating_hours"]
        out.append({"signal_id": "inversion_trap", "domain": "ecology",
                    "title": f"«Ловушка» инверсии: {s['share_trap_hours_heating'] * 100:.0f}% зимних часов, смог в {tr['ratio']:.1f} раза выше",
                    "severity": _sev(40 + 60 * s["share_trap_hours_heating"] + 10 * tr["ratio"]),
                    "evidence": {"share_trap_hours": s["share_trap_hours_heating"], "ratio": tr["ratio"],
                                 "p_value": s["pm25_inversion_heating_days"]["p_value"]},
                    "method": "Инверсия (T850 > T2м) + ветер < 1,5 м/с; Mann–Whitney"})
    out += _regional()
    return sorted(out, key=lambda r: -r["severity"])


def _regional() -> list:
    rows = C.q("""SELECT o.indicator, o.geo_code, o.period, o.value, i.name_ru, i.higher_is_worse, i.domain, i.unit
                  FROM core.observations o JOIN core.indicators i ON i.code = o.indicator WHERE o.value IS NOT NULL""")
    if not rows:
        return []
    df = pd.DataFrame(rows)
    out = []
    for ind, g in df.groupby("indicator"):
        if str(g["unit"].iloc[0]).startswith("чел"):
            continue  # absolute counts scale with region size — compare rates only
        hw = bool(g["higher_is_worse"].iloc[0])
        name, dom = g["name_ru"].iloc[0], g["domain"].iloc[0]
        latest = g[g["period"] == g["period"].max()]
        regions = latest[latest["geo_code"].str.startswith("KZ-")]
        if len(regions) >= 8:
            z = (regions["value"] - regions["value"].mean()) / regions["value"].std()
            for geo, zv, v in zip(regions["geo_code"], z, regions["value"]):
                bad = zv if hw else -zv
                if bad > 1.5:
                    out.append({"signal_id": f"reg_{ind}_{geo}", "domain": dom, "title": f"{name}: {geo} — выброс среди регионов",
                                "severity": _sev(40 + 15 * bad), "evidence": {"value": float(v), "z": float(zv), "geo": geo},
                                "method": "z-score между регионами, последний период"})
        for geo, gg in g.groupby("geo_code"):
            if geo not in ("KZ", "KZ-VOS") or len(gg) < 6:
                continue
            gg = gg.sort_values("period").tail(10)
            yrs = pd.to_datetime(gg["period"]).dt.year.values.astype(float)
            sl = st.theilslopes(gg["value"].values, yrs)[0]
            tau = st.kendalltau(yrs, gg["value"].values)
            if tau.pvalue < 0.05 and ((sl > 0) == hw):
                out.append({"signal_id": f"trend_{ind}_{geo}", "domain": dom,
                            "title": f"{name} ухудшается ({geo})", "severity": _sev(35 + 30 * abs(tau.statistic)),
                            "evidence": {"slope_per_year": float(sl), "kendall_tau": float(tau.statistic), "p": float(tau.pvalue)},
                            "method": "Theil–Sen + Mann–Kendall, 10 последних периодов"})
    return out


def detect() -> list:
    return C.clean(_detect_cached(C.data_version()))
