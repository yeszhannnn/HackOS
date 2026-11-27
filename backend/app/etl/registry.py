"""Registry of ETL modules. Order matters for load_snapshot (geo first, then series, then derived)."""
from __future__ import annotations

import importlib
from types import ModuleType

MODULE_NAMES = [
    "app.etl.geo_regions",
    "app.etl.buildings",
    "app.etl.open_meteo",
    "app.etl.worldbank",
    "app.etl.stat_regions",
    "app.etl.nmu",
    "app.etl.news",
]


def modules() -> list[ModuleType]:
    out = []
    for name in MODULE_NAMES:
        try:
            out.append(importlib.import_module(name))
        except ModuleNotFoundError as e:
            if e.name != name:
                raise
    return out


def all_parts() -> dict:
    """source_id → (module, fetch, load)."""
    parts = {}
    for m in modules():
        for sid, (f, l) in m.PARTS.items():
            parts[sid] = (m, f, l)
    return parts


def all_sources() -> list:
    return [s for m in modules() for s in m.SOURCES]
