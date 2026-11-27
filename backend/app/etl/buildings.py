"""Building footprints of Oskemen — Microsoft GlobalMLBuildingFootprints (ODbL), quadkey 121312303.

Pipeline: tile (geojsonl.csv.gz) → clip to the urban area → drop sheds (< 30 m²) → simplify (0.6 m)
→ round coords to 6 decimals → estimate height → snapshot (buildings.csv.gz) → core.buildings
→ frontend/public/data/oskemen_buildings.geojson (urban core, size-capped).

Height model (deterministic, flagged h_est=true; Microsoft gives no heights for KZ, height = -1):
  * footprint area A (m², UTM 44N) and minimum-rotated-rectangle width W / length L
  * local context: mean footprint area of buildings in the same 250 m grid cell (Ā)
  floors =
    1  if A < 120                                    (private houses, garages)
    2  if A < 300
    panel block (W 9–18 m, L/W ≥ 2.5, A ≥ 300):  5 floors if L < 70 m, else 9 floors   (Soviet series 1-464,
                                                   1-467 etc. are 5 or 9 storeys; long blocks → 9)
    A ≥ 3000 → industrial/commercial hall: h = 12 m
    else 3 floors if Ā < 250 (low-rise district) else 4 floors
  h = floors × 3.0 m + 1.0 m (roof/plinth).
This is an estimate for visualisation and exposure counts only, never presented as a measurement.
"""
from __future__ import annotations

import gzip
import io
import json
from pathlib import Path

import numpy as np
import pandas as pd
from shapely import wkt as shp_wkt
from shapely.geometry import Polygon, mapping, shape
from shapely.ops import transform

from app.etl.base import FRONT_DATA, ON_VERCEL, Ctx, Source, connect, http_get, quality_of, read_csv, update_source, upsert_df, write_csv

TILE_URL = ("https://minedbuildings.z5.web.core.windows.net/global-buildings/2026-02-03/global-buildings.geojsonl/"
            "RegionName=Kazakhstan/quadkey=121312303/part-00075-4feead82-d499-422b-94cb-c036c212127a.c000.csv.gz")
LOCAL_TILE = Path(__file__).resolve().parents[2] / "data" / "snapshot" / "scratch_downloads" / "ms_buildings_oskemen_raw.csv.gz"

SOURCES = [Source("ms_buildings", "Microsoft Global ML Building Footprints (Оскемен)", "file",
                  "https://github.com/microsoft/GlobalMLBuildingFootprints", "geo", "ODbL 1.0")]

# urban area kept in DB (both banks of Irtysh/Ulba incl. suburbs) and the denser core sent to the browser
DB_BBOX = (82.46, 49.88, 82.78, 50.05)
WEB_BBOX = (82.50, 49.90, 82.73, 50.03)
MIN_AREA = 30.0
WEB_MAX_BYTES = 6_000_000

# UTM 44N projection via simple local equirectangular (error < 0.1% over 30 km) — avoids pyproj dependency
LAT0 = 49.95
KX = 111_320.0 * np.cos(np.radians(LAT0))
KY = 110_574.0


def _to_m(x, y, z=None):
    return (np.asarray(x) * KX, np.asarray(y) * KY)


def _height(area: float, w: float, l: float, mean_area: float) -> float:
    if area >= 3000:
        return 12.0
    if area < 120:
        floors = 1
    elif area < 300:
        floors = 2
    elif 9 <= w <= 18 and l / max(w, 1) >= 2.5:
        floors = 5 if l < 70 else 9
    else:
        floors = 3 if mean_area < 250 else 4
    return floors * 3.0 + 1.0


def _read_tile() -> list[dict]:
    if LOCAL_TILE.exists():
        raw = LOCAL_TILE.read_bytes()
    else:
        raw = http_get(TILE_URL, as_json=False)
    feats = []
    with gzip.open(io.BytesIO(raw), "rt", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                feats.append(json.loads(line))
    return feats


def fetch(ctx: Ctx) -> None:
    feats = _read_tile()
    ctx.say("fetch", "MS footprints tile 121312303", rows=len(feats), source="ms_buildings")
    x0, y0, x1, y1 = DB_BBOX
    recs = []
    for ft in feats:
        g = shape(ft["geometry"])
        if g.geom_type != "Polygon":
            continue
        cx, cy = g.centroid.x, g.centroid.y
        if not (x0 <= cx <= x1 and y0 <= cy <= y1):
            continue
        gm = transform(_to_m, g)
        area = gm.area
        if area < MIN_AREA:
            continue
        rect = gm.minimum_rotated_rectangle
        xs, ys = rect.exterior.coords.xy
        e = [np.hypot(xs[i + 1] - xs[i], ys[i + 1] - ys[i]) for i in range(2)]
        w, l = min(e), max(e)
        gs = g.simplify(0.6 / KY, preserve_topology=True)
        if gs.is_empty or not gs.is_valid:
            gs = g
        coords = [(round(px, 6), round(py, 6)) for px, py in gs.exterior.coords]
        recs.append((cx, cy, area, w, l, coords))
    ctx.say("clean", f"clipped to {DB_BBOX}, dropped < {MIN_AREA} m², simplified 0.6 m", rows=len(recs), source="ms_buildings")
    df = pd.DataFrame(recs, columns=["cx", "cy", "area_m2", "w", "l", "coords"])
    # local context: mean footprint in 250 m cells
    df["cell"] = (np.floor(df.cx * KX / 250)).astype(int).astype(str) + "_" + (np.floor(df.cy * KY / 250)).astype(int).astype(str)
    df["cell_mean"] = df.groupby("cell").area_m2.transform("mean")
    df["h"] = [_height(a, w, l, m) for a, w, l, m in zip(df.area_m2, df.w, df.l, df.cell_mean)]
    df = df.sort_values(["cy", "cx"]).reset_index(drop=True)
    df["id"] = np.arange(1, len(df) + 1)
    df["area_m2"] = df.area_m2.round(1)
    df["geom"] = ["POLYGON((" + ",".join(f"{px} {py}" for px, py in c) + "))" for c in df.coords]
    out = df[["id", "area_m2", "h", "geom"]].copy()
    out["h_est"] = True
    write_csv("buildings.csv.gz", out)
    ctx.say("parse", "buildings snapshot written", rows=len(out), source="ms_buildings")


def write_web_geojson(df: pd.DataFrame, ctx: Ctx | None = None) -> int:
    """Urban-core subset for the 3D twin, size-capped by dropping the smallest footprints first."""
    x0, y0, x1, y1 = WEB_BBOX
    geoms = [shp_wkt.loads(g) for g in df.geom]
    cen = np.array([[g.centroid.x, g.centroid.y] for g in geoms])
    inside = (cen[:, 0] >= x0) & (cen[:, 0] <= x1) & (cen[:, 1] >= y0) & (cen[:, 1] <= y1)
    sub = df[inside].copy()
    sub["gg"] = [geoms[i] for i in np.where(inside)[0]]
    min_area = MIN_AREA
    while True:
        s = sub[sub.area_m2 >= min_area]
        feats = []
        for r in s.itertuples():
            coords = [[round(px, 6), round(py, 6)] for px, py in r.gg.exterior.coords]
            feats.append({"type": "Feature", "properties": {"id": int(r.id), "area_m2": float(r.area_m2),
                                                            "h": float(r.h), "h_est": True},
                          "geometry": {"type": "Polygon", "coordinates": [coords]}})
        fc = {"type": "FeatureCollection",
              "metadata": {"source": "Microsoft GlobalMLBuildingFootprints (ODbL), quadkey 121312303",
                           "bbox": WEB_BBOX, "min_area_m2": min_area,
                           "h_method": "estimated from footprint area, shape and local density (app/etl/buildings.py)"},
              "features": feats}
        txt = json.dumps(fc, separators=(",", ":"))
        if len(txt) <= WEB_MAX_BYTES or min_area > 400:
            break
        min_area *= 1.25
    FRONT_DATA.mkdir(parents=True, exist_ok=True)
    (FRONT_DATA / "oskemen_buildings.geojson").write_text(txt)
    if ctx:
        ctx.say("load", f"oskemen_buildings.geojson {len(txt) / 1e6:.1f} MB (min area {min_area:.0f} m²)",
                rows=len(feats), source="ms_buildings")
    return len(feats)


def load(c, ctx: Ctx) -> int:
    df = read_csv("buildings.csv.gz")
    df["centroid"] = [shp_wkt.loads(g).centroid.wkt for g in df.geom]
    df["h_est"] = "true"
    n = upsert_df(c, "core.buildings", df[["id", "area_m2", "h", "h_est", "geom", "centroid"]], ["id"],
                  geom_cols={"geom": 4326, "centroid": 4326})
    q = quality_of(df, ["area_m2", "h", "geom"])
    update_source(c, "ms_buildings", rows=len(df), period="2014–2024 imagery (release 2026-02-03)", quality=q,
                  status="offline_snapshot" if ctx.offline else "ok")
    ctx.say("load", "core.buildings upserted", rows=len(df), source="ms_buildings")
    if not ON_VERCEL and (not (FRONT_DATA / "oskemen_buildings.geojson").exists() or not ctx.offline):
        write_web_geojson(df, ctx)
    return n


PARTS = {"ms_buildings": (fetch, load)}
