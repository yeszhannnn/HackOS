"""Pydantic mirror of the parts of frontend/src/types/contracts.ts the agent emits.

Used for two things:
  1. validating what the LLM passes to show_on_map / show_chart / show_metrics / final_receipt
     (anything invalid is dropped and the model is told why);
  2. generating JSON schemas for the function-calling tool definitions.
"""
from __future__ import annotations

from typing import Annotated, Any, Literal, Union

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

Tone = Literal["danger", "warning", "success", "data", "money", "ai", "neutral"]
FlyPreset = Literal["globe", "kazakhstan", "oskemen", "industrial", "center", "rivers"]
BuildKind = Literal[
    "hospital", "school", "kindergarten", "housing", "factory", "park", "filter",
    "solar", "sensor", "tets", "boiler", "bridge", "dam",
]
RouteKind = Literal["pipeline", "road", "bridge", "tram", "greenbelt", "heatnet", "levee"]
WeatherKind = Literal["clear", "rain", "snow", "fog", "smog", "storm", "tornado"]
HeatmapLayer = Literal["pm25", "population", "flood", "schools_load", "clinics_load", "traffic", "heat_deficit"]

# Oskemen bounding box (generous) — coordinates outside Kazakhstan are rejected
KZ_LON = (46.0, 88.0)
KZ_LAT = (40.0, 56.0)


class _M(BaseModel):
    model_config = ConfigDict(extra="ignore")


class GeoPoint(_M):
    lon: float = Field(ge=KZ_LON[0], le=KZ_LON[1])
    lat: float = Field(ge=KZ_LAT[0], le=KZ_LAT[1])
    height: float | None = None


LonLat = Annotated[list[float], Field(min_length=2, max_length=2)]


class FlyTo(_M):
    type: Literal["flyTo"]
    target: Union[FlyPreset, GeoPoint]
    duration: float | None = Field(default=None, ge=0, le=12)
    heading: float | None = None
    pitch: float | None = None
    range: float | None = Field(default=None, ge=50, le=30_000_000)


class Weather(_M):
    type: Literal["weather"]
    kind: WeatherKind
    intensity: float | None = Field(default=None, ge=0, le=1)


class Flood(_M):
    type: Literal["flood"]
    level_m: float = Field(ge=0, le=15)


class Plume(_M):
    type: Literal["plume"]
    enabled: bool
    wind_dir_deg: float | None = Field(default=None, ge=0, le=360)
    wind_speed: float | None = Field(default=None, ge=0, le=40)
    emission_scale: float | None = Field(default=None, ge=0, le=5)


class Inversion(_M):
    type: Literal["inversion"]
    enabled: bool
    height_m: float | None = Field(default=None, ge=0, le=3000)


class Build(_M):
    type: Literal["build"]
    kind: BuildKind
    count: int | None = Field(default=None, ge=1, le=500)
    at: GeoPoint | None = None
    zone: str | None = Field(default=None, max_length=80)
    label: str | None = Field(default=None, max_length=80)
    id: str | None = Field(default=None, max_length=60)


class Route(_M):
    type: Literal["route"]
    kind: RouteKind
    coords: list[LonLat] = Field(min_length=2, max_length=200)
    label: str | None = Field(default=None, max_length=80)
    id: str | None = Field(default=None, max_length=60)


class Highlight(_M):
    type: Literal["highlight"]
    problem_slug: str | None = None
    polygon: list[LonLat] | None = Field(default=None, max_length=400)
    tone: Tone
    label: str | None = Field(default=None, max_length=80)


class Heatmap(_M):
    type: Literal["heatmap"]
    layer: HeatmapLayer
    enabled: bool


class Callout(_M):
    type: Literal["callout"]
    at: GeoPoint
    title: str = Field(max_length=80)
    value: str | None = Field(default=None, max_length=30)
    unit: str | None = Field(default=None, max_length=20)
    tone: Tone | None = None
    id: str | None = Field(default=None, max_length=60)


class TimeOfDay(_M):
    type: Literal["timeOfDay"]
    hour: float = Field(ge=0, le=24)


class FocusProblem(_M):
    type: Literal["focusProblem"]
    slug: str = Field(max_length=80)


class ClearScenario(_M):
    type: Literal["clearScenario"]


class Reset(_M):
    type: Literal["reset"]


SceneAction = Annotated[
    Union[
        FlyTo, Weather, Flood, Plume, Inversion, Build, Route, Highlight, Heatmap,
        Callout, TimeOfDay, FocusProblem, ClearScenario, Reset,
    ],
    Field(discriminator="type"),
]
_scene_adapter: TypeAdapter = TypeAdapter(SceneAction)


def validate_scene_actions(raw: Any) -> tuple[list[dict], list[str]]:
    """Returns (valid actions as plain dicts, error messages for rejected ones)."""
    if isinstance(raw, dict):
        raw = [raw]
    if not isinstance(raw, list):
        return [], ["actions must be a list"]
    ok, errors = [], []
    for i, a in enumerate(raw[:30]):
        try:
            m = _scene_adapter.validate_python(a)
            ok.append(m.model_dump(exclude_none=True))
        except ValidationError as e:
            first = e.errors()[0]
            errors.append(f"action[{i}] ({(a or {}).get('type') if isinstance(a, dict) else a!r}): "
                          f"{'.'.join(str(p) for p in first['loc'])} — {first['msg']}")
    return ok, errors


# ───────────── charts / metrics / receipt
ChartKind = Literal["line", "area", "bar", "stacked_bar", "waterfall", "sankey", "pie", "scatter",
                    "heatmap", "gauge", "histogram", "radar"]


class ChartSeries(_M):
    name: str
    data: list[Any] = Field(max_length=2000)
    tone: Tone | None = None


class SankeyNode(_M):
    name: str
    tone: Tone | None = None


class SankeyLink(_M):
    source: str
    target: str
    value: float


class Matrix(_M):
    x: list[str]
    y: list[str]
    values: list[list[float]]


class ChartSpec(_M):
    kind: ChartKind
    title: str = Field(max_length=120)
    subtitle: str | None = Field(default=None, max_length=160)
    unit: str | None = None
    x: list[str | float] | None = Field(default=None, max_length=2000)
    series: list[ChartSeries] | None = Field(default=None, max_length=12)
    nodes: list[SankeyNode] | None = None
    links: list[SankeyLink] | None = None
    matrix: Matrix | None = None
    value: float | None = None
    max: float | None = None
    source: str | None = Field(default=None, max_length=160)


class Metric(_M):
    label: str = Field(max_length=80)
    value: float
    unit: str | None = None
    delta: float | None = None
    tone: Tone | None = None
    source: str | None = None
    is_estimate: bool | None = None


class SourceRef(_M):
    id: str
    name: str
    rows: int | None = None
    period: str | None = None
    url: str | None = None


class Pattern(_M):
    text: str
    stat: str | None = None


class Cause(_M):
    name: str
    share: float


class Problem(_M):
    text: str
    causes: list[Cause] | None = None


class Solution(_M):
    title: str
    cost_kzt: float | None = None
    effect: str | None = None
    score: float | None = None


class Confidence(_M):
    value: float = Field(ge=0, le=1)
    method: str
    limitations: list[str] | None = None


class DIReceipt(_M):
    question: str | None = None
    data: list[SourceRef] = Field(default_factory=list)
    pattern: Pattern | None = None
    problem: Problem | None = None
    solutions: list[Solution] | None = None
    confidence: Confidence | None = None


# ───────────── JSON-schema helper for tool definitions
_KEEP = {"type", "properties", "required", "enum", "items", "anyOf", "description", "minimum", "maximum",
         "minItems", "maxItems", "maxLength"}


def tool_schema(model_or_adapter: Any) -> dict:
    """Pydantic → plain JSON schema the Responses API accepts (inline $refs, oneOf→anyOf, const→enum)."""
    if isinstance(model_or_adapter, TypeAdapter):
        full = model_or_adapter.json_schema()
    else:
        full = model_or_adapter.model_json_schema()
    defs = full.get("$defs", {})

    def walk(node: Any) -> Any:
        if isinstance(node, list):
            return [walk(n) for n in node]
        if not isinstance(node, dict):
            return node
        if "$ref" in node:
            return walk(defs[node["$ref"].split("/")[-1]])
        out: dict = {}
        for k, v in node.items():
            if k == "oneOf":
                out["anyOf"] = walk(v)
            elif k == "const":
                out["enum"] = [v]
            elif k == "properties":
                out[k] = {pk: walk(pv) for pk, pv in v.items()}
            elif k in _KEEP:
                out[k] = walk(v)
        # collapse Optional[X] = anyOf[X, null] → X (non-strict mode: omitted == null)
        if "anyOf" in out:
            opts = [o for o in out["anyOf"] if o.get("type") != "null"]
            if len(opts) == 1 and len(out) == 1:
                return opts[0]
            out["anyOf"] = opts
        return out

    return walk({k: v for k, v in full.items() if k != "$defs"})


SCENE_ACTION_SCHEMA = tool_schema(_scene_adapter)
CHART_SPEC_SCHEMA = tool_schema(ChartSpec)
METRIC_SCHEMA = tool_schema(Metric)
RECEIPT_SCHEMA = tool_schema(DIReceipt)
