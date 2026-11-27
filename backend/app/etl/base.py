"""ETL framework: source registry, HTTP with backoff + cache, run logging, snapshot I/O, upserts.

Every parser module exposes:
    SOURCES: list[Source]                      — registered into core.sources
    def fetch(ctx: Ctx) -> None                — network → snapshot files (+ raw.payloads)
    def load(ctx: Ctx) -> dict[str, int]       — snapshot files → core tables, returns {source_id: rows}
Optional:
    def fetch_recent(ctx: Ctx) -> None         — small live window for the demo (< 60 s)

The DB can always be rebuilt from backend/data/snapshot/ with `python -m app.etl.load_snapshot`.
"""
from __future__ import annotations

import gzip
import hashlib
import io
import json
import os
import random
import tempfile
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Iterable

import httpx
import pandas as pd
import psycopg

from app.config import settings

ROOT = Path(__file__).resolve().parents[2]            # backend/
SNAPSHOT = ROOT / "data" / "snapshot"
ON_VERCEL = os.getenv("VERCEL") == "1"
WORK_DATA = Path(tempfile.gettempdir()) / "qala-ai" if ON_VERCEL else ROOT / "data"
SNAPSHOT_WRITES = WORK_DATA / "snapshot"
CACHE = WORK_DATA / "cache"
FRONT_DATA = ROOT.parent / "frontend" / "public" / "data"
SCHEMA_SQL = ROOT / "db" / "schema.sql"

CACHE.mkdir(parents=True, exist_ok=True)

UA = "QalaAI-hackathon-ETL/1.0 (educational, non-commercial)"

# Oskemen (Ust-Kamenogorsk) city centre
OSK_LAT, OSK_LON = 49.948, 82.628


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def iso_now() -> str:
    return now_utc().isoformat(timespec="seconds")


@dataclass
class Source:
    id: str
    name: str
    kind: str          # api | html | pdf | file | registry
    url: str
    domain: str        # ecology | demography | geo | meta | ...
    license: str | None = None
    notes: str | None = None


Emit = Callable[..., None]


def _noop(*_a: Any, **_k: Any) -> None:
    pass


@dataclass
class Ctx:
    """Execution context passed to parsers."""
    emit: Emit = _noop                       # emit(stage, message, rows=None, source=None)
    offline: bool = False
    recent: bool = False                     # demo mode: small live window only
    use_cache: bool = True
    log: list[str] = field(default_factory=list)

    def say(self, stage: str, message: str, rows: int | None = None, source: str | None = None) -> None:
        self.log.append(f"[{stage}] {message}" + (f" rows={rows}" if rows is not None else ""))
        print(f"  [{stage:5}] {source or ''} {message}" + (f" ({rows} rows)" if rows is not None else ""), flush=True)
        self.emit(stage, message, rows=rows, source=source)


# ───────────────────────────── DB
def connect(autocommit: bool = True) -> psycopg.Connection:
    return psycopg.connect(settings.database_url, autocommit=autocommit, prepare_threshold=None)


def register_source(c: psycopg.Connection, s: Source) -> None:
    c.execute(
        """INSERT INTO core.sources (id, name, kind, url, domain, license)
           VALUES (%s,%s,%s,%s,%s,%s)
           ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, kind=EXCLUDED.kind, url=EXCLUDED.url,
               domain=EXCLUDED.domain, license=EXCLUDED.license""",
        (s.id, s.name, s.kind, s.url, s.domain, s.license),
    )


def update_source(c: psycopg.Connection, source_id: str, *, rows: int, period: str | None, quality: float,
                  status: str, last_fetched: str | None = None) -> None:
    c.execute(
        """UPDATE core.sources SET rows=%s, period=%s, quality=%s, status=%s,
               last_fetched=COALESCE(%s::timestamptz, last_fetched, now())
           WHERE id=%s""",
        (int(rows), period, float(round(quality, 4)), status, last_fetched, source_id),
    )


def start_run(c: psycopg.Connection, source_id: str) -> int:
    return c.execute("INSERT INTO core.pipeline_runs (source_id, status) VALUES (%s,'running') RETURNING id",
                     (source_id,)).fetchone()[0]


def finish_run(c: psycopg.Connection, run_id: int, rows: int, status: str, log: str) -> None:
    c.execute("UPDATE core.pipeline_runs SET finished_at=now(), rows=%s, status=%s, log=%s WHERE id=%s",
              (rows, status, log[-20000:], run_id))


def save_payload(source_id: str, url: str, payload: Any) -> None:
    """Store a raw payload in raw.payloads (best effort; truncated if huge)."""
    try:
        txt = json.dumps(payload, ensure_ascii=False, default=str)
        if len(txt) > 2_000_000:
            payload = {"truncated": True, "bytes": len(txt), "head": txt[:200_000]}
        with connect() as c:
            c.execute("INSERT INTO raw.payloads (source_id, url, payload) VALUES (%s,%s,%s::jsonb)",
                      (source_id, url, json.dumps(payload, ensure_ascii=False, default=str)))
    except Exception as e:  # noqa: BLE001 — raw layer must never break the pipeline
        print("  raw.payloads insert failed:", e)


def upsert_df(c: psycopg.Connection, table: str, df: pd.DataFrame, pk: list[str],
              geom_cols: dict[str, int] | None = None) -> int:
    """Bulk upsert a DataFrame via COPY into a temp table. geom_cols: {col: srid} given as WKT text."""
    if df.empty:
        return 0
    geom_cols = geom_cols or {}
    cols = list(df.columns)
    tmp = "tmp_" + hashlib.md5(table.encode()).hexdigest()[:8]
    col_defs = ", ".join(f'"{col}" text' for col in cols)
    c.execute(f"CREATE TEMP TABLE IF NOT EXISTS {tmp} ({col_defs}) ON COMMIT DROP")
    c.execute(f"TRUNCATE {tmp}")
    with c.cursor().copy(f"COPY {tmp} ({', '.join(chr(34) + x + chr(34) for x in cols)}) FROM STDIN") as cp:
        for row in df.itertuples(index=False, name=None):
            cp.write_row([None if (v is None or (isinstance(v, float) and v != v)) else
                          (v.isoformat() if hasattr(v, "isoformat") else str(v)) for v in row])
    # cast via target column types
    types = dict(c.execute(
        """SELECT a.attname, format_type(a.atttypid, a.atttypmod) FROM pg_attribute a
           WHERE a.attrelid = %s::regclass AND a.attnum > 0 AND NOT a.attisdropped""", (table,)).fetchall())
    sel = []
    for col in cols:
        if col in geom_cols:
            sel.append(f'ST_SetSRID(ST_GeomFromText("{col}"), {geom_cols[col]})::{types[col]}')
        else:
            sel.append(f'"{col}"::{types[col]}')
    non_pk = [x for x in cols if x not in pk]
    upd = ", ".join(f'"{x}"=EXCLUDED."{x}"' for x in non_pk) or None
    conflict = f"ON CONFLICT ({', '.join(pk)}) DO " + (f"UPDATE SET {upd}" if upd else "NOTHING")
    cur = c.execute(f'INSERT INTO {table} ({", ".join(chr(34) + x + chr(34) for x in cols)}) '
                    f'SELECT {", ".join(sel)} FROM {tmp} {conflict}')
    return cur.rowcount if cur.rowcount is not None else len(df)


# ───────────────────────────── HTTP
_client: httpx.Client | None = None


def client() -> httpx.Client:
    global _client
    if _client is None:
        _client = httpx.Client(timeout=httpx.Timeout(60.0, connect=20.0), follow_redirects=True,
                               headers={"User-Agent": UA, "Accept-Language": "ru,en;q=0.8"})
    return _client


def _cache_path(url: str, params: dict | None) -> Path:
    key = url + "?" + json.dumps(params or {}, sort_keys=True)
    return CACHE / (hashlib.sha1(key.encode()).hexdigest() + ".bin")


def http_get(url: str, params: dict | None = None, *, ctx: Ctx | None = None, retries: int = 6,
             cache: bool = True, as_json: bool = True, base_sleep: float = 2.0) -> Any:
    """GET with exponential backoff (429/5xx) and an on-disk cache of every successful response."""
    cp = _cache_path(url, params)
    if cache and (ctx is None or ctx.use_cache) and cp.exists():
        data = cp.read_bytes()
        return json.loads(data) if as_json else data
    last: Exception | None = None
    for i in range(retries):
        try:
            r = client().get(url, params=params)
            if r.status_code == 429 or r.status_code >= 500:
                raise httpx.HTTPStatusError(f"HTTP {r.status_code}: {r.text[:200]}", request=r.request, response=r)
            r.raise_for_status()
            data = r.content
            if as_json:
                obj = json.loads(data)
                if isinstance(obj, dict) and obj.get("error"):
                    raise RuntimeError(f"API error: {obj.get('reason')}")
            if cache:
                cp.write_bytes(data)
            return json.loads(data) if as_json else data
        except (httpx.HTTPError, RuntimeError, json.JSONDecodeError) as e:
            last = e
            code = getattr(getattr(e, "response", None), "status_code", None)
            if code is not None and 400 <= code < 500 and code != 429:
                break
            sleep = base_sleep * (2 ** i) + random.random()
            if ctx:
                ctx.say("fetch", f"retry {i + 1}/{retries} in {sleep:.0f}s: {str(e)[:120]}")
            time.sleep(min(sleep, 60))
    raise RuntimeError(f"GET failed {url}: {last}")


# ───────────────────────────── snapshot
def snap_path(name: str) -> Path:
    updated = SNAPSHOT_WRITES / name
    return updated if updated.exists() else SNAPSHOT / name


def snapshot_write_path(name: str) -> Path:
    path = SNAPSHOT_WRITES / name
    path.parent.mkdir(parents=True, exist_ok=True)
    return path


def write_csv(name: str, df: pd.DataFrame) -> Path:
    """Write a snapshot CSV (gzip if name ends with .gz)."""
    p = snapshot_write_path(name)
    if name.endswith(".gz"):
        with gzip.open(p, "wt", encoding="utf-8", compresslevel=9) as f:
            df.to_csv(f, index=False)
    else:
        df.to_csv(p, index=False)
    return p


def read_csv(name: str, **kw: Any) -> pd.DataFrame:
    p = snap_path(name)
    if not p.exists():
        raise FileNotFoundError(f"snapshot missing: {p}")
    return pd.read_csv(p, **kw)


def write_json(name: str, obj: Any) -> Path:
    p = snapshot_write_path(name)
    txt = json.dumps(obj, ensure_ascii=False, default=str)
    if name.endswith(".gz"):
        with gzip.open(p, "wt", encoding="utf-8", compresslevel=9) as f:
            f.write(txt)
    else:
        p.write_text(txt, encoding="utf-8")
    return p


def read_json(name: str) -> Any:
    p = snap_path(name)
    if name.endswith(".gz"):
        with gzip.open(p, "rt", encoding="utf-8") as f:
            return json.load(f)
    return json.loads(p.read_text(encoding="utf-8"))


def merge_csv(name: str, new: pd.DataFrame, keys: list[str]) -> pd.DataFrame:
    """Merge new rows into an existing snapshot (new wins on key conflict)."""
    p = snap_path(name)
    if p.exists():
        old = pd.read_csv(p)
        for k in keys:
            if k in old.columns and k in new.columns:
                old[k] = old[k].astype(str)
                new = new.copy()
                new[k] = new[k].astype(str)
        df = pd.concat([old, new], ignore_index=True).drop_duplicates(subset=keys, keep="last")
    else:
        df = new
    df = df.sort_values(keys).reset_index(drop=True)
    write_csv(name, df)
    return df


def write_meta(source_id: str, **meta: Any) -> None:
    previous = snap_path("_meta.json")
    data = json.loads(previous.read_text()) if previous.exists() else {}
    data[source_id] = {**data.get(source_id, {}), **meta}
    snapshot_write_path("_meta.json").write_text(json.dumps(data, ensure_ascii=False, indent=1, default=str), encoding="utf-8")


def read_meta(source_id: str) -> dict:
    p = snap_path("_meta.json")
    if not p.exists():
        return {}
    return json.loads(p.read_text()).get(source_id, {})


# ───────────────────────────── cleaning helpers
def clip_range(s: pd.Series, lo: float, hi: float) -> pd.Series:
    """Set out-of-range values to NaN (physically impossible readings)."""
    s = pd.to_numeric(s, errors="coerce")
    return s.where((s >= lo) & (s <= hi))


def quality_of(df: pd.DataFrame, cols: Iterable[str]) -> float:
    """Share of valid (non-null, in-range after cleaning) cells in the given value columns."""
    cols = [c for c in cols if c in df.columns]
    if df.empty or not cols:
        return 0.0
    return float(df[cols].notna().to_numpy().mean())


def period_of(series: pd.Series, fmt: str = "%Y-%m-%d") -> str | None:
    s = pd.to_datetime(series, errors="coerce", utc=True).dropna()
    if s.empty:
        return None
    return f"{s.min().strftime(fmt)} — {s.max().strftime(fmt)}"
