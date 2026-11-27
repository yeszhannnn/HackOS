import type {
  AgentEvent,
  ChatMessage,
  Overview,
  PipelineEvent,
  ProblemCard,
  ProblemDetail,
  ScenarioRequest,
  ScenarioResult,
  SolutionDetail,
  SourceStatus,
  ChartSpec,
} from '@/types/contracts'

const BASE = import.meta.env.VITE_API_URL ?? ''

async function get<T>(path: string): Promise<T> {
  const r = await fetch(`${BASE}${path}`)
  if (!r.ok) throw new Error(`${path}: ${r.status}`)
  return r.json() as Promise<T>
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!r.ok) throw new Error(`${path}: ${r.status}`)
  return r.json() as Promise<T>
}

/** Reads a text/event-stream response and yields parsed JSON events. */
async function* sse<T>(path: string, body: unknown, signal?: AbortSignal): AsyncGenerator<T> {
  const r = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(body),
    signal,
  })
  if (!r.ok || !r.body) throw new Error(`${path}: ${r.status}`)
  const reader = r.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let i: number
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i)
      buf = buf.slice(i + 2)
      const line = chunk.split('\n').find((l) => l.startsWith('data:'))
      if (line) yield JSON.parse(line.slice(5).trim()) as T
    }
  }
}

export const api = {
  overview: () => get<Overview>('/api/overview'),
  regions: () => get<GeoJSON.FeatureCollection>('/api/regions'),
  problems: (city = 'oskemen') => get<ProblemCard[]>(`/api/problems?city=${city}`),
  problem: (slug: string) => get<ProblemDetail>(`/api/problems/${slug}`),
  solution: (id: string) => get<SolutionDetail>(`/api/solutions/${id}`),
  sources: () => get<SourceStatus[]>('/api/datalab/sources'),
  datalabCharts: () => get<ChartSpec[]>('/api/datalab/charts'),
  correlations: () => get<ChartSpec>('/api/datalab/correlations'),
  nmuForecast: () => get<{ hours: string[]; risk: number[]; summary: string; charts: ChartSpec[] }>('/api/forecast/nmu'),
  plume: (q: { wind_dir_deg?: number; wind_speed?: number; emission_scale?: number } = {}) =>
    get<{ bbox: [number, number, number, number]; width: number; height: number; values: number[]; max: number }>(
      `/api/plume?${new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]))}`,
    ),
  simulate: (req: ScenarioRequest) => post<ScenarioResult>('/api/simulate', req),
  pipelineRun: (source?: string, signal?: AbortSignal) => sse<PipelineEvent>('/api/pipeline/run', { source }, signal),
  chat: (messages: ChatMessage[], signal?: AbortSignal) => sse<AgentEvent>('/api/agent/chat', { messages }, signal),
}
