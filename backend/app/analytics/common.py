"""Shared helpers for the analytics models: DB access, cached frames, JSON cleaning, ChartSpec builders.

Every model in this package reads data only through these helpers so that
* results are cached per *data version* (row counts + last timestamps), not forever;
* tests can monkeypatch ``hourly_frame`` / ``data_version`` with synthetic fixtures
  (synthetic data never ships: it exists only in ``backend/tests``).
"""
from __future__ import annotations

import functools
import math
import time
from datetime import date, datetime
from typing import Any, Iterable

import numpy as np
import pandas as pd

from app import db

CITY = {"name": "Оскемен", "lat": 49.948, "lon": 82.628}
# map/plume grid bbox [west, south, east, north] — covers the city, the industrial north-east and both river banks
CITY_BBOX = [82.46, 49.86, 82.80, 50.04]
LOCAL_TZ = "Asia/Almaty"  # Oskemen local time (UTC+5 since 2024-03-01, tzdata handles history)

SRC = {  # SourceRef shells for receipts
    "air": {"id": "open_meteo_air", "name": "Open-Meteo Air Quality (CAMS), Оскемен",
            "url": "https://open-meteo.com/en/docs/air-quality-api"},
    "weather": {"id": "open_meteo_weather", "name": "Open-Meteo погода + температура на 850 гПа",
                "url": "https://open-meteo.com/en/docs/historical-forecast-api"},
    "forecast": {"id": "open_meteo_forecast", "name": "Open-Meteo прогноз погоды",
                 "url": "https://open-meteo.com/en/docs"},
    "river": {"id": "open_meteo_flood", "name": "GloFAS v4 (Open-Meteo Flood API): Иртыш, Ульба",
              "url": "https://open-meteo.com/en/docs/flood-api"},
    "dem": {"id": "aws_terrarium", "name": "Рельеф AWS Terrain Tiles (Terrarium, SRTM/GMTED)",
            "url": "https://registry.opendata.aws/terrain-tiles/"},
    "objects": {"id": "core_objects", "name": "Источники выбросов Оскемена (core.objects)"},
    "buildings": {"id": "osm_buildings", "name": "Здания OpenStreetMap (core.buildings)",
                  "url": "https://www.openstreetmap.org"},
    "obs": {"id": "stat_gov_kz", "name": "Бюро национальной статистики РК", "url": "https://stat.gov.kz"},
}


# ───────────────────────────── DB
def _ensure_pool() -> None:
    if db.pool.closed:
        db.pool.open(wait=True, timeout=5)


def q(sql: str, params: tuple | dict | None = None) -> list[dict]:
    """Parameterised SELECT; returns [] if the table does not exist yet or the DB is down."""
    try:
        _ensure_pool()
        return db.fetch_all(sql, params)
    except Exception:  # noqa: BLE001 — analytics must degrade gracefully while data is loading
        return []


def q1(sql: str, params: tuple | dict | None = None) -> dict | None:
    rows = q(sql, params)
    return rows[0] if rows else None


_VER: dict[str, Any] = {"t": 0.0, "v": ""}


def data_version() -> str:
    """Cheap fingerprint of the loaded data; re-read at most every 30 s. Used as lru_cache key."""
    now = time.monotonic()
    if now - _VER["t"] < 30 and _VER["v"]:
        return _VER["v"]
    r = q1("""SELECT (SELECT count(*) FROM core.air_hourly) a, (SELECT max(ts) FROM core.air_hourly) at,
                     (SELECT count(*) FROM core.weather_hourly) w, (SELECT max(ts) FROM core.weather_hourly) wt,
                     (SELECT count(*) FROM core.objects) o, (SELECT count(*) FROM core.observations) ob,
                     (SELECT count(*) FROM core.river_daily) r""")
    extra = q1("SELECT count(*) n, max(fetched_at) f FROM core.weather_forecast") or {}
    b = q1("SELECT count(*) n FROM core.buildings") or {}
    _VER.update(t=now, v=f"{r}|{extra}|{b}")
    return _VER["v"]


# ───────────────────────────── frames
@functools.lru_cache(maxsize=2)
def _hourly_cached(version: str) -> pd.DataFrame:
    air = pd.DataFrame(q("""SELECT ts, avg(pm25) pm25, avg(pm10) pm10, avg(so2) so2, avg(no2) no2, avg(co) co, avg(o3) o3
                            FROM core.air_hourly GROUP BY ts ORDER BY ts"""))
    wx = pd.DataFrame(q("""SELECT ts, temp_2m, temp_850, wind_speed, wind_dir, pressure, humidity, precip, blh, inversion
                           FROM core.weather_hourly ORDER BY ts"""))
    return prepare_hourly(air, wx)


def prepare_hourly(air: pd.DataFrame, wx: pd.DataFrame) -> pd.DataFrame:
    """Outer-join air + weather on UTC hour and add derived columns (local hour/month, gradient, inversion)."""
    cols_air = ["pm25", "pm10", "so2", "no2", "co", "o3"]
    cols_wx = ["temp_2m", "temp_850", "wind_speed", "wind_dir", "pressure", "humidity", "precip", "blh", "inversion"]
    if "blh" not in wx.columns and not wx.empty:
        wx = wx.assign(blh=np.nan)
    if air.empty:
        air = pd.DataFrame(columns=["ts", *cols_air])
    if wx.empty:
        wx = pd.DataFrame(columns=["ts", *cols_wx])
    for d in (air, wx):
        d["ts"] = pd.to_datetime(d["ts"], utc=True)
    df = pd.merge(air, wx, on="ts", how="outer").sort_values("ts").reset_index(drop=True)
    for c in cols_air + cols_wx[:-1]:
        df[c] = pd.to_numeric(df[c], errors="coerce").astype(float)
    df["grad"] = df["temp_850"] - df["temp_2m"]  # >0 ⇒ inversion in the lowest ~1.2 km
    inv = df["inversion"].astype("object")
    derived = (df["grad"] > 0).where(df["grad"].notna())
    df["inversion"] = pd.Series(np.where(inv.isna(), derived, inv), index=df.index).astype(float)
    local = df["ts"].dt.tz_convert(LOCAL_TZ)
    df["hour"] = local.dt.hour
    df["month"] = local.dt.month
    df["year"] = local.dt.year
    df["date"] = local.dt.date
    return df


def hourly_frame() -> pd.DataFrame:
    """Merged hourly air+weather frame (cached per data version). Tests monkeypatch this."""
    return _hourly_cached(data_version())


@functools.lru_cache(maxsize=2)
def _daily_cached(version: str) -> pd.DataFrame:
    return _daily(hourly_frame())


def daily_frame(h: pd.DataFrame | None = None) -> pd.DataFrame:
    """Daily aggregates (local dates). Without an argument: cached for the loaded data (do not mutate)."""
    return _daily_cached(data_version()) if h is None else _daily(h)


def _daily(h: pd.DataFrame) -> pd.DataFrame:
    if h.empty:
        return pd.DataFrame()
    g = h.groupby("date")
    d = pd.DataFrame({
        "pm25": g["pm25"].mean(), "pm25_n": g["pm25"].count(), "so2": g["so2"].mean(), "no2": g["no2"].mean(),
        "co": g["co"].mean(), "inv_hours": g["inversion"].sum(min_count=1), "wind_mean": g["wind_speed"].mean(),
        "temp_min": g["temp_2m"].min(), "temp_mean": g["temp_2m"].mean(), "humidity": g["humidity"].mean(),
        "pressure": g["pressure"].mean(), "blh_min": g["blh"].min(), "blh_mean": g["blh"].mean(), "grad_max": g["grad"].max(), "wx_n": g["temp_2m"].count(),
        "calm_hours": (h["wind_speed"] < 1.5).where(h["wind_speed"].notna()).groupby(h["date"]).sum(min_count=1),
    })
    d.index = pd.to_datetime(d.index)
    d["month"] = d.index.month
    d.loc[d["pm25_n"] < 18, "pm25"] = np.nan  # a day needs ≥ 75 % valid hours (WHO/EEA completeness rule)
    return d


# ───────────────────────────── JSON
def _num(x: float) -> float | int | None:
    if x is None or not math.isfinite(x):
        return None
    if x == 0:
        return 0
    a = abs(x)
    if a >= 1000:
        return round(x)
    if a >= 100:
        return round(x, 1)
    if a >= 1:
        return round(x, 2)
    return float(f"{x:.3g}")


def clean(o: Any) -> Any:
    """Recursively convert numpy/pandas types to JSON-safe Python, NaN → None, sensible rounding."""
    if isinstance(o, dict):
        return {str(k): clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple, set)):
        return [clean(v) for v in o]
    if isinstance(o, np.ndarray):
        return [clean(v) for v in o.tolist()]
    if isinstance(o, (bool, np.bool_)):
        return bool(o)
    if isinstance(o, (int, np.integer)):
        return int(o)
    if isinstance(o, (float, np.floating)):
        return _num(float(o))
    if isinstance(o, (pd.Timestamp, datetime)):
        return o.isoformat()
    if isinstance(o, date):
        return o.isoformat()
    if o is pd.NaT:
        return None
    return o


# ───────────────────────────── ChartSpec builders
def chart(kind: str, title: str, *, x: Iterable | None = None, series: list[dict] | None = None, unit: str | None = None,
          subtitle: str | None = None, source: str | None = None, **extra) -> dict:
    c: dict[str, Any] = {"kind": kind, "title": title}
    if subtitle:
        c["subtitle"] = subtitle
    if unit:
        c["unit"] = unit
    if x is not None:
        c["x"] = list(x)
    if series is not None:
        c["series"] = series
    if source:
        c["source"] = source
    c.update(extra)
    return c


def series(name: str, data: Iterable, tone: str | None = None) -> dict:
    s = {"name": name, "data": list(data)}
    if tone:
        s["tone"] = tone
    return s


def metric(label: str, value: float, unit: str | None = None, *, tone: str | None = None, delta: float | None = None,
           source: str | None = None, is_estimate: bool | None = None) -> dict:
    m: dict[str, Any] = {"label": label, "value": value}
    for k, v in (("unit", unit), ("tone", tone), ("delta", delta), ("source", source), ("is_estimate", is_estimate)):
        if v is not None:
            m[k] = v
    return m


def period_of(ts: pd.Series) -> str | None:
    ts = ts.dropna()
    if ts.empty:
        return None
    return f"{pd.Timestamp(ts.min()).date()}…{pd.Timestamp(ts.max()).date()}"


def src_ref(key: str, rows: int | None = None, period: str | None = None) -> dict:
    s = dict(SRC[key])
    if rows is not None:
        s["rows"] = int(rows)
    if period:
        s["period"] = period
    return s


MONTHS_RU = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"]


def city_population() -> tuple[float, dict]:
    """Oskemen population from core.observations, else documented default."""
    r = q1("""SELECT value, period, source_id FROM core.observations WHERE indicator = 'population'
              AND geo_code IN ('oskemen', 'KZ-OSK', 'ust_kamenogorsk') ORDER BY period DESC LIMIT 1""")
    if r and r["value"]:
        return float(r["value"]), {"value": float(r["value"]), "source": r["source_id"], "period": str(r["period"]),
                                   "is_estimate": False}
    return POP_DEFAULT["value"], POP_DEFAULT


POP_DEFAULT = {
    "value": 370_000.0,
    "source": "Бюро нацстатистики РК: численность населения г. Усть-Каменогорск ≈ 0,37 млн (2024); "
              "используется, пока в core.observations нет строки population/oskemen",
    "is_estimate": True,
}
