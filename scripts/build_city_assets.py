"""Regenerate the browser's Oskemen map from the committed footprints and DEM."""

import gzip
import json
from collections import defaultdict
from pathlib import Path
import struct

import numpy as np
from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / "frontend/public/data"
SNAPSHOT = ROOT / "backend/data/snapshot"
BBOX = (82.44, 49.86, 82.86, 50.06)
GRID_SIZE = (120, 80)
IMAGE_SIZE = (1152, 768)
STARTER_COUNT = 2200
POINT_SCALE = 100_000


def terrain(width, height):
    west, south, east, north = BBOX
    with np.load(SNAPSHOT / "dem_oskemen.npz") as snapshot:
        heights = snapshot["dem_dm"][::-1]
        xs, ys = snapshot["lons"], snapshot["lats"][::-1]
        cols = np.interp(np.linspace(west, east, width), xs, np.arange(xs.size))
        rows = np.interp(np.linspace(south, north, height), ys, np.arange(ys.size))
        x0, y0 = cols.astype(int), rows.astype(int)
        x1 = np.minimum(x0 + 1, xs.size - 1)
        y1 = np.minimum(y0 + 1, ys.size - 1)
        low = np.take(heights[y0], x0, axis=1) * (1 - cols + x0) + np.take(heights[y0], x1, axis=1) * (cols - x0)
        high = np.take(heights[y1], x0, axis=1) * (1 - cols + x0) + np.take(heights[y1], x1, axis=1) * (cols - x0)
        return low * (1 - rows + y0)[:, None] + high * (rows - y0)[:, None]


def footprints():
    source = json.loads((PUBLIC / "oskemen_buildings.geojson").read_text(encoding="utf-8"))
    features = sorted(source["features"], key=lambda feature: -feature["properties"]["area_m2"])
    cells = defaultdict(int)
    buildings = []
    west, south, east, north = BBOX
    for feature in features[:40_000]:
        geometry = feature["geometry"]
        if geometry["type"] not in {"Polygon", "MultiPolygon"}:
            continue
        coordinates = geometry["coordinates"]
        ring = (coordinates[0] if geometry["type"] == "Polygon" else coordinates[0][0])[:-1]
        if len(ring) < 3:
            continue
        if not all(west <= x <= east and south <= y <= north for x, y in ring):
            raise ValueError("Building outside the local elevation grid")
        props = feature["properties"]
        x, y = ring[0]
        cell = (int((x - west) / .0025), int((y - south) / .0016))
        buildings.append((cells[cell], props, ring))
        cells[cell] += 1
    # Show the largest footprints per block first, so the preview covers the entire city.
    return sorted(buildings, key=lambda entry: entry[0])


def packed_buildings(buildings):
    west, south, _, _ = BBOX
    result = bytearray(struct.pack("<I", len(buildings)))
    for _, props, ring in buildings:
        area = min(65535, round(props["area_m2"]))
        height = round(max(3, props["h"]) * 10)
        result.extend(struct.pack("<IHHH", props["id"], area, height, len(ring)))
        for x, y in ring:
            result.extend(struct.pack("<HH", round((x - west) * POINT_SCALE), round((y - south) * POINT_SCALE)))
    return result


def make_imagery(buildings):
    width, height = IMAGE_SIZE
    elevation = terrain(width, height)[::-1] / 10
    dy, dx = np.gradient(elevation)
    shade = np.clip((dx - dy) * 1.5, -29, 22)
    upland = np.clip((elevation - 290) / 17, 0, 25)
    pixels = np.stack((190 + shade - upland, 199 + shade - upland * .62, 176 + shade - upland), axis=-1)
    image = Image.fromarray(np.clip(pixels, 0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(image)
    west, south, east, north = BBOX

    def pixels_at(points):
        return [((x - west) / (east - west) * width, (north - y) / (north - south) * height) for x, y in points]

    rivers = json.loads((SNAPSHOT / "registry.json").read_text(encoding="utf-8"))["rivers"]
    draw.line(pixels_at(rivers["irtysh"]), fill=(82, 130, 125), width=8, joint="curve")
    draw.line(pixels_at(rivers["ulba"]), fill=(91, 137, 129), width=5, joint="curve")
    for _, _, ring in buildings:
        draw.polygon(pixels_at(ring), fill=(157, 163, 149))
    image.save(PUBLIC / "oskemen-map.webp", quality=76, method=6)


def main():
    buildings = footprints()
    elevation = np.round(terrain(*GRID_SIZE)).astype("<i2").tobytes()
    (PUBLIC / "oskemen-start.bin").write_bytes(gzip.compress(elevation + packed_buildings(buildings[:STARTER_COUNT]), mtime=0))
    (PUBLIC / "oskemen-detail.bin").write_bytes(gzip.compress(packed_buildings(buildings[STARTER_COUNT:]), mtime=0))
    make_imagery(buildings)


if __name__ == "__main__":
    main()
