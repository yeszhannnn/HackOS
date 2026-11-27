"""Shared helpers for the insights package: DB connection, snapshot paths, safe imports of teammates' models."""
from __future__ import annotations

import importlib
import json
import math
from pathlib import Path
from typing import Any

import psycopg
from psycopg.rows import dict_row

from app.config import settings

ROOT = Path(__file__).resolve().parents[2]  # backend/
SNAPSHOT = ROOT / "data" / "snapshot"
SNAPSHOT.mkdir(parents=True, exist_ok=True)

OSM_ATTR = "© OpenStreetMap contributors (ODbL), геокодирование Nominatim"
OSM_URL = "https://www.openstreetmap.org/"


def connect() -> psycopg.Connection:
    return psycopg.connect(settings.database_url, autocommit=True, row_factory=dict_row)


def q(sql: str, params: Any = None) -> list[dict]:
    """SELECT helper that never raises (tables may not exist yet while teammates load data)."""
    try:
        with connect() as c:
            return list(c.execute(sql, params).fetchall())
    except Exception:  # noqa: BLE001
        return []


def q1(sql: str, params: Any = None) -> dict | None:
    r = q(sql, params)
    return r[0] if r else None


def try_import(name: str):
    try:
        return importlib.import_module(name)
    except Exception:  # noqa: BLE001 — teammates' modules may be missing / half-written
        return None


def safe_call(mod, fn: str, *args, **kwargs):
    """Call mod.fn(*args, **kwargs); return None on any failure (models are optional at build time)."""
    if mod is None or not hasattr(mod, fn):
        return None
    try:
        return getattr(mod, fn)(*args, **kwargs)
    except Exception as e:  # noqa: BLE001
        print(f"  [warn] {mod.__name__}.{fn} failed: {type(e).__name__}: {e}")
        return None


def clean(o: Any) -> Any:
    """Make JSON-safe: NaN/inf → None, numpy → python."""
    try:
        import numpy as np  # noqa: WPS433
    except Exception:  # noqa: BLE001
        np = None
    if isinstance(o, dict):
        return {str(k): clean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [clean(v) for v in o]
    if np is not None:
        if isinstance(o, np.generic):
            o = o.item()
        elif isinstance(o, np.ndarray):
            return [clean(v) for v in o.tolist()]
    if isinstance(o, float) and (math.isnan(o) or math.isinf(o)):
        return None
    if hasattr(o, "isoformat"):
        return o.isoformat()
    return o


def write_json(name: str, obj: Any) -> Path:
    p = SNAPSHOT / name
    p.write_text(json.dumps(clean(obj), ensure_ascii=False, indent=1), encoding="utf-8")
    return p


def read_json(name: str) -> Any:
    p = SNAPSHOT / name
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None
