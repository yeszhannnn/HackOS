"""Analytics API: physical/statistical models over the loaded data (owner: ANALYTICS)."""
from __future__ import annotations

import threading
from typing import Any

from fastapi import APIRouter, Query
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from app.analytics import flood, forecast, inversion, patterns, plume, radar, scenarios

router = APIRouter(tags=["analytics"])


def _warm() -> None:
    """Pre-compute heavy cached models (DEM hydrology, plume apportionment, NMU model) after start-up."""
    import time
    time.sleep(2)
    for f in (flood.model, plume.source_contributions, forecast.nmu_forecast, inversion.stats, radar.detect,
              lambda: flood.inundation(2.0)):
        try:
            f()
        except Exception:  # noqa: BLE001
            pass


threading.Thread(target=_warm, daemon=True, name="analytics-warmup").start()


class ScenarioRequest(BaseModel):
    kind: str
    params: dict[str, Any] = Field(default_factory=dict)


@router.get("/plume")
def get_plume(wind_dir_deg: float | None = None, wind_speed: float | None = Query(None, ge=0, le=40),
              emission_scale: float = Query(1.0, ge=0, le=5), inversion: bool | None = None) -> dict:
    return plume.compute_grid(wind_dir_deg, wind_speed, emission_scale, inversion)


@router.get("/plume/contributions")
def get_contributions() -> dict:
    return {"sources": plume.source_contributions(), "by_kind": plume.contributions_by_kind()}


@router.get("/forecast/nmu")
def get_nmu() -> dict:
    return forecast.nmu_forecast()


@router.get("/datalab/correlations")
def get_correlations() -> dict:
    return patterns.correlations()


@router.get("/datalab/compare")
def get_compare(x: str = "wind_speed", y: str = "pm25", max_lag_h: int = Query(48, ge=1, le=240)) -> dict:
    return patterns.compare(x, y, max_lag_h)


@router.get("/datalab/profiles")
def get_profiles() -> list:
    return patterns.profiles()


@router.get("/datalab/trend")
def get_trend(indicator: str = "pm25", geo_code: str = "KZ") -> dict:
    return patterns.trend(indicator, geo_code)


@router.get("/analytics/inversion")
def get_inversion() -> dict:
    return inversion.stats()


@router.get("/analytics/radar")
def get_radar() -> list:
    return radar.detect()


@router.get("/analytics/flood")
def get_flood(level_m: float = Query(2.0, ge=0, le=15)) -> dict:
    return flood.inundation(level_m)


@router.get("/analytics/flood/risk")
def get_flood_risk() -> dict:
    return flood.flood_risk()


@router.post("/simulate")
async def post_simulate(req: ScenarioRequest) -> dict:
    return await run_in_threadpool(scenarios.simulate, req.kind, req.params)
