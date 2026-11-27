"""Tests for app.analytics. Synthetic fixtures live only here (never shipped)."""
import json
import math
from datetime import datetime, timezone

import numpy as np
import pandas as pd
import pytest

from app.analytics import common as C
from app.analytics import costs, forecast, health, montecarlo, plume, scenarios


def _src(kind="tets", tpy=1000.0, h=150.0, lon=82.60, lat=49.97, **a):
    return plume._parse_source({"id": f"{kind}1", "kind": kind, "name": kind, "lon": lon, "lat": lat,
                                "attrs": {"pm25_tpy": tpy, "stack_height_m": h, **a}}, "pm25")


WHEN = datetime(2026, 1, 15, 20, tzinfo=timezone.utc)


# ───────────── plume
def test_plume_positive_and_downwind():
    s = _src()
    g = plume.compute_grid(270, 3.0, 1.0, False, sources=[s], when=WHEN)  # wind FROM west → plume goes east
    v = np.array(g["values"]).reshape(g["height"], g["width"])
    assert (v >= 0).all() and g["max"] > 0
    r, c = np.unravel_index(np.argmax(v), v.shape)
    lon_max = g["bbox"][0] + (c + 0.5) * (g["bbox"][2] - g["bbox"][0]) / g["width"]
    assert lon_max > s["lon"], "maximum must be downwind (east) of the source"
    assert v[:, : int((s["lon"] - g["bbox"][0]) / (g["bbox"][2] - g["bbox"][0]) * g["width"]) - 1].max() == 0


def test_plume_linear_in_emission_and_inversion_traps_low_sources():
    s = _src("private_sector", 300.0, 8.0, area_km2=4)
    a = plume.compute_grid(0, 2.0, 1.0, True, sources=[s], when=WHEN)
    b = plume.compute_grid(0, 2.0, 2.0, True, sources=[s], when=WHEN)
    assert b["max"] == pytest.approx(2 * a["max"], rel=0.02)
    tall = _src("tets", 1000.0, 150.0)
    inv = plume.compute_grid(0, 2.0, 1.0, True, sources=[tall], when=WHEN)
    assert inv["sources"][0]["frac_below_lid"] < 1.0  # buoyant tall plume partly penetrates the lid


def test_plume_mass_conservation_crosswind():
    """∫∫ C dy dz·u = Q far from boundaries (no lid, ground reflection): check crosswind-integrated ground value."""
    x = np.array([1000.0])
    sy, sz = plume.briggs_urban(x, "D")
    y = np.linspace(-5 * sy[0], 5 * sy[0], 2001)
    q, u, H = 1.0, 5.0, 0.0
    c = q / (math.pi * u * sy * sz) * np.exp(-0.5 * (y / sy) ** 2)  # ground source, ground level
    cy = np.trapezoid(c, y)
    assert cy == pytest.approx(math.sqrt(2 / math.pi) * q / (u * sz[0]), rel=1e-3)


def test_stability_classes():
    assert plume.stability_class(1.0, 70, False) == "A"
    assert plume.stability_class(7.0, -10, False) == "D"
    assert plume.stability_class(1.0, -10, True) == "F"


# ───────────── health
def test_health_rr_math():
    r = health.attributable_deaths(15.0, 100_000, cf=5.0)
    assert r["relative_risk"] == pytest.approx(1.08, rel=1e-3)
    assert r["attributable_fraction"] == pytest.approx(1 - 1 / 1.08, rel=1e-3)
    base = r["baseline_deaths_per_year"]
    assert r["deaths_per_year"] == pytest.approx(base * (1 - 1 / 1.08), rel=1e-3)
    assert health.attributable_deaths(4.0, 100_000)["deaths_per_year"] == 0
    b = health.benefit_of_reduction(25.0, 15.0, 100_000)
    assert b["avoided_deaths_per_year"] > 0 and b["benefit_kzt_per_year"] > 0


# ───────────── monte carlo / costs
def test_montecarlo_quantiles():
    mc = montecarlo.simulate(lambda rng: rng.triangular(0.75, 1.0, 1.45) * 100, n=2000)
    assert mc["p10"] < mc["p50"] < mc["p90"]
    assert len(mc["samples"]) <= 200


def test_costs_inflation_and_fallback(monkeypatch):
    monkeypatch.setattr(C, "q", lambda *a, **k: [])
    assert costs.inflate(100, 2025) == 100 and costs.inflate(100, 2020) > 100
    e = costs.estimate("school", 600, "per_seat")
    assert e["p10"] < e["p50"] < e["p90"] and e["analog"]["url"].startswith("http")


# ───────────── forecast on a synthetic fixture
def _synthetic_hourly(days=500, seed=1):
    rng = np.random.default_rng(seed)
    ts = pd.date_range("2024-01-01", periods=days * 24, freq="h", tz="UTC")
    day = np.repeat(rng.random(days), 24)
    inv = (day < 0.35) & (rng.random(len(ts)) < 0.8)
    wind = np.where(inv, rng.gamma(2, 0.6, len(ts)), rng.gamma(3, 1.2, len(ts)))
    pm = 6 + 14 * inv + 6 / (wind + 0.5) + rng.gamma(2, 1.5, len(ts))
    wx = pd.DataFrame({"ts": ts, "temp_2m": -5 + 10 * rng.standard_normal(len(ts)), "wind_speed": wind,
                       "wind_dir": rng.uniform(0, 360, len(ts)), "pressure": 1010 + rng.standard_normal(len(ts)),
                       "humidity": 70 + 5 * rng.standard_normal(len(ts)), "precip": 0.0, "blh": np.where(inv, 150, 700.0),
                       "inversion": inv})
    wx["temp_850"] = wx["temp_2m"] + np.where(inv, 3, -8)
    air = pd.DataFrame({"ts": ts, "pm25": pm, "pm10": pm * 1.3, "so2": 5.0, "no2": 10.0, "co": 200.0, "o3": 40.0})
    return C.prepare_hourly(air, wx)


def test_forecast_backtest_on_fixture(monkeypatch):
    h = _synthetic_hourly()
    monkeypatch.setattr(C, "hourly_frame", lambda: h)
    monkeypatch.setattr(C, "daily_frame", lambda hh=None: C._daily(h if hh is None else hh))
    d = forecast.build_daily()
    bt = forecast._backtest(d, forecast.FEAT_B, float(np.percentile(d["pm25"].dropna(), 80)))["metrics"]
    assert bt["auc"] > 0.8 and bt["n_test"] > 50


def test_auc_helper():
    assert forecast.auc(np.array([0, 0, 1, 1]), np.array([0.1, 0.2, 0.8, 0.9])) == 1.0


# ───────────── scenarios (shape; uses the DB when available, degrades gracefully otherwise)
@pytest.mark.parametrize("kind,params", [("population", {"delta": 20000}), ("hospitals", {"count": 1, "beds_each": 300}),
                                         ("schools", {"count": 2, "seats_each": 1200}),
                                         ("emissions", {"reduction_pct": 40, "target": "tets"}),
                                         ("flood", {"level_m": 2}), ("custom", {"text": "что если 3 школы"}),
                                         ("nonsense", {})])
def test_scenario_shape(kind, params):
    r = scenarios.simulate(kind, params)
    for k in ("title", "metrics", "charts", "scene", "receipt"):
        assert k in r
    assert isinstance(r["receipt"].get("data"), list)
    json.dumps(r)  # JSON-serialisable, no numpy types
    for m in r["metrics"]:
        assert isinstance(m["label"], str) and (m["value"] is None or isinstance(m["value"], (int, float)))
