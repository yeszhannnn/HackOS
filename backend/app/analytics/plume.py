"""Gaussian plume dispersion model for the point/area sources of Oskemen.

Method (all steps are textbook, no fitted magic numbers):
* Ground-level concentration of a continuous point source with ground reflection and reflections from the
  top of the mixing layer (image sources), Turner (1970) *Workbook of Atmospheric Dispersion Estimates*,
  US EPA AP-26, eq. 5.8; well-mixed limit C = Q/(√(2π)·u·σy·L) when σz > 1.6·L (Turner 1970, ch. 5).
* Pasquill–Gifford stability class from 10-m wind speed and insolation (solar elevation) by day, and from
  wind speed at night, Turner (1970) Table 2-1 / Pasquill (1961). A temperature inversion
  (T850 > T2m, see ``common.prepare_hourly``) forces stable classes E/F.
* Dispersion coefficients σy(x), σz(x): Briggs (1973) *urban* (McElroy–Pooler) curves, as tabulated in
  Hanna, Briggs & Hosker (1982) *Handbook on Atmospheric Diffusion*, DOE/TIC-11223, Table 4.5.
* Wind speed at release height: power law u(z)=u10·(z/10)^p, urban exponents of Irwin (1979),
  Atmos. Environ. 13:191.
* Plume rise: Briggs (1975) final-rise formulas as used in US EPA ISC3 (EPA-454/B-95-003b, §1.1.4):
  buoyancy flux F = g·v·d²·(Ts−Ta)/(4·Ts); neutral/unstable Δh = 21.425·F^¾/u (F<55) or 38.71·F^⅗/u;
  stable Δh = 2.6·(F/(u·s))^⅓, s = g/Ta·dθ/dz with dθ/dz = 0.020 K/m (E) and 0.035 K/m (F).
* Partial plume penetration of the inversion lid: P = 1.5 − (L − hs)/Δh, clipped to [0, 1]
  (Briggs 1984, in *Atmospheric Science and Power Production*, DOE/TIC-27601); only (1−P)·Q stays below L.
* Area/low sources (private coal-heated houses): ISC3 volume-source initial spreads σy0 = side/4.3,
  σz0 = h/2.15 (EPA-454/B-95-003b, Table 1-7) combined as √(σ²(x)+σ0²).

Limitations: steady state, flat terrain (the basin topography is represented only by the low mixing lid),
no chemistry/secondary PM, hourly-mean wind; calm winds (< 1 m/s) are clamped to 1 m/s, where the Gaussian
model is outside its validity range (Turner 1970).
"""
from __future__ import annotations

import functools
import json
import math
from datetime import datetime, timezone

import numpy as np
import pandas as pd

from app.analytics import common as C

G = 9.81
NX, NY = 120, 90

PARAMS = {
    "urban_p": {"value": {"A": .15, "B": .15, "C": .20, "D": .25, "E": .30, "F": .30},
                "source": "Irwin (1979) Atmos. Environ. 13:191, urban wind-profile exponents"},
    "dtheta_dz": {"value": {"E": 0.020, "F": 0.035}, "source": "Briggs (1975); US EPA ISC3 EPA-454/B-95-003b §1.1.4"},
    "mixing_height_m": {"value": {"A": 1500, "B": 1300, "C": 1000, "D": 800, "E": 400, "F": 250},
                        "is_estimate": True,
                        "source": "Типичные высоты слоя перемешивания: Seibert et al. (2000) Atmos. Environ. "
                                  "34:1001 (устойчивый ночной/зимний слой 100–400 м, дневной 1–2 км)"},
    "inversion_lid_m": {"value": 250, "is_estimate": True,
                        "source": "Зимний устойчивый пограничный слой в котловинах 100–400 м (Seibert et al. 2000); "
                                  "середина диапазона, параметр можно переопределить"},
    "stack_defaults": {"value": {"exit_velocity_ms": 15.0, "diameter_m": 5.0, "exit_temp_k": 420.0, "height_m": 100.0},
                       "is_estimate": True,
                       "source": "Типовые параметры дымовых труб угольных ТЭЦ (дымовые газы 120–160 °C, 10–20 м/с); "
                                 "применяются только если в core.objects.attrs нет фактических значений"},
    "area_defaults": {"value": {"height_m": 8.0, "side_m": 2000.0},
                      "is_estimate": True,
                      "source": "Частный сектор: высота печных труб 1–2-этажных домов ≈ 6–10 м; сторона квадрата "
                                "района, если не задан area_km2 в attrs"},
    "stove_ef_g_per_gj": {"value": {"pm25": 398.0, "pm10": 404.0},
                          "source": "EMEP/EEA air pollutant emission inventory guidebook 2019, 1.A.4 Small combustion, "
                                    "Tier 1, residential solid fuel (coal): PM2.5 398 g/GJ, PM10 404 g/GJ"},
    "coal_ncv_gj_t": {"value": 18.9, "source": "IPCC 2006 Guidelines Vol. 2 Table 1.2, sub-bituminous coal NCV 18.9 GJ/t"},
    "calm_ms": {"value": 1.0, "source": "Turner (1970): модель неприменима при ветре < 1 м/с, скорость ограничена снизу"},
}

SOURCE_KINDS = ("stack", "tets", "plant", "private_sector", "boiler", "boiler_house", "area")
KIND_RU = {"tets": "ТЭЦ", "plant": "завод", "stack": "труба", "private_sector": "частный сектор (печи)",
           "boiler": "котельная", "boiler_house": "котельная", "area": "площадной источник"}
AREA_KINDS = {"private_sector", "area"}


# ───────────────────────────── meteorology
def solar_elevation(ts: datetime, lat: float = C.CITY["lat"], lon: float = C.CITY["lon"]) -> float:
    """Solar elevation angle, degrees (NOAA low-precision algorithm)."""
    ts = ts.astimezone(timezone.utc)
    doy = ts.timetuple().tm_yday
    hr = ts.hour + ts.minute / 60
    g = 2 * math.pi / 365 * (doy - 1 + (hr - 12) / 24)
    decl = (0.006918 - 0.399912 * math.cos(g) + 0.070257 * math.sin(g) - 0.006758 * math.cos(2 * g)
            + 0.000907 * math.sin(2 * g) - 0.002697 * math.cos(3 * g) + 0.00148 * math.sin(3 * g))
    eqt = 229.18 * (0.000075 + 0.001868 * math.cos(g) - 0.032077 * math.sin(g) - 0.014615 * math.cos(2 * g)
                    - 0.040849 * math.sin(2 * g))
    tst = hr * 60 + eqt + 4 * lon
    ha = math.radians(tst / 4 - 180)
    la = math.radians(lat)
    cosz = math.sin(la) * math.sin(decl) + math.cos(la) * math.cos(decl) * math.cos(ha)
    return math.degrees(math.asin(max(-1.0, min(1.0, cosz))))


_DAY = [  # Turner (1970) Table 2-1: rows = wind class, cols = strong / moderate / slight insolation
    ("A", "B", "B"), ("B", "B", "C"), ("B", "C", "C"), ("C", "D", "D"), ("C", "D", "D")]
# mixed classes A-B, B-C, C-D resolved to the more stable letter (conservative for ground-level impact)
_NIGHT = ["F", "F", "E", "D", "D"]  # clear night (≤3/8 cloud) assumed: no cloud data in the feed


def stability_class(u10: float, elev_deg: float, inversion: bool | None) -> str:
    wc = 0 if u10 < 2 else 1 if u10 < 3 else 2 if u10 < 5 else 3 if u10 < 6 else 4
    if inversion:
        return "F" if u10 < 3 else "E" if u10 < 5 else "D"
    if elev_deg > 60:
        return _DAY[wc][0]
    if elev_deg > 35:
        return _DAY[wc][1]
    if elev_deg > 15:
        return _DAY[wc][2]
    if elev_deg > 0:
        return "D"  # low sun / transition hours
    return _NIGHT[wc]


def briggs_urban(x: np.ndarray, cls: str) -> tuple[np.ndarray, np.ndarray]:
    """Briggs (1973) urban σy, σz [m] for downwind distance x [m]."""
    if cls in ("A", "B"):
        return 0.32 * x / np.sqrt(1 + 0.0004 * x), 0.24 * x * np.sqrt(1 + 0.001 * x)
    if cls == "C":
        return 0.22 * x / np.sqrt(1 + 0.0004 * x), 0.20 * x
    if cls == "D":
        return 0.16 * x / np.sqrt(1 + 0.0004 * x), 0.14 * x / np.sqrt(1 + 0.0003 * x)
    return 0.11 * x / np.sqrt(1 + 0.0004 * x), 0.08 * x / np.sqrt(1 + 0.0015 * x)


def plume_rise(F: float, u: float, cls: str, ta_k: float) -> float:
    if F <= 0:
        return 0.0
    if cls in ("E", "F"):
        s = G / ta_k * PARAMS["dtheta_dz"]["value"][cls]
        return 2.6 * (F / (u * s)) ** (1 / 3)
    return 21.425 * F ** 0.75 / u if F < 55 else 38.71 * F ** 0.6 / u


# ───────────────────────────── sources
@functools.lru_cache(maxsize=2)
def _sources_cached(version: str, pollutant: str) -> tuple:
    rows = C.q("""SELECT id, kind, name, ST_X(geom) lon, ST_Y(geom) lat, attrs FROM core.objects
                  WHERE kind = ANY(%s) ORDER BY id""", (list(SOURCE_KINDS),))
    n_ps = sum(1 for r in rows if r["kind"] == "private_sector") or 1
    return tuple(_parse_source(r, pollutant, n_ps) for r in rows)


def _f(a: dict, *keys) -> float | None:
    for k in keys:
        v = a.get(k)
        if v is not None and v != "":
            try:
                return float(v)
            except (TypeError, ValueError):
                continue
    return None


def _parse_source(r: dict, pollutant: str, n_private: int = 1) -> dict:
    a = dict(r.get("attrs") or {})
    coal = _f(a, "coal_tpy_city")
    if r["kind"] == "private_sector" and coal and pollutant in ("pm25", "pm10"):
        # emission-factor method instead of ash mass (bottom ash mostly stays in the stove)
        ef = PARAMS["stove_ef_g_per_gj"]["value"][pollutant]
        a[f"{pollutant}_tpy"] = coal / n_private * PARAMS["coal_ncv_gj_t"]["value"] * ef / 1e6
    area = r["kind"] in AREA_KINDS
    sd, ad = PARAMS["stack_defaults"]["value"], PARAMS["area_defaults"]["value"]
    tpy = _f(a, f"{pollutant}_tpy", "pm_tpy" if pollutant in ("pm25", "pm10") else "_", "emission_tpy", "emissions_tpy")
    which = next((k for k in (f"{pollutant}_tpy", "pm_tpy", "emission_tpy", "emissions_tpy") if _f(a, k) is not None), None)
    h = _f(a, "stack_height_m", "height_m", "stack_height", "h")
    est = []
    if h is None:
        h = ad["height_m"] if area else sd["height_m"]
        est.append("height")
    src = {"id": r["id"], "kind": r["kind"], "name": r["name"], "lon": float(r["lon"]), "lat": float(r["lat"]),
           "height_m": h, "tpy": tpy, "tpy_field": which, "area": area}
    if area:
        side = math.sqrt(_f(a, "area_km2") * 1e6) if _f(a, "area_km2") else ad["side_m"]
        src.update(sy0=side / 4.3, sz0=h / 2.15, side_m=side)
        if not _f(a, "area_km2"):
            est.append("side")
    else:
        v = _f(a, "exit_velocity_ms", "exit_velocity")
        d = _f(a, "diameter_m", "stack_diameter_m")
        t = _f(a, "exit_temp_k")
        if t is None and _f(a, "exit_temp_c") is not None:
            t = _f(a, "exit_temp_c") + 273.15
        if v is None or d is None or t is None:
            est.append("exit")
        src.update(v=v or sd["exit_velocity_ms"], d=d or sd["diameter_m"], ts_k=t or sd["exit_temp_k"], sy0=0.0, sz0=0.0)
    src["estimated"] = est
    return src


def load_sources(pollutant: str = "pm25") -> list[dict]:
    """Sources with a known emission rate; if none has one, all sources (relative mode)."""
    srcs = [dict(s) for s in _sources_cached(C.data_version(), pollutant)]
    known = [s for s in srcs if s.get("tpy")]
    return known or srcs


# ───────────────────────────── core physics
def ground_conc(dx: np.ndarray, dy: np.ndarray, src: dict, q_gs: float, u10: float, cls: str, lid_m: float,
                ta_k: float, inversion: bool) -> tuple[np.ndarray, dict]:
    """Ground-level concentration [g/m³] at receptor offsets (dx east, dy north) [m] for wind *to* (ux, uy)."""
    info: dict = {}
    hs = src["height_m"]
    p = PARAMS["urban_p"]["value"][cls]
    u = max(PARAMS["calm_ms"]["value"], u10) * (max(hs, 10.0) / 10) ** p
    if src["area"]:
        dh = 0.0
    else:
        F = G * src["v"] * src["d"] ** 2 * (src["ts_k"] - ta_k) / (4 * src["ts_k"])
        dh = plume_rise(F, u, cls, ta_k)
    H = hs + dh
    frac_below = 1.0
    if H > lid_m:
        if hs >= lid_m:
            frac_below = 0.0
        else:
            P = min(1.0, max(0.0, 1.5 - (lid_m - hs) / max(dh, 1e-6)))
            frac_below = 1.0 - P
        H = min(H, lid_m * 0.98)
    info.update(H_eff_m=H, plume_rise_m=dh, u_release=u, frac_below_lid=frac_below)
    x, y = dx, dy  # already rotated: x along wind, y crosswind
    if src["area"]:  # virtual point source half a side upwind, so receptors inside the area are covered (ISC3 idea)
        x = x + src.get("side_m", 0.0) / 2
    out = np.zeros_like(x)
    m = x > 1.0
    if frac_below <= 0 or not m.any():
        return out, info
    xm = np.maximum(x[m], 50.0)
    sy, sz = briggs_urban(xm, cls)
    sy = np.sqrt(sy ** 2 + src["sy0"] ** 2)
    sz = np.sqrt(sz ** 2 + src["sz0"] ** 2)
    L = lid_m
    lat_term = np.exp(-0.5 * (y[m] / sy) ** 2)
    vert = np.zeros_like(xm)
    for n in range(-3, 4):
        vert += np.exp(-0.5 * ((2 * n * L - H) / sz) ** 2) + np.exp(-0.5 * ((2 * n * L + H) / sz) ** 2)
    c = q_gs * frac_below / (2 * math.pi * u * sy * sz) * lat_term * vert
    mixed = sz > 1.6 * L
    if mixed.any():
        c[mixed] = (q_gs * frac_below / (math.sqrt(2 * math.pi) * u * sy[mixed] * L) * lat_term[mixed])
    out[m] = c
    return out, info


def _grid_xy():
    w, s, e, n = C.CITY_BBOX
    lons = w + (np.arange(NX) + 0.5) * (e - w) / NX
    lats = n - (np.arange(NY) + 0.5) * (n - s) / NY  # row 0 = north edge
    LON, LAT = np.meshgrid(lons, lats)
    return LON, LAT


def _offsets(LON, LAT, src, wind_from_deg):
    kx = 111_320 * math.cos(math.radians(src["lat"]))
    ex = (LON - src["lon"]) * kx
    ny = (LAT - src["lat"]) * 110_540
    th = math.radians(wind_from_deg + 180)  # direction the wind blows TO
    ux, uy = math.sin(th), math.cos(th)
    return ex * ux + ny * uy, -ex * uy + ny * ux


def _latest_weather() -> dict | None:
    return C.q1("""SELECT ts, wind_speed, wind_dir, temp_2m, inversion FROM core.weather_hourly
                   WHERE wind_speed IS NOT NULL AND wind_dir IS NOT NULL ORDER BY ts DESC LIMIT 1""")


def _q_gs(src: dict, mode_abs: bool, kind_scale: dict | None, winter_factor: float) -> float:
    base = src["tpy"] * 1e6 / (365 * 24 * 3600) if mode_abs else 1.0
    if src["kind"] == "private_sector":
        base *= winter_factor  # 0 outside the heating season (stoves are not fired), see winter_factor()
    if kind_scale:
        base *= kind_scale.get(src["kind"], kind_scale.get(src["id"], 1.0))
    return base


def compute_grid(wind_dir_deg: float | None = None, wind_speed: float | None = None, emission_scale: float = 1.0,
                 inversion: bool | None = None, *, pollutant: str = "pm25", kind_scale: dict | None = None,
                 mixing_height_m: float | None = None, when: datetime | None = None,
                 sources: list[dict] | None = None) -> dict:
    """Ground-level concentration field over ``common.CITY_BBOX`` (120×90, row 0 = north, col 0 = west).

    Missing wind/inversion arguments are taken from the latest hour in core.weather_hourly.
    ``kind_scale`` multiplies emissions by source kind or id (e.g. {"tets": 0.6}) — used by scenarios.
    """
    srcs = sources if sources is not None else load_sources(pollutant)
    obs = _latest_weather() if (wind_dir_deg is None or wind_speed is None or inversion is None) else None
    met_src = "аргументы запроса"
    if obs:
        met_src = f"core.weather_hourly, {pd.Timestamp(obs['ts']).isoformat()}"
    wd = float(wind_dir_deg if wind_dir_deg is not None else (obs or {}).get("wind_dir") or 270.0)
    ws = float(wind_speed if wind_speed is not None else (obs or {}).get("wind_speed") or 2.0)
    inv = bool(inversion if inversion is not None else (obs or {}).get("inversion") or False)
    ta = float((obs or {}).get("temp_2m") or -10.0) + 273.15
    t = when or (pd.Timestamp(obs["ts"]).to_pydatetime() if obs else datetime.now(timezone.utc))
    elev = solar_elevation(t)
    cls = stability_class(ws, elev, inv)
    lid = float(mixing_height_m or (PARAMS["inversion_lid_m"]["value"] if inv else PARAMS["mixing_height_m"]["value"][cls]))
    mode_abs = bool(srcs) and all(s.get("tpy") for s in srcs)
    LON, LAT = _grid_xy()
    total = np.zeros_like(LON)
    out_src = []
    wf = winter_factor() if _is_heating(t) else 0.0  # private stoves burn only in the heating season
    for s in srcs:
        qg = _q_gs(s, mode_abs, kind_scale, wf) * emission_scale
        x, y = _offsets(LON, LAT, s, wd)
        c, info = ground_conc(x, y, s, qg, ws, cls, lid, ta, inv)
        c *= 1e6  # g/m³ → µg/m³
        total += c
        out_src.append({"id": s["id"], "name": s["name"], "kind": s["kind"], "lon": s["lon"], "lat": s["lat"],
                        "height_m": s["height_m"], "q_gs": qg, "max_ugm3": float(c.max()), **info,
                        "estimated_params": s["estimated"]})
    vals = total.ravel()
    return C.clean({
        "bbox": C.CITY_BBOX, "width": NX, "height": NY, "order": "row-major, row 0 = north, col 0 = west",
        "values": [round(float(v), 2 if mode_abs else 5) for v in vals],
        "max": float(vals.max()) if vals.size else 0.0,
        "unit": "мкг/м³" if mode_abs else "отн. ед.",
        "mode": "absolute" if mode_abs else "relative",
        "sources": out_src,
        "params": {"wind_dir_deg": wd, "wind_speed": ws, "inversion": inv, "stability_class": cls,
                   "mixing_height_m": lid, "solar_elevation_deg": elev, "ts": t.isoformat(), "met_source": met_src,
                   "pollutant": pollutant, "emission_scale": emission_scale,
                   "method": "Gaussian plume (Turner 1970), Pasquill–Gifford, Briggs urban σ, Briggs plume rise, "
                             "reflection from ground and inversion lid",
                   "note": None if srcs else "Нет источников в core.objects — поле пустое"},
    })


# ───────────────────────────── heating-season factor
def _is_heating(t: datetime) -> bool:
    return pd.Timestamp(t).tz_convert(C.LOCAL_TZ).month in (10, 11, 12, 1, 2, 3, 4)


@functools.lru_cache(maxsize=2)
def _winter_factor_cached(version: str) -> float:
    d = C.daily_frame()
    if d.empty or d["temp_mean"].notna().sum() < 300:
        return 12 / 7
    yearly = d.groupby(d.index.year)["temp_mean"].apply(lambda s: (s < 8).sum() if s.notna().sum() > 330 else np.nan)
    days = float(yearly.dropna().mean()) if yearly.notna().any() else 212.0
    return 365.0 / max(days, 120.0)


def winter_factor() -> float:
    """Private stoves burn their annual coal only in the heating season (days with mean T < 8 °C, the
    СП РК 2.04-01-2017 / СНиП 23-01-99 definition), so the heating-season emission rate = annual × 365/heating days.
    Heating days are counted from core.weather_hourly; 12/7 is used before weather data are loaded."""
    return _winter_factor_cached(C.data_version())


# ───────────────────────────── apportionment
@functools.lru_cache(maxsize=4)
def _contrib_cached(version: str, pollutant: str, kind_scale_key: str) -> tuple:
    srcs = load_sources(pollutant)
    if not srcs:
        return ()
    kind_scale = dict(json.loads(kind_scale_key)) if kind_scale_key else None
    h = C.hourly_frame()
    w = h[h["month"].isin([12, 1, 2]) & h["wind_speed"].notna() & h["wind_dir"].notna()]
    if w.empty:
        return ()
    step = max(1, len(w) // 360)
    w = w.iloc[::step]
    LON, LAT = _grid_xy()
    kx = 111_320 * math.cos(math.radians(C.CITY["lat"]))
    dist = np.hypot((LON - C.CITY["lon"]) * kx, (LAT - C.CITY["lat"]) * 110_540)
    rec = dist < 4000  # receptors: residential core within 4 km of the centre
    LONr, LATr = LON[rec], LAT[rec]
    mode_abs = all(s.get("tpy") for s in srcs)
    wf = winter_factor()
    acc = np.zeros(len(srcs))
    for r in w.itertuples():
        ws, wd = float(r.wind_speed), float(r.wind_dir)
        inv = bool(r.inversion == 1.0)
        ta = (r.temp_2m if r.temp_2m == r.temp_2m else -10.0) + 273.15
        cls = stability_class(ws, solar_elevation(r.ts.to_pydatetime()), inv)
        lid = PARAMS["inversion_lid_m"]["value"] if inv else PARAMS["mixing_height_m"]["value"][cls]
        for i, s in enumerate(srcs):
            x, y = _offsets(LONr, LATr, s, wd)
            c, _ = ground_conc(x, y, s, _q_gs(s, mode_abs, kind_scale, wf), ws, cls, lid, ta, inv)
            acc[i] += c.mean()
    tot = acc.sum()
    if tot <= 0:
        return ()
    return tuple((s["name"], s["kind"], s["id"], float(a / tot), float(a / len(w) * 1e6)) for s, a in zip(srcs, acc))


def source_contributions(pollutant: str = "pm25", kind_scale: dict | None = None) -> list[dict]:
    """Share of each source in the modelled ground-level concentration over the city core (r < 4 km),
    averaged over the winter (Dec–Feb) hours of core.weather_hourly — real wind, stability and inversion
    sequence. Feeds the "why" cause tree. Shares sum to 1."""
    key = json.dumps(sorted(kind_scale.items())) if kind_scale else ""
    rows = _contrib_cached(C.data_version(), pollutant, key)
    out = [{"name": n, "kind": k, "id": i, "share": round(sh, 4), "mean_ugm3": round(mu, 3)} for n, k, i, sh, mu in rows]
    return sorted(out, key=lambda r: -r["share"])


def contributions_by_kind(pollutant: str = "pm25") -> list[dict]:
    agg: dict[str, float] = {}
    for r in source_contributions(pollutant):
        agg[r["kind"]] = agg.get(r["kind"], 0.0) + r["share"]
    return sorted(({"name": KIND_RU.get(k, k), "kind": k, "share": round(v, 4)} for k, v in agg.items()),
                  key=lambda r: -r["share"])
