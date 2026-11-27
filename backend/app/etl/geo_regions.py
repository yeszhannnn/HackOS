"""Kazakhstan ADM1 regions — geoBoundaries gbOpen KAZ ADM1 (ODbL, OSM/Wambacher, boundary year 2017).

LIMITATION: the geometry predates the 2022 reform — Abai (split from East Kazakhstan, centre Semey),
Zhetysu (from Almaty region) and Ulytau (from Karaganda) are NOT separate polygons, and Shymkent city
(2018) is inside South Kazakhstan (now Turkistan). Codes follow ISO 3166-2:KZ as given by geoBoundaries.
"""
from __future__ import annotations

import json

from shapely.geometry import MultiPolygon, shape

from app.etl.base import FRONT_DATA, SNAPSHOT, Ctx, Source, http_get, update_source, upsert_df

API = "https://www.geoboundaries.org/api/current/gbOpen/KAZ/ADM1/"
SNAP = "geo/kaz_adm1_geoboundaries.geojson"

SOURCES = [Source("geoboundaries_kaz_adm1", "geoBoundaries KAZ ADM1 (границы областей, 2017)", "file", API, "geo",
                  "ODbL 1.0", notes=__doc__)]

NAMES = {  # ISO → (ru, kz)
    "KZ-AKM": ("Акмолинская область", "Ақмола облысы"),
    "KZ-AKT": ("Актюбинская область", "Ақтөбе облысы"),
    "KZ-ALA": ("г. Алматы", "Алматы қаласы"),
    "KZ-ALM": ("Алматинская область", "Алматы облысы"),
    "KZ-AST": ("г. Астана", "Астана қаласы"),
    "KZ-ATY": ("Атырауская область", "Атырау облысы"),
    "KZ-KAR": ("Карагандинская область", "Қарағанды облысы"),
    "KZ-KUS": ("Костанайская область", "Қостанай облысы"),
    "KZ-KZY": ("Кызылординская область", "Қызылорда облысы"),
    "KZ-MAN": ("Мангистауская область", "Маңғыстау облысы"),
    "KZ-PAV": ("Павлодарская область", "Павлодар облысы"),
    "KZ-SEV": ("Северо-Казахстанская область", "Солтүстік Қазақстан облысы"),
    "KZ-VOS": ("Восточно-Казахстанская область", "Шығыс Қазақстан облысы"),
    "KZ-YUZ": ("Туркестанская область", "Түркістан облысы"),
    "KZ-ZAP": ("Западно-Казахстанская область", "Батыс Қазақстан облысы"),
    "KZ-ZHA": ("Жамбылская область", "Жамбыл облысы"),
}


def fetch(ctx: Ctx) -> None:
    meta = http_get(API, ctx=ctx, cache=False)
    raw = http_get(meta["simplifiedGeometryGeoJSON"], ctx=ctx, as_json=False)
    (SNAPSHOT / SNAP).parent.mkdir(parents=True, exist_ok=True)
    (SNAPSHOT / SNAP).write_bytes(raw)
    ctx.say("fetch", f"geoBoundaries KAZ ADM1 ({meta.get('boundaryYearRepresented')})", rows=int(meta["admUnitCount"]),
            source="geoboundaries_kaz_adm1")


def _round(c, nd=4):
    if isinstance(c[0], (int, float)):
        return [round(c[0], nd), round(c[1], nd)]
    return [_round(x, nd) for x in c]


def load(c, ctx: Ctx) -> int:
    import pandas as pd
    gj = json.loads((SNAPSHOT / SNAP).read_text())
    rows, feats = [], []
    for f in gj["features"]:
        code = f["properties"]["shapeISO"]
        ru, kz = NAMES.get(code, (f["properties"]["shapeName"], None))
        g = shape(f["geometry"]).simplify(0.01, preserve_topology=True)
        if g.geom_type == "Polygon":
            g = MultiPolygon([g])
        rows.append({"code": code, "name_ru": ru, "name_kz": kz, "geom": g.wkt})
        feats.append({"type": "Feature", "properties": {"code": code, "name_ru": ru, "name_kz": kz},
                      "geometry": {"type": g.geom_type, "coordinates": _round(json.loads(json.dumps(g.__geo_interface__))["coordinates"])}})
    n = upsert_df(c, "core.regions", pd.DataFrame(rows), ["code"], geom_cols={"geom": 4326})
    FRONT_DATA.mkdir(parents=True, exist_ok=True)
    (FRONT_DATA / "kz_regions.geojson").write_text(json.dumps(
        {"type": "FeatureCollection", "metadata": {"source": "geoBoundaries gbOpen KAZ ADM1 (2017, pre-2022 reform)"},
         "features": feats}, ensure_ascii=False, separators=(",", ":")))
    update_source(c, "geoboundaries_kaz_adm1", rows=len(rows), period="2017 (до реформы 2022)", quality=1.0,
                  status="offline_snapshot" if ctx.offline else "ok")
    ctx.say("load", "core.regions + kz_regions.geojson", rows=len(rows), source="geoboundaries_kaz_adm1")
    return n


PARTS = {"geoboundaries_kaz_adm1": (fetch, load)}
