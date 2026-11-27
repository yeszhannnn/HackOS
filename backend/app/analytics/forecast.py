"""НМУ / high-pollution early warning for Oskemen (next 72 h).

Label: daily mean PM2.5 > 35 µg/m³ — the Kazakhstan daily-mean MPC (ПДК с.с.) for PM2.5
(Hygienic standards, order МЗ РК № ҚР ДСМ-70 of 02.08.2022; values 0.16 mg/m³ м.р. / 0.035 mg/m³ с.с. are
consistent with the ratios published in Kazhydromet bulletins, e.g. «Информационный бюллетень … 2025»,
https://kazhydromet.kz/uploads/calendar/269/year_file/6977408450a87byulleten-2025g-rus.pdf).
If that class is too rare in the data (< 3 % of days) the WHO 2021 24-h interim target IT-4 = 25 µg/m³ is used,
then the AQG 15 µg/m³ (WHO Global Air Quality Guidelines 2021, Table 0.1) — the threshold used is reported.

Model: logistic regression (statsmodels Logit, MLE; ridge-penalised GLM fallback on separation) on standardised
daily weather features — inversion hours, mean wind, min temperature, humidity, 24-h pressure tendency —
boundary-layer height (daily min, ERA5/GFS `blh`), plus yesterday's PM2.5 (model A, day +1). Days +2/+3 use model B without the lag (yesterday is unknown).
Hourly risk: a second logistic model on hourly weather (inversion, wind, T2m, gradient, humidity, hour of day).
Validation: chronological split (first 60 % of days train, last 40 % test — the test then holds a full heating season — no shuffling, no leakage);
AUC (Mann–Whitney), precision/recall at the Youden-J threshold chosen on the TRAIN set, episode hit rate,
Brier score, reliability (calibration) bins; compared with the persistence baseline "tomorrow = today".
"""
from __future__ import annotations

import functools
import warnings

import numpy as np
import pandas as pd
import statsmodels.api as sm
from scipy.stats import rankdata

from app.analytics import common as C

THRESHOLDS = [(35.0, "ПДК с.с. РК (35 мкг/м³)"), (25.0, "ВОЗ IT-4 (25 мкг/м³)"), (15.0, "ВОЗ AQG (15 мкг/м³)")]
FEAT_A = ["inv_hours", "wind_mean", "temp_min", "humidity", "dp", "blh_min", "pm25_lag1"]
FEAT_B = ["inv_hours", "wind_mean", "temp_min", "humidity", "dp", "blh_min"]
FEAT_H = ["inversion", "wind_speed", "temp_2m", "grad", "humidity", "blh", "hsin", "hcos"]
FEAT_RU = {"inv_hours": "часы инверсии", "wind_mean": "средний ветер", "temp_min": "мороз (мин. темп.)",
           "humidity": "влажность", "blh_min": "высота слоя перемешивания (мин.)", "blh": "высота слоя перемешивания", "dp": "изменение давления", "pm25_lag1": "смог вчера",
           "inversion": "инверсия", "wind_speed": "ветер", "temp_2m": "температура", "grad": "сила инверсии",
           "hsin": "час суток (sin)", "hcos": "час суток (cos)"}


# ───────────────────────────── small, dependency-free metrics
def auc(y: np.ndarray, p: np.ndarray) -> float | None:
    y = np.asarray(y, bool)
    n1, n0 = y.sum(), (~y).sum()
    if n1 == 0 or n0 == 0:
        return None
    r = rankdata(p)
    return float((r[y].sum() - n1 * (n1 + 1) / 2) / (n1 * n0))


def pr(y: np.ndarray, yhat: np.ndarray) -> tuple[float | None, float | None]:
    y, yhat = np.asarray(y, bool), np.asarray(yhat, bool)
    tp = (y & yhat).sum()
    prec = tp / yhat.sum() if yhat.sum() else None
    rec = tp / y.sum() if y.sum() else None
    return (float(prec) if prec is not None else None, float(rec) if rec is not None else None)


def episode_hit_rate(y: np.ndarray, yhat: np.ndarray) -> tuple[float | None, int]:
    """Share of episodes (runs of consecutive label days) with ≥ 1 warned day."""
    y, yhat = np.asarray(y, bool), np.asarray(yhat, bool)
    eps, hit, i = 0, 0, 0
    while i < len(y):
        if y[i]:
            j = i
            while j < len(y) and y[j]:
                j += 1
            eps += 1
            hit += int(yhat[i:j].any())
            i = j
        else:
            i += 1
    return (hit / eps if eps else None), eps


class Logit:
    def __init__(self, feats: list[str]):
        self.feats = feats

    def fit(self, X: pd.DataFrame, y: np.ndarray) -> "Logit":
        self.mu, self.sd = X[self.feats].mean(), X[self.feats].std().replace(0, 1)
        Z = sm.add_constant((X[self.feats] - self.mu) / self.sd, has_constant="add")
        self.pvalues = None
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            try:
                r = sm.Logit(y, Z).fit(disp=0, maxiter=200)
                if not np.all(np.isfinite(r.params)) or np.abs(r.params).max() > 30:
                    raise ValueError("separation")
                self.params, self.pvalues, self.method = r.params.values, r.pvalues.values, "Logit MLE"
            except Exception:  # noqa: BLE001
                r = sm.GLM(y, Z, family=sm.families.Binomial()).fit_regularized(alpha=0.01, L1_wt=0.0)
                self.params, self.method = np.asarray(r.params), "GLM Binomial, ridge α=0.01"
        return self

    def predict(self, X: pd.DataFrame) -> np.ndarray:
        Z = sm.add_constant((X[self.feats] - self.mu) / self.sd, has_constant="add").values
        return 1 / (1 + np.exp(-(Z @ self.params)))

    def odds_ratios(self) -> list[dict]:
        out = []
        for i, f in enumerate(self.feats):
            out.append({"feature": f, "label": FEAT_RU.get(f, f), "odds_ratio_per_sd": float(np.exp(self.params[i + 1])),
                        "p_value": float(self.pvalues[i + 1]) if self.pvalues is not None else None})
        return out


def youden(y: np.ndarray, p: np.ndarray) -> float:
    best, thr = -1.0, 0.5
    for t in np.unique(np.round(p, 3)):
        yh = p >= t
        tpr = (yh & y).sum() / max(y.sum(), 1)
        fpr = (yh & ~y).sum() / max((~y).sum(), 1)
        if tpr - fpr > best:
            best, thr = tpr - fpr, float(t)
    return thr


def build_daily() -> pd.DataFrame:
    d = C.daily_frame()
    if d.empty:
        return d
    d = d.copy()
    d["dp"] = d["pressure"].diff()
    d["pm25_lag1"] = d["pm25"].shift(1)
    full = d["wx_n"] >= 18
    d.loc[~full, "inv_hours"] = d.loc[~full, "inv_hours"] / d.loc[~full, "wx_n"].clip(lower=1) * 24
    return d


def _backtest(d: pd.DataFrame, feats: list[str], thr_pm: float) -> dict:
    dd = d.dropna(subset=feats + ["pm25"]).copy()
    y = (dd["pm25"] > thr_pm).values
    n = len(dd)
    cut = int(n * 0.6)  # test = last 40 % → contains a full heating season
    tr, te = dd.iloc[:cut], dd.iloc[cut:]
    ytr, yte = y[:cut], y[cut:]
    m = Logit(feats).fit(tr, ytr.astype(float))
    ptr, pte = m.predict(tr), m.predict(te)
    t = youden(ytr, ptr)
    yh = pte >= t
    prec, rec = pr(yte, yh)
    hit, n_eps = episode_hit_rate(yte, yh)
    bins = np.linspace(0, 1, 6)
    idx = np.clip(np.digitize(pte, bins) - 1, 0, 4)
    calib = [{"bin": f"{bins[i]:.1f}–{bins[i + 1]:.1f}", "pred": float(pte[idx == i].mean()) if (idx == i).any() else None,
              "obs": float(yte[idx == i].mean()) if (idx == i).any() else None, "n": int((idx == i).sum())} for i in range(5)]
    out = {"auc": auc(yte, pte), "precision": prec, "recall": rec, "episode_hit_rate": hit, "episodes": n_eps,
           "brier": float(np.mean((pte - yte) ** 2)), "base_rate_test": float(yte.mean()), "n_train": int(cut),
           "n_test": int(n - cut), "decision_threshold": t, "method": m.method,
           "train_period": f"{tr.index.min().date()}…{tr.index.max().date()}",
           "test_period": f"{te.index.min().date()}…{te.index.max().date()}", "calibration": calib}
    if "pm25_lag1" in feats:  # persistence baseline
        yp = (te["pm25_lag1"] > thr_pm).values
        bp, br = pr(yte, yp)
        out["baseline_persistence"] = {"auc": auc(yte, te["pm25_lag1"].values), "precision": bp, "recall": br}
    model = Logit(feats).fit(dd, y.astype(float))  # final model refit on all data for the forecast
    model.thr = t
    return {"metrics": out, "model": model}


def _choose_threshold(d: pd.DataFrame) -> tuple[float, str]:
    """ПДК с.с. 35 if ≥ 5 % of days exceed it; otherwise (CAMS ~40 km underestimates local smog) a *relative*
    episode: the 90th percentile of daily means of the series (top-10 % worst days), never below WHO AQG 15."""
    pm = d.dropna(subset=["inv_hours"])["pm25"].dropna()
    thr, lab = THRESHOLDS[0]
    if len(pm) and (pm > thr).mean() >= 0.05:
        return thr, lab
    p90 = float(np.percentile(pm, 90)) if len(pm) else 15.0
    return max(15.0, round(p90, 1)), f"10 % самых грязных дней ряда CAMS (P90 = {p90:.1f} мкг/м³)"


@functools.lru_cache(maxsize=2)
def _models_cached(version: str) -> dict | None:
    d = build_daily()
    if d.empty or d.dropna(subset=FEAT_A + ["pm25"]).shape[0] < 120:
        return None
    thr, lab = _choose_threshold(d)
    A = _backtest(d, FEAT_A, thr)
    B = _backtest(d, FEAT_B, thr)
    h = C.hourly_frame().copy()
    h["hsin"], h["hcos"] = np.sin(2 * np.pi * h["hour"] / 24), np.cos(2 * np.pi * h["hour"] / 24)
    hh = h.dropna(subset=FEAT_H + ["pm25"])
    yh = (hh["pm25"] > thr).values
    cut = int(len(hh) * 0.6)
    mh = Logit(FEAT_H).fit(hh.iloc[:cut], yh[:cut].astype(float))
    auc_h = auc(yh[cut:], mh.predict(hh.iloc[cut:]))
    mh_full = Logit(FEAT_H).fit(hh, yh.astype(float))
    return {"thr": thr, "thr_label": lab, "A": A, "B": B, "H": mh_full, "auc_hourly": auc_h, "n_days": len(d),
            "period": C.period_of(h["ts"]), "rows_air": int(h["pm25"].notna().sum())}


def _forecast_frame() -> pd.DataFrame:
    rows = C.q("""SELECT ts, temp_2m, temp_850, wind_speed, wind_dir, pressure, humidity, precip, blh, inversion
                  FROM core.weather_forecast
                  WHERE fetched_at = (SELECT max(fetched_at) FROM core.weather_forecast)
                    AND ts >= now() - interval '1 hour' ORDER BY ts LIMIT 96""")
    if not rows:
        return pd.DataFrame()
    f = C.prepare_hourly(pd.DataFrame(), pd.DataFrame(rows))
    return f.iloc[:72]


def _level(p: float) -> str:
    return "высокий" if p >= 0.6 else "средний" if p >= 0.3 else "низкий"


WEEKDAY_RU = ["понедельник", "вторник", "среду", "четверг", "пятницу", "субботу", "воскресенье"]


def nmu_forecast() -> dict:
    """72-h risk that the daily mean PM2.5 exceeds the threshold, with backtest and charts."""
    M = _models_cached(C.data_version())
    if M is None:
        return C.clean({"hours": [], "risk": [], "days": [], "charts": [], "backtest": {},
                        "summary": "Пока мало данных о воздухе и погоде, чтобы строить прогноз смога.",
                        "ok": False})
    f = _forecast_frame()
    out_hours, out_risk, days = [], [], []
    if not f.empty:
        f["hsin"], f["hcos"] = np.sin(2 * np.pi * f["hour"] / 24), np.cos(2 * np.pi * f["hour"] / 24)
        ff = f.dropna(subset=FEAT_H)
        out_hours = [t.isoformat() for t in ff["ts"]]
        out_risk = M["H"].predict(ff).round(3).tolist()
        fd = C.daily_frame(f)
        fd["inv_hours"] = fd["inv_hours"] / fd["wx_n"].clip(lower=1) * 24
        last_p = C.q1("SELECT pressure FROM core.weather_hourly WHERE pressure IS NOT NULL ORDER BY ts DESC LIMIT 24")
        recent = C.q("SELECT avg(pressure) p FROM core.weather_hourly WHERE ts > (SELECT max(ts) FROM core.weather_hourly) - interval '24 hours'")
        p_prev = recent[0]["p"] if recent and recent[0]["p"] is not None else (last_p or {}).get("pressure")
        fd["dp"] = fd["pressure"].diff()
        if p_prev is not None and len(fd):
            fd.iloc[0, fd.columns.get_loc("dp")] = fd["pressure"].iloc[0] - float(p_prev)
        lag = C.q1("""SELECT avg(pm25) v FROM core.air_hourly
                      WHERE ts > (SELECT max(ts) FROM core.air_hourly) - interval '24 hours'""")
        fd["pm25_lag1"] = float(lag["v"]) if lag and lag["v"] is not None else np.nan
        for i, (day, r) in enumerate(fd.iterrows()):
            if r[FEAT_B].isna().any():
                continue
            use_a = i == 0 and not np.isnan(r["pm25_lag1"])
            model = M["A"]["model"] if use_a else M["B"]["model"]
            p = float(model.predict(pd.DataFrame([r]))[0])
            days.append({"date": day.date().isoformat(), "risk": p, "level": _level(p), "warn": p >= model.thr,
                         "model": "A (погода + вчерашний PM2.5)" if use_a else "B (только погода)",
                         "inv_hours": float(r["inv_hours"]), "wind_mean": float(r["wind_mean"]),
                         "temp_min": float(r["temp_min"])})
    bt = M["A"]["metrics"]
    if days:
        worst = max(days, key=lambda x: x["risk"])
        wd = WEEKDAY_RU[pd.Timestamp(worst["date"]).weekday()]
        if worst["risk"] >= 0.6:
            summary = (f"Высокий риск смога в {wd} ({worst['risk'] * 100:.0f}%): инверсия и слабый ветер. "
                       f"Совет: людям с астмой и детям меньше гулять, предприятиям — режим НМУ, "
                       f"частному сектору — не топить сырым углём.")
        elif worst["risk"] >= 0.3:
            summary = (f"Средний риск смога в {wd} ({worst['risk'] * 100:.0f}%). "
                       f"Совет: проветривать днём, следить за предупреждениями.")
        else:
            summary = "Ближайшие 3 дня риск смога низкий: ветер разгоняет дым. Особых мер не нужно."
    else:
        summary = "Нет свежего прогноза погоды — оценить риск смога на 3 дня нельзя."
    charts = []
    if out_hours:
        charts.append(C.chart("area", "Риск смога по часам", subtitle=f"вероятность PM2.5 > {M['thr']:.0f} мкг/м³",
                              unit="%", x=out_hours, series=[C.series("Риск", [round(r * 100, 1) for r in out_risk],
                                                                      "danger")],
                              source="Open-Meteo прогноз → логистическая регрессия"))
    if days:
        charts.append(C.chart("bar", "Риск смога по дням", unit="%", x=[d["date"] for d in days],
                              series=[C.series("Риск", [round(d["risk"] * 100) for d in days], "warning")],
                              source=f"Порог: {M['thr_label']}"))
    cal = [c for c in bt["calibration"] if c["n"]]
    charts.append(C.chart("line", "Проверка на прошлом: прогноз сбывается?",
                          subtitle=f"калибровка на тесте {bt['test_period']}, AUC = {bt['auc']:.2f}" if bt["auc"] else
                          "калибровка", unit="%", x=[c["bin"] for c in cal],
                          series=[C.series("Предсказано", [round((c["pred"] or 0) * 100) for c in cal], "ai"),
                                  C.series("Случилось", [round((c["obs"] or 0) * 100) for c in cal], "data")],
                          source="Бэктест: обучение на ранних 60 % дней, проверка на поздних 40 %"))
    ors = M["A"]["model"].odds_ratios()
    charts.append(C.chart("bar", "Что сильнее всего влияет на смог",
                          subtitle="во сколько раз растут шансы смога при +1 стандартном отклонении фактора",
                          x=[o["label"] for o in ors], series=[C.series("Отношение шансов", [round(o["odds_ratio_per_sd"], 2) for o in ors], "ai")],
                          source="Логистическая регрессия, statsmodels"))
    return C.clean({
        "ok": True, "hours": out_hours, "risk": out_risk, "days": days, "summary": summary, "charts": charts,
        "threshold_ugm3": M["thr"], "threshold_label": M["thr_label"],
        "backtest": {**bt, "auc_model_b": M["B"]["metrics"]["auc"], "auc_hourly": M["auc_hourly"]},
        "coefficients": ors,
        "receipt": {
            "data": [C.src_ref("air", M["rows_air"], M["period"]), C.src_ref("weather", None, M["period"]),
                     C.src_ref("forecast")],
            "pattern": {"text": "Смог бывает, когда инверсия держит дым, а ветра нет",
                        "stat": f"AUC {bt['auc']:.2f} на тесте ({bt['n_test']} дней)" if bt["auc"] else ""},
            "confidence": {"value": float(bt["auc"] or 0.5),
                           "method": "Логистическая регрессия, хронологический бэктест 60/40, AUC",
                           "limitations": ["PM2.5 — модель CAMS (≈40 км), занижает местный смог: порог относительный (P90 ряда)",
                                           "Прогноз погоды сам по себе неточен на 3-й день",
                                           "Модель не знает о выбросах заводов в конкретный день"]},
        },
    })
