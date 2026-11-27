"""Open-Meteo: air quality (CAMS), weather incl. 850 hPa (historical-forecast API), forecast, GloFAS river discharge.

Notes
-----
* Air quality: CAMS global, hourly; non-null history for Oskemen starts 2022-08 (earlier → all null).
* Weather: historical-forecast-api.open-meteo.com (best_match, high-res NWP archive) because it serves
  pressure-level variables; archive-api (ERA5) does not. Fallback for surface vars: archive-api.
* Inversion flag: temp_850 > temp_2m. Oskemen ground ≈ 280–300 m a.s.l. (Open-Meteo cell elevation 288 m),
  the 850 hPa surface is ≈ 1 450 m, i.e. ~1.15 km higher. In a neutral (dry-adiabatic, 9.8 K/km) or
  standard (6.5 K/km) atmosphere the 850 hPa air is 7–11 °C colder than at 2 m, so temp_850 > temp_2m
  means a strong temperature inversion in the lowest ~1.2 km — pollutants are trapped under it.
* River discharge: GloFAS v4 via flood-api.open-meteo.com, 0.05° grid. Cells chosen by scanning the
  grid around the city (see README): Irtysh above the Ulba confluence (49.925, 82.625; mean ≈ 760 m³/s,
  regulated by the Ust-Kamenogorsk HPP), Ulba near its mouth (49.975, 82.625; mean ≈ 116 m³/s),
  Irtysh below the confluence (49.975, 82.525; ≈ sum of both).
"""
from __future__ import annotations

from datetime import date, timedelta

import numpy as np
import pandas as pd

from app.etl.base import (OSK_LAT, OSK_LON, Ctx, Source, clip_range, connect, http_get, merge_csv, period_of,
                          quality_of, read_csv, save_payload, upsert_df, write_csv, write_meta)

AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
HF_URL = "https://historical-forecast-api.open-meteo.com/v1/forecast"
ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
FC_URL = "https://api.open-meteo.com/v1/forecast"
FLOOD_URL = "https://flood-api.open-meteo.com/v1/flood"

SOURCES = [
    Source("open_meteo_air", "Open-Meteo Air Quality (CAMS global), Оскемен", "api", AIR_URL, "ecology", "CC BY 4.0"),
    Source("open_meteo_weather", "Open-Meteo open data (AWS S3): ERA5 + GFS, погода и 850 гПа", "file",
           "https://registry.opendata.aws/open-meteo/", "ecology", "CC BY 4.0"),
    Source("open_meteo_forecast", "Open-Meteo Forecast 5 дней (погода, 850 гПа, CAMS)", "api", FC_URL, "ecology", "CC BY 4.0"),
    Source("open_meteo_flood", "Open-Meteo Flood API (GloFAS v4): Иртыш, Ульба", "api", FLOOD_URL, "water", "CC BY 4.0"),
]

AIR_VARS = {"pm2_5": "pm25", "pm10": "pm10", "sulphur_dioxide": "so2", "nitrogen_dioxide": "no2",
            "carbon_monoxide": "co", "ozone": "o3"}
AIR_RANGE = {"pm25": (0, 1500), "pm10": (0, 3000), "so2": (0, 5000), "no2": (0, 2000), "co": (0, 50000), "o3": (0, 1000)}
W_VARS = {"temperature_2m": "temp_2m", "temperature_850hPa": "temp_850", "wind_speed_10m": "wind_speed",
          "wind_direction_10m": "wind_dir", "surface_pressure": "pressure", "relative_humidity_2m": "humidity",
          "precipitation": "precip"}
W_RANGE = {"temp_2m": (-60, 50), "temp_850": (-60, 40), "wind_speed": (0, 60), "wind_dir": (0, 360),
           "pressure": (850, 1100), "humidity": (0, 100), "precip": (0, 200)}
RIVERS = {  # river id → (lat, lon) GloFAS cell
    "irtysh": (49.925, 82.625),
    "ulba": (49.975, 82.625),
    "irtysh_below_ulba": (49.975, 82.525),
}
AIR_START = date(2022, 8, 1)
WEATHER_START = date(2022, 1, 1)
FLOOD_START = date(1984, 1, 1)


def _chunks(start: date, end: date, days: int):
    d = start
    while d <= end:
        e = min(d + timedelta(days=days - 1), end)
        yield d, e
        d = e + timedelta(days=1)


def _hourly_df(js: dict, mapping: dict) -> pd.DataFrame:
    h = js.get("hourly", {})
    df = pd.DataFrame({"ts": pd.to_datetime(h.get("time", []), utc=True)})
    for k, v in mapping.items():
        df[v] = h.get(k, [None] * len(df))
    return df


# ───────────────────────────── air quality
def clean_air(df: pd.DataFrame) -> pd.DataFrame:
    for col, (lo, hi) in AIR_RANGE.items():
        df[col] = clip_range(df[col], lo, hi)
    df = df.dropna(subset=list(AIR_RANGE), how="all")
    df["station"] = "oskemen_center"
    df["source_id"] = "open_meteo_air"
    return df[["ts", "station", *AIR_RANGE, "source_id"]]


def fetch_air(ctx: Ctx) -> None:
    end = date.today()
    start = end - timedelta(days=7) if ctx.recent else AIR_START
    frames, fc = [], []
    for a, b in _chunks(start, end, 92):
        params = {"latitude": OSK_LAT, "longitude": OSK_LON, "hourly": ",".join(AIR_VARS),
                  "start_date": a.isoformat(), "end_date": b.isoformat(), "timezone": "UTC"}
        js = http_get(AIR_URL, params, ctx=ctx, cache=(b < end - timedelta(days=5)))
        save_payload("open_meteo_air", f"{AIR_URL}?{a}..{b}", {"meta": {k: js.get(k) for k in ("latitude", "longitude", "elevation")}, "n": len(js.get("hourly", {}).get("time", []))})
        frames.append(_hourly_df(js, AIR_VARS))
        ctx.say("fetch", f"CAMS {a}…{b}", rows=len(frames[-1]), source="open_meteo_air")
    df = clean_air(pd.concat(frames, ignore_index=True))
    now = pd.Timestamp.now(tz="UTC")
    past = df[df.ts <= now].copy()
    # forecast part (CAMS 5-day)
    js = http_get(AIR_URL, {"latitude": OSK_LAT, "longitude": OSK_LON, "hourly": ",".join(AIR_VARS),
                            "forecast_days": 5, "timezone": "UTC"}, ctx=ctx, cache=False)
    f = clean_air(_hourly_df(js, AIR_VARS))
    f = f[f.ts > now].drop(columns=["station"])
    f["fetched_at"] = now
    write_csv("air_forecast.csv", f)
    ctx.say("parse", "CAMS hourly parsed", rows=len(past), source="open_meteo_air")
    past["ts"] = past.ts.dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    if ctx.recent:
        merge_csv("air_hourly.csv.gz", past, ["ts", "station"])
    else:
        write_csv("air_hourly.csv.gz", past)


def load_air(c, ctx: Ctx) -> int:
    df = read_csv("air_hourly.csv.gz")
    n = upsert_df(c, "core.air_hourly", df, ["ts", "station"])
    q = quality_of(df, AIR_RANGE)
    from app.etl.base import update_source
    update_source(c, "open_meteo_air", rows=len(df), period=period_of(df.ts), quality=q,
                  status="offline_snapshot" if ctx.offline else "ok")
    ctx.say("load", f"core.air_hourly upserted, quality={q:.3f}", rows=len(df), source="open_meteo_air")
    try:
        f = read_csv("air_forecast.csv")
        c.execute("TRUNCATE core.air_forecast")
        upsert_df(c, "core.air_forecast", f, ["ts"])
    except FileNotFoundError:
        pass
    return n


# ───────────────────────────── weather
def clean_weather(df: pd.DataFrame, source_id: str) -> pd.DataFrame:
    for col, (lo, hi) in W_RANGE.items():
        if col not in df:
            df[col] = None
        df[col] = clip_range(df[col], lo, hi)
    df = df.dropna(subset=["temp_2m", "wind_speed"], how="all").copy()
    inv = df["temp_850"] > df["temp_2m"]
    df["inversion"] = inv.where(df["temp_850"].notna() & df["temp_2m"].notna())
    df["source_id"] = source_id
    if "blh" in df:
        df["blh"] = clip_range(df["blh"], 0, 6000)
    extra = [c for c in ("blh", "model") if c in df]
    return df[["ts", *W_RANGE, "inversion", "source_id", *extra]]


def _weather_chunk(a: date, b: date, ctx: Ctx, cache: bool) -> pd.DataFrame:
    params = {"latitude": OSK_LAT, "longitude": OSK_LON, "hourly": ",".join(W_VARS), "wind_speed_unit": "ms",
              "start_date": a.isoformat(), "end_date": b.isoformat(), "timezone": "UTC"}
    try:
        js = http_get(HF_URL, params, ctx=ctx, cache=cache, retries=7, base_sleep=3)
        return _hourly_df(js, W_VARS)
    except RuntimeError as e:
        ctx.say("fetch", f"historical-forecast failed for {a}…{b} ({str(e)[:80]}); fallback ERA5 archive (no 850 hPa)")
        p2 = dict(params, hourly=",".join(k for k in W_VARS if "hPa" not in k))
        js = http_get(ARCHIVE_URL, p2, ctx=ctx, cache=cache)
        return _hourly_df(js, {k: v for k, v in W_VARS.items() if "hPa" not in k})


def _uv_to_speed_dir(u: pd.Series, v: pd.Series) -> tuple[pd.Series, pd.Series]:
    spd = np.hypot(u, v)
    direc = (270.0 - np.degrees(np.arctan2(v, u))) % 360.0     # meteorological: where the wind comes FROM
    return spd, direc


def _rh_from_dew(t: pd.Series, td: pd.Series) -> pd.Series:
    a, b = 17.625, 243.04                                      # Magnus (Alduchov & Eskridge 1996)
    return (100 * np.exp(a * td / (b + td)) / np.exp(a * t / (b + t))).clip(0, 100)


def weather_from_s3(ctx: Ctx, first_era5: int | None = None, first_gfs: int | None = None) -> pd.DataFrame:
    """ERA5 (2022 → ~2 weeks ago) + GFS (2023-12 → +10 days) point series from s3://openmeteo."""
    from app.etl import om_s3
    say = lambda st, m, rows=None: ctx.say(st, m, rows=rows, source="open_meteo_weather")  # noqa: E731
    era_first = first_era5 if first_era5 is not None else 904                            # 2021-12-23
    E = pd.DataFrame({v: om_s3.read_series("copernicus_era5", v, OSK_LAT, OSK_LON, era_first, say=say)
                      for v in ["temperature_2m", "wind_u_component_10m", "wind_v_component_10m", "pressure_msl",
                                "dew_point_2m", "precipitation", "boundary_layer_height"]})
    if first_era5 is None or first_era5 <= 904:
        try:  # BLH chunks start 2023-12; earlier years live in yearly files
            yrs = [om_s3.read_year("copernicus_era5", "boundary_layer_height", y, OSK_LAT, OSK_LON) for y in (2022, 2023)]
            E["boundary_layer_height"] = E["boundary_layer_height"].combine_first(pd.concat(yrs).reindex(E.index))
        except Exception as ex:  # noqa: BLE001
            say("fetch", f"ERA5 BLH yearly files unavailable: {ex}")
    G = pd.DataFrame({v: om_s3.read_series("ncep_gfs013", v, OSK_LAT, OSK_LON, first_gfs, say=say)
                      for v in ["temperature_2m", "wind_u_component_10m", "wind_v_component_10m",
                                "relative_humidity_2m", "precipitation", "boundary_layer_height"]})
    G["temperature_850hPa"] = om_s3.read_series("ncep_gfs025", "temperature_850hPa", OSK_LAT, OSK_LON, first_gfs, say=say)
    G["pressure_msl"] = om_s3.read_series("ncep_gfs025", "pressure_msl", OSK_LAT, OSK_LON, first_gfs, say=say)
    e = pd.DataFrame(index=E.index)
    e["temp_2m"] = E.temperature_2m
    e["temp_850"] = np.nan
    e["wind_speed"], e["wind_dir"] = _uv_to_speed_dir(E.wind_u_component_10m, E.wind_v_component_10m)
    e["pressure"] = E.pressure_msl / 100.0          # ERA5 stores Pa → hPa
    e["humidity"] = _rh_from_dew(E.temperature_2m, E.dew_point_2m)
    e["precip"] = E.precipitation
    e["blh"] = E.boundary_layer_height
    e["model"] = "era5"
    g = pd.DataFrame(index=G.index)
    g["temp_2m"] = G.temperature_2m
    g["temp_850"] = G.temperature_850hPa
    g["wind_speed"], g["wind_dir"] = _uv_to_speed_dir(G.wind_u_component_10m, G.wind_v_component_10m)
    g["pressure"] = G.pressure_msl
    g["humidity"] = G.relative_humidity_2m
    g["precip"] = G.precipitation
    g["blh"] = G.boundary_layer_height.combine_first(E.boundary_layer_height.reindex(G.index))  # ERA5 BLH wins
    g.loc[E.index.intersection(G.index), "blh"] = E.boundary_layer_height.reindex(E.index.intersection(G.index))
    g["model"] = "gfs"
    g = g.dropna(subset=["temp_2m", "temp_850"])
    cut = g.index.min() if len(g) else pd.Timestamp.max.tz_localize("UTC")
    parts = [e[e.index < cut]] if len(e) else []
    df = pd.concat([*parts, g]).sort_index()
    df = df[~df.index.duplicated(keep="last")]
    df.index.name = "ts"
    return df.reset_index()


def fetch_weather(ctx: Ctx) -> None:
    now = pd.Timestamp.now(tz="UTC")
    if ctx.recent:
        # demo: forecast API (if not rate-limited) else last GFS chunks from S3 — last 7 days
        try:
            fc_vars = {**W_VARS, "boundary_layer_height": "blh"}
            js = http_get(FC_URL, {"latitude": OSK_LAT, "longitude": OSK_LON, "hourly": ",".join(fc_vars),
                                   "wind_speed_unit": "ms", "past_days": 7, "forecast_days": 1, "timezone": "UTC"},
                          ctx=ctx, cache=False, retries=1)
            df = _hourly_df(js, fc_vars)
            df["model"] = "best_match"
        except RuntimeError:
            from app.etl import om_s3
            last = om_s3.chunks("ncep_gfs025", "temperature_850hPa")[-2]
            df = weather_from_s3(ctx, first_era5=10**9, first_gfs=last)
        df = df[(df.ts <= now) & (df.ts > now - pd.Timedelta(days=7))]
        df = clean_weather(df, "open_meteo_weather")
        df["ts"] = df.ts.dt.strftime("%Y-%m-%dT%H:%M:%SZ")
        ctx.say("parse", "last 7 days hourly weather", rows=len(df), source="open_meteo_weather")
        merge_csv("weather_hourly.csv.gz", df, ["ts"])
        return
    df = weather_from_s3(ctx)
    df = df[df.ts >= pd.Timestamp(WEATHER_START.isoformat(), tz="UTC")]
    fut = df[(df.ts > now) & (df.ts <= now + pd.Timedelta(days=5))].copy()
    df = clean_weather(df[df.ts <= now].copy(), "open_meteo_weather")
    save_payload("open_meteo_weather", "s3://openmeteo/data/{copernicus_era5,ncep_gfs013,ncep_gfs025}",
                 {"rows": len(df), "models": df.model.value_counts().to_dict()})
    df["ts"] = df.ts.dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    write_csv("weather_hourly.csv.gz", df)
    ctx.say("parse", f"hourly weather {df.ts.min()} … {df.ts.max()}", rows=len(df), source="open_meteo_weather")
    if len(fut):
        fut = clean_weather(fut, "open_meteo_forecast")
        fut["fetched_at"] = now.isoformat()
        fut["ts"] = fut.ts.dt.strftime("%Y-%m-%dT%H:%M:%SZ")
        write_csv("weather_forecast.csv", fut)


def load_weather(c, ctx: Ctx) -> int:
    from app.etl.base import update_source
    df = read_csv("weather_hourly.csv.gz")
    df = df.drop_duplicates("ts", keep="last")
    df["inversion"] = df["inversion"].map({True: "true", False: "false", "True": "true", "False": "false"})
    n = upsert_df(c, "core.weather_hourly", df, ["ts"])
    q = quality_of(df, W_RANGE)
    update_source(c, "open_meteo_weather", rows=len(df), period=period_of(df.ts), quality=q,
                  status="offline_snapshot" if ctx.offline else "ok")
    ctx.say("load", f"core.weather_hourly upserted, quality={q:.3f}", rows=len(df), source="open_meteo_weather")
    return n


# ───────────────────────────── forecast
def fetch_forecast(ctx: Ctx) -> None:
    now = pd.Timestamp.now(tz="UTC")
    try:
        # boundary-layer height is a model feature of the NMU forecast — request it explicitly
        fc_vars = {**W_VARS, "boundary_layer_height": "blh"}
        js = http_get(FC_URL, {"latitude": OSK_LAT, "longitude": OSK_LON, "hourly": ",".join(fc_vars),
                               "wind_speed_unit": "ms", "forecast_days": 5, "timezone": "UTC"}, ctx=ctx, cache=False,
                      retries=1)
        save_payload("open_meteo_forecast", FC_URL, js)
        raw = _hourly_df(js, fc_vars)
        raw["model"] = "best_match"
    except RuntimeError as e:
        ctx.say("fetch", f"forecast API unavailable ({str(e)[:60]}); reading latest GFS run from s3://openmeteo")
        from app.etl import om_s3
        last = om_s3.chunks("ncep_gfs025", "temperature_850hPa")[-2]
        raw = weather_from_s3(ctx, first_era5=10**9, first_gfs=last)
    raw = raw[(raw.ts > now) & (raw.ts <= now + pd.Timedelta(days=5))]
    df = clean_weather(raw, "open_meteo_forecast")
    df["fetched_at"] = pd.Timestamp.now(tz="UTC").isoformat()
    df["ts"] = df.ts.dt.strftime("%Y-%m-%dT%H:%M:%SZ")
    ctx.say("parse", "5-day hourly forecast incl. 850 hPa", rows=len(df), source="open_meteo_forecast")
    write_csv("weather_forecast.csv", df)


def load_forecast(c, ctx: Ctx) -> int:
    from app.etl.base import update_source
    df = read_csv("weather_forecast.csv")
    df["inversion"] = df["inversion"].map({True: "true", False: "false", "True": "true", "False": "false"})
    c.execute("TRUNCATE core.weather_forecast")
    n = upsert_df(c, "core.weather_forecast", df, ["ts"])
    q = quality_of(df, W_RANGE)
    update_source(c, "open_meteo_forecast", rows=len(df), period=period_of(df.ts), quality=q,
                  status="offline_snapshot" if ctx.offline else "ok", last_fetched=str(df.fetched_at.iloc[0]))
    ctx.say("load", "core.weather_forecast replaced", rows=len(df), source="open_meteo_forecast")
    return n


# ───────────────────────────── rivers
def fetch_flood(ctx: Ctx) -> None:
    lats = ",".join(str(v[0]) for v in RIVERS.values())
    lons = ",".join(str(v[1]) for v in RIVERS.values())
    today = date.today()
    hist_start = today - timedelta(days=14) if ctx.recent else FLOOD_START
    hist = http_get(FLOOD_URL, {"latitude": lats, "longitude": lons, "daily": "river_discharge",
                                "start_date": hist_start.isoformat(), "end_date": today.isoformat()},
                    ctx=ctx, cache=False)
    fc = http_get(FLOOD_URL, {"latitude": lats, "longitude": lons, "daily": "river_discharge",
                              "forecast_days": 92}, ctx=ctx, cache=False)
    rows = []
    for (river, _), h, f in zip(RIVERS.items(), hist, fc):
        for t, v in zip(h["daily"]["time"], h["daily"]["river_discharge"]):
            rows.append((t, river, v, False))
        for t, v in zip(f["daily"]["time"], f["daily"]["river_discharge"]):
            if t > today.isoformat():
                rows.append((t, river, v, True))
    save_payload("open_meteo_flood", FLOOD_URL, {"cells": RIVERS, "grid": [(x["latitude"], x["longitude"]) for x in hist]})
    df = pd.DataFrame(rows, columns=["day", "river", "discharge", "is_forecast"])
    df["discharge"] = clip_range(df["discharge"], 0, 30000)
    df = df.dropna(subset=["discharge"])
    df["source_id"] = "open_meteo_flood"
    ctx.say("parse", "GloFAS daily discharge (3 cells)", rows=len(df), source="open_meteo_flood")
    if ctx.recent:
        merge_csv("river_daily.csv.gz", df, ["day", "river"])
    else:
        write_csv("river_daily.csv.gz", df)


def load_flood(c, ctx: Ctx) -> int:
    from app.etl.base import update_source
    df = read_csv("river_daily.csv.gz")
    df["is_forecast"] = df["is_forecast"].map({True: "true", False: "false", "True": "true", "False": "false"})
    n = upsert_df(c, "core.river_daily", df, ["day", "river"])
    q = quality_of(df, ["discharge"])
    update_source(c, "open_meteo_flood", rows=len(df), period=period_of(df.day), quality=q,
                  status="offline_snapshot" if ctx.offline else "ok")
    ctx.say("load", "core.river_daily upserted", rows=len(df), source="open_meteo_flood")
    return n


# ───────────────────────────── module protocol
PARTS = {
    "open_meteo_air": (fetch_air, load_air),
    "open_meteo_weather": (fetch_weather, load_weather),
    "open_meteo_forecast": (fetch_forecast, load_forecast),
    "open_meteo_flood": (fetch_flood, load_flood),
}


def write_source_meta() -> None:
    write_meta("open_meteo_flood", cells=RIVERS)
