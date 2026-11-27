/**
 * Qala AI — shared contracts between backend (FastAPI) and frontend.
 * Mirror of backend/app/schemas.py. Change both together.
 *
 * Three building blocks:
 *  1. SceneAction  — commands that change the 3D city (map executes them)
 *  2. ChartSpec    — declarative charts (UI renders them with ECharts)
 *  3. DIReceipt    — "Data → Pattern → Problem → Solution → Confidence" chain
 *                    attached to every insight and every AI answer
 */

// ───────────────────────── geo primitives
export type LonLat = [number, number]
export interface GeoPoint {
  lon: number
  lat: number
  height?: number
}

export type Tone = 'danger' | 'warning' | 'success' | 'data' | 'money' | 'ai' | 'neutral'

// ───────────────────────── 1. Scene actions (the "visual language" of the AI)
export type FlyTarget = 'globe' | 'kazakhstan' | 'oskemen' | 'industrial' | 'center' | 'rivers' | GeoPoint

export type BuildKind =
  | 'hospital'
  | 'school'
  | 'kindergarten'
  | 'housing'
  | 'factory'
  | 'park'
  | 'filter'
  | 'solar'
  | 'sensor'
  | 'tets'
  | 'boiler'
  | 'bridge'
  | 'dam'

export type RouteKind = 'pipeline' | 'road' | 'bridge' | 'tram' | 'greenbelt' | 'heatnet' | 'levee'

export type WeatherKind = 'clear' | 'rain' | 'snow' | 'fog' | 'smog' | 'storm' | 'tornado'

export type HeatmapLayer = 'pm25' | 'population' | 'flood' | 'schools_load' | 'clinics_load' | 'traffic' | 'heat_deficit'

export type SceneAction =
  | { type: 'flyTo'; target: FlyTarget; duration?: number; heading?: number; pitch?: number; range?: number }
  | { type: 'weather'; kind: WeatherKind; intensity?: number }
  | { type: 'flood'; level_m: number } // water level above normal river level, 0 = off
  | { type: 'plume'; enabled: boolean; wind_dir_deg?: number; wind_speed?: number; emission_scale?: number }
  | { type: 'inversion'; enabled: boolean; height_m?: number }
  | { type: 'build'; kind: BuildKind; count?: number; at?: GeoPoint; zone?: string; label?: string; id?: string }
  | { type: 'route'; kind: RouteKind; coords: LonLat[]; label?: string; id?: string }
  | { type: 'highlight'; problem_slug?: string; polygon?: LonLat[]; tone: Tone; label?: string }
  | { type: 'heatmap'; layer: HeatmapLayer; enabled: boolean }
  | { type: 'callout'; at: GeoPoint; title: string; value?: string; unit?: string; tone?: Tone; id?: string }
  | { type: 'timeOfDay'; hour: number }
  | { type: 'focusProblem'; slug: string }
  | { type: 'clearScenario' } // removes everything added by build/route/callout/weather/flood
  | { type: 'reset' }

// ───────────────────────── 2. Charts
export type ChartKind = 'line' | 'area' | 'bar' | 'stacked_bar' | 'waterfall' | 'sankey' | 'pie' | 'scatter' | 'heatmap' | 'gauge' | 'histogram' | 'radar'

export interface ChartSeries {
  name: string
  data: (number | null)[] | [number | string, number][]
  tone?: Tone
}

export interface ChartSpec {
  kind: ChartKind
  title: string
  subtitle?: string
  unit?: string
  x?: (string | number)[] // categories / timestamps
  series?: ChartSeries[]
  // sankey
  nodes?: { name: string; tone?: Tone }[]
  links?: { source: string; target: string; value: number }[]
  // heatmap (correlation matrix etc.)
  matrix?: { x: string[]; y: string[]; values: [number, number, number][] }
  // gauge
  value?: number
  max?: number
  source?: string // short provenance label shown under the chart
}

// ───────────────────────── 3. Decision-Intelligence receipt
export interface SourceRef {
  id: string
  name: string
  rows?: number
  period?: string
  url?: string
}

export interface DIReceipt {
  question?: string
  data: SourceRef[] // СБОР: what data was used
  pattern?: { text: string; stat?: string } // ЗАКОНОМЕРНОСТЬ: e.g. "r = 0.74, p < 0.01"
  problem?: { text: string; causes?: { name: string; share: number }[] } // ПРОБЛЕМА + ПРИЧИНЫ
  solutions?: { title: string; cost_kzt?: number; effect?: string; score?: number }[] // РЕШЕНИЯ
  confidence?: { value: number; method: string; limitations?: string[] } // УВЕРЕННОСТЬ 0..1
}

// ───────────────────────── Domain objects
export type Domain = 'ecology' | 'energy' | 'water' | 'transport' | 'health' | 'education' | 'demography' | 'economy' | 'society' | 'safety'

export interface Metric {
  label: string
  value: number
  unit?: string
  delta?: number // relative change, e.g. -0.12
  tone?: Tone
  source?: string
  is_estimate?: boolean
}

export interface CauseNode {
  name: string
  share?: number // 0..1 contribution
  evidence?: string
  children?: CauseNode[]
}

export interface ProblemCard {
  slug: string
  title: string
  domain: Domain
  severity: number // 0..100
  summary: string // one plain sentence, grandma-friendly
  location: GeoPoint
  zone?: LonLat[] // polygon
  metrics: Metric[] // max 3 on the card
  detected_by: string // e.g. "Problem Radar: z-score 3.1 по PM2.5"
  sources: SourceRef[]
}

export interface ProblemDetail extends ProblemCard {
  why: CauseNode // cause tree root
  charts: ChartSpec[]
  receipt: DIReceipt
  solutions: SolutionCard[]
  scene: SceneAction[] // what to show on the map when the problem is opened
}

export interface LensScores {
  ecology: number // 0..100
  health: number
  economy: number
  society: number
  risk: number // higher = safer
}

export interface SolutionCard {
  id: string
  problem_slug: string
  title: string
  summary: string
  capex_kzt: number
  opex_kzt_year?: number
  payback_years?: number
  effect_text: string // "−38% PM2.5 в зимние месяцы"
  lenses: LensScores
  recommended?: boolean
}

export interface CostItem {
  name: string
  value_kzt: number
  analog?: string // which real project this estimate comes from
}

export interface RiskItem {
  name: string
  probability: number // 0..1
  impact: 'low' | 'medium' | 'high'
  mitigation: string
}

export interface SolutionDetail extends SolutionCard {
  costs: CostItem[] // → waterfall
  timeline: { phase: string; start_month: number; months: number }[] // → gantt
  risks: RiskItem[]
  affected: Metric[] // who/what is touched (people, buildings, jobs)
  before_after: Metric[] // key indicator before → after
  monte_carlo?: { p10: number; p50: number; p90: number; unit: string; samples?: number[] }
  analogs: SourceRef[]
  scene: SceneAction[] // the construction "movie"
  receipt: DIReceipt
}

export interface RegionFeatureProps {
  code: string
  name_ru: string
  name_kz?: string
  problem_index: number // 0..100
  indicators: Record<string, number | null>
}

export interface Overview {
  sources: number
  rows: number
  problems: number
  last_update: string
  headline: string
}

export interface SourceStatus {
  id: string
  name: string
  kind: 'api' | 'html' | 'pdf' | 'file' | 'registry'
  url: string
  domain: Domain | 'geo' | 'meta'
  rows: number
  period?: string
  last_fetched?: string
  status: 'ok' | 'stale' | 'error' | 'offline_snapshot'
  quality: number // 0..1
  license?: string
}

export interface PipelineEvent {
  ts: string
  source?: string
  stage: 'fetch' | 'parse' | 'clean' | 'load' | 'analyze' | 'done' | 'error'
  message: string
  rows?: number
}

export interface ScenarioRequest {
  kind: 'population' | 'hospitals' | 'schools' | 'emissions' | 'flood' | 'custom'
  params: Record<string, number | string>
}

export interface ScenarioResult {
  title: string
  metrics: Metric[]
  charts: ChartSpec[]
  scene: SceneAction[]
  receipt: DIReceipt
}

// ───────────────────────── Agent stream (Server-Sent Events, one JSON per event)
export type AgentEvent =
  | { type: 'step'; id: string; label: string; status: 'active' | 'completed' | 'error'; detail?: string }
  | { type: 'tool'; id: string; name: string; args: Record<string, unknown>; status: 'active' | 'completed' | 'error'; summary?: string }
  | { type: 'scene'; actions: SceneAction[] }
  | { type: 'chart'; spec: ChartSpec }
  | { type: 'metrics'; items: Metric[] }
  | { type: 'receipt'; receipt: DIReceipt }
  | { type: 'text'; delta: string }
  | { type: 'suggestions'; items: string[] }
  | { type: 'error'; message: string }
  | { type: 'done' }

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}
