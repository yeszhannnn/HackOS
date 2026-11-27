"""Pydantic mirror of the parts of frontend/src/types/contracts.ts that insights produce.

Used only to validate payloads before they are written (extra="forbid" catches typos in field names).
"""
from __future__ import annotations

from typing import Literal, Optional, Union

from pydantic import BaseModel, ConfigDict, Field

Tone = Literal["danger", "warning", "success", "data", "money", "ai", "neutral"]
Domain = Literal["ecology", "energy", "water", "transport", "health", "education", "demography", "economy", "society", "safety"]
LonLat = tuple[float, float]


class M(BaseModel):
    model_config = ConfigDict(extra="forbid")


class GeoPoint(M):
    lon: float
    lat: float
    height: Optional[float] = None


FlyTarget = Union[Literal["globe", "kazakhstan", "oskemen", "industrial", "center", "rivers"], GeoPoint]
BuildKind = Literal["hospital", "school", "kindergarten", "housing", "factory", "park", "filter", "solar", "sensor",
                    "tets", "boiler", "bridge", "dam"]
RouteKind = Literal["pipeline", "road", "bridge", "tram", "greenbelt", "heatnet", "levee"]
WeatherKind = Literal["clear", "rain", "snow", "fog", "smog", "storm", "tornado"]
HeatmapLayer = Literal["pm25", "population", "flood", "schools_load", "clinics_load", "traffic", "heat_deficit"]


class FlyTo(M):
    type: Literal["flyTo"]
    target: FlyTarget
    duration: Optional[float] = None
    heading: Optional[float] = None
    pitch: Optional[float] = None
    range: Optional[float] = None


class Weather(M):
    type: Literal["weather"]
    kind: WeatherKind
    intensity: Optional[float] = None


class Flood(M):
    type: Literal["flood"]
    level_m: float


class Plume(M):
    type: Literal["plume"]
    enabled: bool
    wind_dir_deg: Optional[float] = None
    wind_speed: Optional[float] = None
    emission_scale: Optional[float] = None


class Inversion(M):
    type: Literal["inversion"]
    enabled: bool
    height_m: Optional[float] = None


class Build(M):
    type: Literal["build"]
    kind: BuildKind
    count: Optional[int] = None
    at: Optional[GeoPoint] = None
    zone: Optional[str] = None
    label: Optional[str] = None
    id: Optional[str] = None


class Route(M):
    type: Literal["route"]
    kind: RouteKind
    coords: list[LonLat]
    label: Optional[str] = None
    id: Optional[str] = None


class Highlight(M):
    type: Literal["highlight"]
    problem_slug: Optional[str] = None
    polygon: Optional[list[LonLat]] = None
    tone: Tone
    label: Optional[str] = None


class Heatmap(M):
    type: Literal["heatmap"]
    layer: HeatmapLayer
    enabled: bool


class Callout(M):
    type: Literal["callout"]
    at: GeoPoint
    title: str
    value: Optional[str] = None
    unit: Optional[str] = None
    tone: Optional[Tone] = None
    id: Optional[str] = None


class TimeOfDay(M):
    type: Literal["timeOfDay"]
    hour: float


class FocusProblem(M):
    type: Literal["focusProblem"]
    slug: str


class ClearScenario(M):
    type: Literal["clearScenario"]


class Reset(M):
    type: Literal["reset"]


SceneAction = Union[FlyTo, Weather, Flood, Plume, Inversion, Build, Route, Highlight, Heatmap, Callout, TimeOfDay,
                    FocusProblem, ClearScenario, Reset]


class ChartSeries(M):
    name: str
    data: list
    tone: Optional[Tone] = None


class Node(M):
    name: str
    tone: Optional[Tone] = None


class Link(M):
    source: str
    target: str
    value: float


class Matrix(M):
    x: list[str]
    y: list[str]
    values: list[tuple[float, float, float]]


class ChartSpec(M):
    kind: Literal["line", "area", "bar", "stacked_bar", "waterfall", "sankey", "pie", "scatter", "heatmap", "gauge",
                  "histogram", "radar"]
    title: str
    subtitle: Optional[str] = None
    unit: Optional[str] = None
    x: Optional[list[Union[str, float, int]]] = None
    series: Optional[list[ChartSeries]] = None
    nodes: Optional[list[Node]] = None
    links: Optional[list[Link]] = None
    matrix: Optional[Matrix] = None
    value: Optional[float] = None
    max: Optional[float] = None
    source: Optional[str] = None


class SourceRef(M):
    id: str
    name: str
    rows: Optional[int] = None
    period: Optional[str] = None
    url: Optional[str] = None


class Pattern(M):
    text: str
    stat: Optional[str] = None


class Cause(M):
    name: str
    share: float


class ProblemR(M):
    text: str
    causes: Optional[list[Cause]] = None


class SolR(M):
    title: str
    cost_kzt: Optional[float] = None
    effect: Optional[str] = None
    score: Optional[float] = None


class Confidence(M):
    value: float = Field(ge=0, le=1)
    method: str
    limitations: Optional[list[str]] = None


class DIReceipt(M):
    question: Optional[str] = None
    data: list[SourceRef]
    pattern: Optional[Pattern] = None
    problem: Optional[ProblemR] = None
    solutions: Optional[list[SolR]] = None
    confidence: Optional[Confidence] = None


class Metric(M):
    label: str
    value: float
    unit: Optional[str] = None
    delta: Optional[float] = None
    tone: Optional[Tone] = None
    source: Optional[str] = None
    is_estimate: Optional[bool] = None


class CauseNode(M):
    name: str
    share: Optional[float] = None
    evidence: Optional[str] = None
    children: Optional[list["CauseNode"]] = None


class LensScores(M):
    ecology: float = Field(ge=0, le=100)
    health: float = Field(ge=0, le=100)
    economy: float = Field(ge=0, le=100)
    society: float = Field(ge=0, le=100)
    risk: float = Field(ge=0, le=100)


class SolutionCard(M):
    id: str
    problem_slug: str
    title: str
    summary: str
    capex_kzt: float
    opex_kzt_year: Optional[float] = None
    payback_years: Optional[float] = None
    effect_text: str
    lenses: LensScores
    recommended: Optional[bool] = None


class CostItem(M):
    name: str
    value_kzt: float
    analog: Optional[str] = None


class RiskItem(M):
    name: str
    probability: float = Field(ge=0, le=1)
    impact: Literal["low", "medium", "high"]
    mitigation: str


class Phase(M):
    phase: str
    start_month: float
    months: float


class MonteCarlo(M):
    p10: float
    p50: float
    p90: float
    unit: str
    samples: Optional[list[float]] = None


class SolutionDetail(SolutionCard):
    costs: list[CostItem]
    timeline: list[Phase]
    risks: list[RiskItem]
    affected: list[Metric]
    before_after: list[Metric]
    monte_carlo: Optional[MonteCarlo] = None
    analogs: list[SourceRef]
    scene: list[SceneAction]
    receipt: DIReceipt


class ProblemCard(M):
    slug: str
    title: str
    domain: Domain
    severity: float = Field(ge=0, le=100)
    summary: str
    location: GeoPoint
    zone: Optional[list[LonLat]] = None
    metrics: list[Metric] = Field(max_length=3)
    detected_by: str
    sources: list[SourceRef]


class ProblemDetail(ProblemCard):
    why: CauseNode
    charts: list[ChartSpec]
    receipt: DIReceipt
    solutions: list[SolutionCard]
    scene: list[SceneAction]


def validate_problem(p: dict) -> None:
    ProblemDetail.model_validate(p)


def validate_solution(s: dict) -> None:
    SolutionDetail.model_validate(s)
