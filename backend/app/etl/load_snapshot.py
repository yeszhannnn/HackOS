"""Rebuild the whole database from backend/data/snapshot/ with zero internet.

    python -m app.etl.load_snapshot            # apply schema.sql, load every snapshot
    python -m app.etl.load_snapshot --reset    # drop core/raw/mart data tables first (clean rebuild)
"""
from __future__ import annotations

import argparse

from app.etl.base import SCHEMA_SQL, connect
from app.etl.run_all import run

DATA_TABLES = ["core.air_hourly", "core.weather_hourly", "core.weather_forecast", "core.air_forecast",
               "core.river_daily", "core.observations", "core.regions", "core.buildings", "core.news",
               "core.nmu_events", "raw.payloads", "core.pipeline_runs"]


def apply_schema() -> None:
    sql = SCHEMA_SQL.read_text(encoding="utf-8")
    with connect() as c:
        c.execute(sql)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--reset", action="store_true", help="truncate data tables before loading")
    a = ap.parse_args()
    apply_schema()
    print("schema applied")
    if a.reset:
        with connect() as c:
            for t in DATA_TABLES:
                c.execute(f"TRUNCATE {t} CASCADE")
        print("data tables truncated")
    res = run(offline=True)
    total = 0
    for k, v in res.items():
        print(f"{k:28} {v}")
        total += v or 0
    print("TOTAL rows loaded:", total)
    # INSIGHTS (additive): registry, cost analogs, regional stats 2024, problems/solutions from snapshot JSON
    try:
        from app.insights.build import load_snapshot as load_insights
        load_insights()
    except Exception as e:  # noqa: BLE001
        print("insights snapshot not loaded:", type(e).__name__, e)


if __name__ == "__main__":
    main()
