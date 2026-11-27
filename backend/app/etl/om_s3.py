"""Read point time series straight from Open-Meteo's open-data mirror on AWS (s3://openmeteo, .om files).

Used for the weather history because the public Open-Meteo HTTP APIs answer 429 ("daily limit") from our
shared egress IP. Same data Open-Meteo itself serves; no key needed. Each .om chunk is a
(n_gridpoints, n_time) array; we read one row (one grid cell) with HTTP range requests.

Grids: regular lat/lon, row-major from (-90, -180):
  copernicus_era5, ncep_gfs025 : 0.25°, 1440 × 721
  ncep_gfs013                  : 3072 × 1536, dy = 0.11714935°, lat0 = -dy*(ny-1)/2   (verified with HSURF)
"""
from __future__ import annotations

import json
import re
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache

import numpy as np
import pandas as pd

BUCKET = "openmeteo"

GRIDS = {
    "copernicus_era5": (1440, 721, 0.25, -90.0, 0.25),
    "ncep_gfs025": (1440, 721, 0.25, -90.0, 0.25),
    "ncep_gfs013": (3072, 1536, 360 / 3072, -0.11714935 * 1535 / 2, 0.11714935),
}


@lru_cache(1)
def fs():
    import s3fs
    return s3fs.S3FileSystem(anon=True, default_block_size=1 << 16)


def grid_index(model: str, lat: float, lon: float) -> int:
    nx, ny, dx, lat0, dy = GRIDS[model]
    y = int(round((lat - lat0) / dy))
    x = int(round((lon + 180) / dx)) % nx
    return y * nx + x


@lru_cache(None)
def meta(model: str) -> dict:
    return json.loads(fs().cat(f"{BUCKET}/data/{model}/static/meta.json"))


def chunks(model: str, var: str) -> list[int]:
    fl = fs().ls(f"{BUCKET}/data/{model}/{var}/")
    return sorted(int(m.group(1)) for p in fl if (m := re.search(r"chunk_(\d+)\.om$", p)))


def read_chunk(model: str, var: str, chunk: int, idx: int) -> pd.Series:
    import omfiles
    m = meta(model)
    L, dt = m["chunk_time_length"], m["temporal_resolution_seconds"]
    r = omfiles.OmFileReader.from_fsspec(fs(), f"{BUCKET}/data/{model}/{var}/chunk_{chunk}.om")
    if len(r.shape) == 3:      # (ny, nx, t)
        nx = r.shape[1]
        y, x = divmod(idx, nx)
        v = np.asarray(r[y:y + 1, x:x + 1, :], dtype="float64").reshape(-1)
    else:                      # (ny*nx, t)
        v = np.asarray(r[idx:idx + 1, :][0], dtype="float64")
    t0 = chunk * L * dt
    ts = pd.to_datetime(t0 + np.arange(len(v)) * dt, unit="s", utc=True)
    return pd.Series(v, index=ts, name=var)


def read_series(model: str, var: str, lat: float, lon: float, first_chunk: int | None = None,
                last_chunk: int | None = None, workers: int = 12, say=None) -> pd.Series:
    idx = grid_index(model, lat, lon)
    ch = [c for c in chunks(model, var) if (first_chunk is None or c >= first_chunk) and (last_chunk is None or c <= last_chunk)]
    out = []

    def job(c):
        for attempt in range(3):
            try:
                return read_chunk(model, var, c, idx)
            except Exception:  # noqa: BLE001
                if attempt == 2:
                    raise
    with ThreadPoolExecutor(workers) as ex:
        for s in ex.map(job, ch):
            out.append(s)
    if say and ch:
        say("fetch", f"s3://openmeteo/{model}/{var}: {len(ch)} chunks", rows=sum(len(s) for s in out))
    if not out:
        return pd.Series(dtype="float64", name=var)
    s = pd.concat(out)
    s = s[~s.index.duplicated(keep="last")].sort_index()
    return s.dropna()


def read_year(model: str, var: str, year: int, lat: float, lon: float) -> pd.Series:
    """Yearly archive file (year_YYYY.om), hourly from Jan 1 00:00 UTC."""
    import omfiles
    idx = grid_index(model, lat, lon)
    r = omfiles.OmFileReader.from_fsspec(fs(), f"{BUCKET}/data/{model}/{var}/year_{year}.om")
    nx = r.shape[1]
    y, x = divmod(idx, nx)
    v = np.asarray(r[y:y + 1, x:x + 1, :], dtype="float64").reshape(-1)
    ts = pd.date_range(f"{year}-01-01", periods=len(v), freq="h", tz="UTC")
    return pd.Series(v, index=ts, name=var).dropna()
