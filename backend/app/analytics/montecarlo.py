"""Monte Carlo propagation of uncertainty: run a sampling function n times, report P10/P50/P90.

``fn(rng) -> float`` draws its own uncertain inputs from the numpy Generator (triangular/uniform distributions
documented by the caller). The seed is fixed so that the same question gives the same answer in the demo.
"""
from __future__ import annotations

from typing import Callable

import numpy as np

from app.analytics import common as C


def simulate(fn: Callable[[np.random.Generator], float], n: int = 2000, seed: int = 42, unit: str = "") -> dict:
    rng = np.random.default_rng(seed)
    s = np.array([fn(rng) for _ in range(n)], dtype=float)
    s = s[np.isfinite(s)]
    if s.size == 0:
        return {"p10": None, "p50": None, "p90": None, "samples": [], "n": 0, "unit": unit}
    p10, p50, p90 = np.percentile(s, [10, 50, 90])
    # ≤ 200 samples for a histogram: evenly spaced order statistics keep the distribution shape
    srt = np.sort(s)
    idx = np.linspace(0, srt.size - 1, min(200, srt.size)).astype(int)
    return C.clean({"p10": float(p10), "p50": float(p50), "p90": float(p90), "mean": float(s.mean()),
                    "samples": srt[idx].tolist(), "n": int(s.size), "unit": unit,
                    "method": f"Monte Carlo, {int(s.size)} прогонов, seed {seed}"})


def triangular(rng: np.random.Generator, low: float, mode: float, high: float) -> float:
    return float(rng.triangular(low, mode, high)) if high > low else float(mode)


def histogram_chart(mc: dict, title: str, unit: str, bins: int = 20) -> dict:
    s = np.asarray(mc.get("samples") or [], float)
    if s.size == 0:
        return C.chart("histogram", title, unit=unit, x=[], series=[])
    cnt, edges = np.histogram(s, bins=bins)
    mids = (edges[:-1] + edges[1:]) / 2
    return C.chart("histogram", title, unit=unit, subtitle=f"P10 {mc['p10']:,.0f} · P50 {mc['p50']:,.0f} · P90 {mc['p90']:,.0f}".replace(",", " "),
                   x=[C._num(float(m)) for m in mids], series=[C.series("Частота", cnt.tolist(), "money")],
                   source=mc.get("method"))
