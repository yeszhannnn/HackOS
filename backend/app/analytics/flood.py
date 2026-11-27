"""DEM-based river inundation for Oskemen (HAND method) + flood frequency (Gumbel) from GloFAS discharge.

DEM: AWS Terrain Tiles, Terrarium encoding (elev = R·256 + G + B/256 − 32768), zoom 12 (~24 m at 50° N),
mosaicked over ``BBOX`` once and cached to backend/data/snapshot/dem_oskemen.npz (offline demo works), then
averaged 2×2 to ~50 m cells.

Inundation, "Height Above Nearest Drainage" (Rennó et al. 2008, Remote Sens. Environ. 112:3469; Nobre et al.
2011, J. Hydrol. 404:13):
1. priority-flood depression filling and D8 flow directions (Barnes, Lehman & Mulla 2014, Computers &
   Geosciences 62:117);
2. flow accumulation; drainage cells = catchment ≥ DRAIN_KM2; main river = catchment ≥ MAIN_KM2;
3. HAND = elevation − elevation of the drainage cell the flow path reaches; the DEM water surface of the
   channel is taken as the *normal* river level;
4. a water rise of h metres floods cells with HAND ≤ h that are 8-connected to the main river.
Discharge → level: Manning's equation for a wide rectangular channel, h = (Q·n / (B·√S))^(3/5)
(Chow 1959, *Open-Channel Hydraulics*; n = 0.035 for natural major rivers, Chow Table 5-6). Width B and slope S
are measured on the DEM (wetted area of HAND < 0.5 m along the main river / river length; elevation drop / length).
Flood frequency: Gumbel (EV1) fit to annual maximum daily discharge (method of moments, Chow et al. 1988
*Applied Hydrology* §12.3) of core.river_daily (GloFAS v4 reanalysis, observed part only).
"""
from __future__ import annotations

import functools
import heapq
import io
import math
from pathlib import Path

import numpy as np
import pandas as pd

from app.analytics import common as C

BBOX = [82.40, 49.84, 82.86, 50.06]  # a bit wider than the map grid: river context upstream/downstream
ZOOM = 12
TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
CACHE = Path(__file__).resolve().parents[2] / "data" / "snapshot" / "dem_oskemen.npz"
DRAIN_KM2 = 40.0  # HAND relative to the main rivers only (creeks would flood whole ravines)
MAIN_KM2 = 40.0

PARAMS = {
    "manning_n": {"value": 0.035, "source": "Chow (1959) Open-Channel Hydraulics, Table 5-6 (natural major streams)"},
    "drain_threshold_km2": {"value": DRAIN_KM2, "source": "порог водосбора для дренажной сети HAND (Nobre et al. 2011)"},
    "m2_per_person": {"value": 18.0, "source": "Закон РК «О жилищных отношениях», ст. 75: 15–18 м² на человека "
                                              "(социальная норма) — для оценки жителей по площади этажей"},
    "floor_height_m": {"value": 3.0, "source": "типовая высота этажа жилого дома ≈ 3 м"},
}


# ───────────────────────────── DEM
def _deg2tile(lon: float, lat: float, z: int) -> tuple[float, float]:
    n = 2 ** z
    x = (lon + 180) / 360 * n
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return x, y


def _tile2deg(x: float, y: float, z: int) -> tuple[float, float]:
    n = 2 ** z
    lon = x / n * 360 - 180
    lat = math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n))))
    return lon, lat


def download_dem() -> dict:
    """Fetch Terrarium tiles for BBOX and cache them (run once, needs internet)."""
    import httpx
    from PIL import Image

    w, s, e, n = BBOX
    x0, y0 = _deg2tile(w, n, ZOOM)
    x1, y1 = _deg2tile(e, s, ZOOM)
    tx = range(int(x0), int(x1) + 1)
    ty = range(int(y0), int(y1) + 1)
    mos = np.zeros((len(ty) * 256, len(tx) * 256), np.float32)
    with httpx.Client(timeout=30) as cl:
        for j, y in enumerate(ty):
            for i, x in enumerate(tx):
                r = cl.get(TILE_URL.format(z=ZOOM, x=x, y=y))
                r.raise_for_status()
                a = np.asarray(Image.open(io.BytesIO(r.content)).convert("RGB"), np.float32)
                mos[j * 256:(j + 1) * 256, i * 256:(i + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
    # crop to bbox in pixel space
    px0, py0 = int((x0 - tx[0]) * 256), int((y0 - ty[0]) * 256)
    px1, py1 = int((x1 - tx[0]) * 256), int((y1 - ty[0]) * 256)
    dem = mos[py0:py1, px0:px1]
    # geographic coords of pixel rows/cols (Web Mercator rows → latitude per row)
    lons = np.array([_tile2deg(tx[0] + (px0 + i + 0.5) / 256, 0, ZOOM)[0] for i in range(dem.shape[1])])
    lats = np.array([_tile2deg(0, ty[0] + (py0 + j + 0.5) / 256, ZOOM)[1] for j in range(dem.shape[0])])
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(CACHE, dem_dm=np.round(dem * 10).astype(np.int32), lons=lons, lats=lats,
                        meta=np.array([f"terrarium z{ZOOM} bbox {BBOX}"]))
    return {"shape": dem.shape, "min": float(dem.min()), "max": float(dem.max())}


def load_dem() -> tuple[np.ndarray, np.ndarray, np.ndarray] | None:
    if not CACHE.exists():
        try:
            download_dem()
        except Exception:  # noqa: BLE001 — offline and no cache
            return None
    z = np.load(CACHE)
    dem = z["dem_dm"].astype(np.float32) / 10
    lons, lats = z["lons"], z["lats"]
    # 2×2 block mean → ~50 m cells
    h, w = (dem.shape[0] // 2) * 2, (dem.shape[1] // 2) * 2
    dem = dem[:h, :w].reshape(h // 2, 2, w // 2, 2).mean(axis=(1, 3))
    lons = lons[:w].reshape(-1, 2).mean(1)
    lats = lats[:h].reshape(-1, 2).mean(1)
    return dem, lons, lats


# ───────────────────────────── hydrology
_NB = [(-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1)]


def hydro(dem: np.ndarray, cell_km2: float) -> dict:
    """Priority-flood fill + D8 parents, flow accumulation, HAND."""
    H, W = dem.shape
    N = H * W
    flat = dem.ravel()
    filled = flat.astype(np.float64).copy()
    parent = np.full(N, -1, np.int64)
    seen = np.zeros(N, bool)
    order = np.empty(N, np.int64)
    pq: list = []
    for r in range(H):
        for c in (0, W - 1):
            i = r * W + c
            heapq.heappush(pq, (filled[i], i)); seen[i] = True
    for c in range(1, W - 1):
        for r in (0, H - 1):
            i = r * W + c
            heapq.heappush(pq, (filled[i], i)); seen[i] = True
    k = 0
    eps = 1e-4
    while pq:
        e, i = heapq.heappop(pq)
        order[k] = i; k += 1
        r, c = divmod(i, W)
        for dr, dc in _NB:
            rr, cc = r + dr, c + dc
            if 0 <= rr < H and 0 <= cc < W:
                j = rr * W + cc
                if not seen[j]:
                    seen[j] = True
                    filled[j] = max(filled[j], e + eps)
                    parent[j] = i
                    heapq.heappush(pq, (filled[j], j))
    acc = np.ones(N, np.float64)
    for i in order[::-1]:
        p = parent[i]
        if p >= 0:
            acc[p] += acc[i]
    acc_km2 = acc * cell_km2
    drain = acc_km2 >= DRAIN_KM2
    main = acc_km2 >= MAIN_KM2
    ref = np.arange(N)
    for i in order:  # parents are processed before children
        if not drain[i] and parent[i] >= 0:
            ref[i] = ref[parent[i]]
    hand = flat - flat[ref]
    bad = ~drain[ref]  # flow path ended on an edge cell, not on a drainage cell → nearest drainage cell
    if bad.any():
        from scipy import ndimage
        _, (ir, ic) = ndimage.distance_transform_edt(~drain.reshape(H, W), return_indices=True)
        nearest = (ir * W + ic).ravel()
        hand[bad] = flat[bad] - flat[nearest[bad]]
    hand = np.maximum(hand, 0)
    return {"hand": hand.reshape(H, W), "main": main.reshape(H, W), "drain": drain.reshape(H, W),
            "acc_km2": acc_km2.reshape(H, W)}


@functools.lru_cache(maxsize=1)
def model() -> dict | None:
    d = load_dem()
    if d is None:
        return None
    dem, lons, lats = d
    dx_km = abs(lons[1] - lons[0]) * 111.32 * math.cos(math.radians(lats.mean()))
    dy_km = abs(lats[1] - lats[0]) * 110.54
    cell_km2 = dx_km * dy_km
    hy = hydro(dem, cell_km2)
    main = hy["main"]
    # river geometry for the rating curve: wetted width & slope of the main river
    from scipy import ndimage
    lab, nl = ndimage.label(main, structure=np.ones((3, 3)))
    length_km = main.sum() * math.sqrt(cell_km2)  # 1 cell ≈ 1 cell length along the path
    wet = (hy["hand"] < 0.5) & ndimage.binary_dilation(main, iterations=12)
    width_m = wet.sum() * cell_km2 * 1e6 / max(length_km * 1000, 1)
    elev_main = dem[main]
    slope = max((np.percentile(elev_main, 95) - np.percentile(elev_main, 5)) / max(length_km * 1000, 1), 1e-4)
    return {"dem": dem, "lons": lons, "lats": lats, "cell_km2": cell_km2, **hy,
            "river_width_m": float(width_m), "river_slope": float(slope), "river_length_km": float(length_km),
            "normal_level_m": float(np.median(elev_main))}


# ───────────────────────────── inundation
def flood_mask(level_m: float) -> np.ndarray | None:
    m = model()
    if m is None:
        return None
    from scipy import ndimage
    cand = m["hand"] <= max(level_m, 0)
    lab, _ = ndimage.label(cand, structure=np.ones((3, 3)))
    ids = np.unique(lab[m["main"] & cand])
    ids = ids[ids > 0]
    mask = np.isin(lab, ids)
    if level_m > 0:
        mask &= ~(m["hand"] < 0.25)  # exclude the normal river bed itself (already water)
    return mask


def _rings(mask: np.ndarray, lons: np.ndarray, lats: np.ndarray, max_rings: int = 25) -> list:
    from shapely.geometry import box
    from shapely.ops import unary_union
    if not mask.any():
        return []
    dlon = abs(lons[1] - lons[0]) / 2
    dlat = abs(lats[1] - lats[0]) / 2
    boxes = []
    for r in range(mask.shape[0]):
        row = mask[r]
        if not row.any():
            continue
        d = np.diff(np.concatenate([[0], row.astype(np.int8), [0]]))
        for a, b in zip(np.where(d == 1)[0], np.where(d == -1)[0]):
            boxes.append(box(lons[a] - dlon, lats[r] - dlat, lons[b - 1] + dlon, lats[r] + dlat))
    geom = unary_union(boxes).simplify(0.0006, preserve_topology=True)
    polys = list(geom.geoms) if hasattr(geom, "geoms") else [geom]
    polys = sorted(polys, key=lambda p: -p.area)[:max_rings]
    return [[[round(x, 5), round(y, 5)] for x, y in p.exterior.coords] for p in polys if p.area > 0]


def _buildings_in(mask: np.ndarray, m: dict) -> tuple[int | None, float | None, int]:
    rows = C.q("""SELECT ST_X(ST_Centroid(geom)) lon, ST_Y(ST_Centroid(geom)) lat, area_m2, h
                  FROM core.buildings WHERE ST_Intersects(geom, ST_MakeEnvelope(%s, %s, %s, %s, 4326))""",
               (float(m["lons"].min()), float(m["lats"].min()), float(m["lons"].max()), float(m["lats"].max())))
    if not rows:
        return None, None, 0
    b = pd.DataFrame(rows)
    lons, lats = m["lons"], m["lats"]
    ci = np.clip(np.round((b["lon"].values - lons[0]) / (lons[1] - lons[0])).astype(int), 0, len(lons) - 1)
    ri = np.clip(np.round((b["lat"].values - lats[0]) / (lats[1] - lats[0])).astype(int), 0, len(lats) - 1)
    hit = mask[ri, ci]
    floors = np.maximum(1, np.round(pd.to_numeric(b["h"], errors="coerce").fillna(3.0).values / PARAMS["floor_height_m"]["value"]))
    floor_area = pd.to_numeric(b["area_m2"], errors="coerce").fillna(0).values * floors
    residents = float(floor_area[hit].sum() / PARAMS["m2_per_person"]["value"])
    return int(hit.sum()), residents, len(b)


@functools.lru_cache(maxsize=1)
def _area_curve() -> tuple[list, list]:
    m = model()
    levels = [0.5, 1, 1.5, 2, 3, 4, 5, 6]
    return levels, [float(flood_mask(l).sum() * m["cell_km2"]) for l in levels]


@functools.lru_cache(maxsize=32)
def _inundation_cached(level_dm: int, version: str) -> dict:
    level = level_dm / 10
    m = model()
    if m is None:
        return {"ok": False, "area_km2": None, "buildings": None, "residents_est": None, "polygon": [], "charts": [],
                "note": "Нет цифровой модели рельефа (нет интернета и кэша dem_oskemen.npz)"}
    mask = flood_mask(level)
    area = float(mask.sum() * m["cell_km2"])
    nb, res, ntot = _buildings_in(mask, m)
    levels, areas = _area_curve()
    charts = [C.chart("area", "Сколько земли уйдёт под воду", subtitle="площадь затопления при подъёме воды",
                      unit="км²", x=[f"+{l:g} м" for l in levels], series=[C.series("Площадь", areas, "data")],
                      source="Рельеф AWS Terrarium, метод HAND")]
    return {
        "ok": True, "level_m": level, "area_km2": area, "buildings": nb, "buildings_total_in_dem": ntot,
        "residents_est": res, "polygon": _rings(mask, m["lons"], m["lats"]), "charts": charts,
        "is_estimate": True,
        "normal_level_m_asl": m["normal_level_m"],
        "method": "HAND (высота над ближайшим водотоком) по рельефу Terrarium ~50 м, затопление связано с руслом",
        "limitations": ["Рельеф SRTM ±5–10 м по высоте, дамбы и насыпи могут быть не видны",
                        "Статичное заполнение без гидродинамики (скорость, длительность не моделируются)",
                        "Жители оценены по площади этажей зданий и норме 18 м²/чел"],
    }


def inundation(level_m: float) -> dict:
    """Area, buildings and residents flooded when the river rises ``level_m`` metres above its normal level."""
    return C.clean(_inundation_cached(int(round(max(0.0, min(level_m, 15.0)) * 10)), C.data_version()))


# ───────────────────────────── rating curve & frequency
def level_from_discharge(q: float, q_normal: float | None = None) -> dict:
    m = model()
    n = PARAMS["manning_n"]["value"]
    if m is None:
        return {"level_m": None}
    B, S = m["river_width_m"], m["river_slope"]
    if q_normal is None:
        r = C.q1("""SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY discharge) q FROM core.river_daily
                    WHERE river = 'irtysh_below_ulba' AND NOT is_forecast""")
        q_normal = float(r["q"]) if r and r["q"] else q
    depth = lambda qq: (qq * n / (B * math.sqrt(S))) ** 0.6  # noqa: E731
    return {"level_m": max(0.0, depth(q) - depth(q_normal)), "depth_m": depth(q), "q": q, "q_normal": q_normal,
            "width_m": B, "slope": S, "manning_n": n,
            "method": "Маннинг, широкое прямоугольное русло; ширина и уклон по рельефу"}


def _gumbel(am: np.ndarray) -> tuple[float, float]:
    beta = am.std(ddof=1) * math.sqrt(6) / math.pi
    mu = am.mean() - 0.5772 * beta
    return mu, beta


@functools.lru_cache(maxsize=2)
def _flood_risk_cached(version: str) -> dict:
    rows = C.q("SELECT day, river, discharge, is_forecast FROM core.river_daily WHERE discharge IS NOT NULL")
    if not rows:
        return {"ok": False, "note": "Нет данных о расходе рек (core.river_daily)", "charts": []}
    df = pd.DataFrame(rows)
    df["day"] = pd.to_datetime(df["day"])
    out, charts = {"ok": True, "rivers": {}}, []
    names = {"irtysh": "Иртыш (выше Ульбы)", "ulba": "Ульба", "irtysh_below_ulba": "Иртыш (ниже Ульбы)"}
    for river, g in df.groupby("river"):
        obs = g[~g["is_forecast"]]
        yrs = obs.groupby(obs["day"].dt.year)
        am = yrs["discharge"].max()[yrs["discharge"].count() >= 300]
        if len(am) < 8:
            continue
        mu, beta = _gumbel(am.values.astype(float))
        T = [2, 5, 10, 25, 50, 100]
        qT = {t: mu - beta * math.log(-math.log(1 - 1 / t)) for t in T}
        this_year = int(obs["day"].dt.year.max())
        cur = g[g["day"].dt.year == this_year]
        peak = float(cur["discharge"].max())
        F = math.exp(-math.exp(-(peak - mu) / beta))
        ret = 1 / max(1 - F, 1e-6)
        fc = g[g["is_forecast"]]
        info = {"name": names.get(river, river), "years": len(am), "mu": mu, "beta": beta,
                "return_levels_m3s": {str(t): v for t, v in qT.items()}, "this_year": this_year,
                "this_year_peak_m3s": peak, "this_year_return_period_yr": ret,
                "forecast_max_m3s": float(fc["discharge"].max()) if len(fc) else None,
                "mean_m3s": float(obs["discharge"].mean())}
        if river == "irtysh_below_ulba":
            info["level_rise_m"] = {str(t): level_from_discharge(v).get("level_m") for t, v in qT.items()}
        out["rivers"][river] = info
        charts.append(C.chart("bar", f"{names.get(river, river)}: годовые максимумы расхода", unit="м³/с",
                              x=[int(y) for y in am.index], series=[C.series("Макс. расход", am.round(0).tolist(), "data")],
                              subtitle=f"Gumbel: 1 раз в 100 лет ≈ {qT[100]:.0f} м³/с", source="GloFAS v4 (Open-Meteo)"))
    out["charts"] = charts
    out["method"] = "Годовые максимумы → распределение Гумбеля (метод моментов); уровень — по формуле Маннинга"
    return out


def flood_risk() -> dict:
    return C.clean(_flood_risk_cached(C.data_version()))


# ───────────────────────────── siting helper (used by scenarios)
@functools.lru_cache(maxsize=1)
def _built_mask(version: str) -> np.ndarray | None:
    m = model()
    rows = C.q("SELECT ST_X(ST_Centroid(geom)) lon, ST_Y(ST_Centroid(geom)) lat FROM core.buildings")
    if m is None or not rows:
        return None
    from scipy import ndimage
    lons, lats = m["lons"], m["lats"]
    bb = np.zeros(m["dem"].shape, bool)
    bl = np.array([[r["lon"], r["lat"]] for r in rows])
    ci = np.round((bl[:, 0] - lons[0]) / (lons[1] - lons[0])).astype(int)
    ri = np.round((bl[:, 1] - lats[0]) / (lats[1] - lats[0])).astype(int)
    v = (ci >= 0) & (ci < len(lons)) & (ri >= 0) & (ri < len(lats))
    bb[ri[v], ci[v]] = True
    return ndimage.binary_dilation(bb, iterations=5)


def candidate_sites(k: int, avoid: list[tuple[float, float]] | None = None, min_sep_km: float = 1.5,
                    r_min_km: float = 2.5, r_max_km: float = 9.0) -> list[dict]:
    """Flat, non-floodable land on the city edge, far from emission sources and existing buildings.
    Criteria: HAND > 6 m (above a +6 m flood), local slope < 5 %, 2.5–9 km from the centre, > 2 km from
    industrial sources, no building centroid within ~250 m (if core.buildings is loaded). Greedy max-min spread."""
    m = model()
    if m is None:
        return []
    from scipy import ndimage
    dem, lons, lats = m["dem"], m["lons"], m["lats"]
    cell_m = math.sqrt(m["cell_km2"]) * 1000
    gy, gx = np.gradient(dem, cell_m)
    slope = np.hypot(gx, gy)
    LON, LAT = np.meshgrid(lons, lats)
    kx = 111.32 * math.cos(math.radians(C.CITY["lat"]))
    dist = np.hypot((LON - C.CITY["lon"]) * kx, (LAT - C.CITY["lat"]) * 110.54)
    ok = (m["hand"] > 6) & (ndimage.uniform_filter(slope, 5) < 0.05) & (dist > r_min_km) & (dist < r_max_km)
    for lon, lat in avoid or []:
        ok &= np.hypot((LON - lon) * kx, (LAT - lat) * 110.54) > 2.0
    bmask = _built_mask(C.data_version())
    b = bmask is not None
    if b:
        ok &= ~bmask
    ok = ndimage.binary_erosion(ok, iterations=3)  # need a ~300 m wide plot
    cand = np.argwhere(ok)
    if len(cand) == 0:
        return []
    pts = np.column_stack([LON[ok], LAT[ok]])
    # prefer closer to the centre (shorter commute): start with the closest, then max-min spread
    d0 = dist[ok]
    chosen = [int(np.argmin(d0))]
    for _ in range(k - 1):
        dd = np.min(np.hypot((pts[:, None, 0] - pts[chosen][None, :, 0]) * kx,
                             (pts[:, None, 1] - pts[chosen][None, :, 1]) * 110.54), axis=1)
        score = np.where(dd >= min_sep_km, -d0, -1e9)
        j = int(np.argmax(score))
        if score[j] <= -1e9:
            break
        chosen.append(j)
    return [{"lon": round(float(pts[j, 0]), 5), "lat": round(float(pts[j, 1]), 5),
             "dist_center_km": round(float(d0[j]), 1), "elev_m": round(float(dem[ok][j]), 1),
             "hand_m": round(float(m["hand"][ok][j]), 1),
             "built_free_check": bool(b)} for j in chosen]
