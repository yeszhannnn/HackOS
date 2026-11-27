/**
 * Owner: UI. Data hooks for screens: fetch through lib/api.ts, cache per key, graceful errors.
 * `?mock=1` in DEV swaps in ui/mock.ts (dynamic import → never in production bundles).
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { api } from '@/lib/api'
import type { ChartSpec, Domain, PipelineEvent } from '@/types/contracts'

export const isMock: boolean =
  import.meta.env.DEV && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('mock')

export interface RadarItem {
  id: string
  title: string
  metric?: string
  z: number
  domain?: Domain | string
  direction?: 'up' | 'down'
  problem_slug?: string
  detected_at?: string
}

export interface NmuForecast {
  hours: string[]
  risk: number[]
  summary: string
  charts: ChartSpec[]
  auc?: number
  backtest?: { auc?: number; [k: string]: unknown }
}

type Mock = typeof import('./mock')
const loadMock = (): Promise<Mock> => import('./mock')

async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(`${import.meta.env.VITE_API_URL ?? ''}${path}`)
  if (!r.ok) throw new Error(`${path}: ${r.status}`)
  return r.json() as Promise<T>
}

/** All endpoints the UI reads; each has an optional dev mock. */
export const endpoints = {
  overview: { real: api.overview, mock: (m: Mock) => m.overview },
  problems: { real: () => api.problems(), mock: (m: Mock) => m.problems },
  problem: (slug: string) => ({ real: () => api.problem(slug), mock: (m: Mock) => m.problemDetails[slug] }),
  solution: (id: string) => ({ real: () => api.solution(id), mock: (m: Mock) => m.solutionDetails[id] }),
  sources: { real: api.sources, mock: (m: Mock) => m.sources },
  datalabCharts: { real: api.datalabCharts, mock: (m: Mock) => m.datalabCharts },
  correlations: { real: api.correlations, mock: (m: Mock) => m.correlations },
  nmu: { real: () => api.nmuForecast() as Promise<NmuForecast>, mock: (m: Mock) => m.nmu },
  radar: {
    real: async () => {
      const r = await getJson<RadarItem[] | { items: RadarItem[] }>('/api/analytics/radar')
      return Array.isArray(r) ? r : (r.items ?? [])
    },
    mock: (m: Mock) => m.radar,
  },
}

interface Endpoint<T> {
  real: () => Promise<T>
  mock: (m: Mock) => T
}

// ───────── tiny cache with subscribers (so two components share one request)
type Entry = { data?: unknown; error?: Error; promise?: Promise<unknown>; at: number }
const cache = new Map<string, Entry>()
const subs = new Set<() => void>()
let version = 0
const notify = () => {
  version++
  subs.forEach((f) => f())
}

export function fetchOnce<T>(key: string, ep: Endpoint<T>, force = false): Promise<T> {
  const e = cache.get(key)
  if (!force && e?.data !== undefined) return Promise.resolve(e.data as T)
  if (!force && e?.promise) return e.promise as Promise<T>
  const p = (async () => {
    if (isMock) {
      const m = await loadMock()
      await new Promise((r) => setTimeout(r, 350))
      const v = ep.mock(m)
      if (v === undefined) throw new Error('нет данных')
      return v
    }
    return ep.real()
  })()
  cache.set(key, { ...e, promise: p, error: undefined, at: Date.now() })
  notify()
  p.then(
    (data) => {
      cache.set(key, { data, at: Date.now() })
      notify()
    },
    (error: Error) => {
      cache.set(key, { error, at: Date.now() })
      notify()
    },
  )
  return p
}

export interface Resource<T> {
  data: T | undefined
  error: Error | undefined
  loading: boolean
  reload: () => void
}

export function useResource<T>(key: string | null, ep: Endpoint<T> | null): Resource<T> {
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => version,
  )
  useEffect(() => {
    if (key && ep) fetchOnce(key, ep).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const reload = useCallback(() => {
    if (key && ep) fetchOnce(key, ep, true).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  const e = key ? cache.get(key) : undefined
  return {
    data: e?.data as T | undefined,
    error: e?.error,
    loading: !!key && !e?.data && !e?.error,
    reload,
  }
}

export const useOverview = () => useResource('overview', endpoints.overview)
export const useProblems = () => useResource('problems', endpoints.problems)
export const useProblem = (slug: string | null) => useResource(slug ? `problem:${slug}` : null, slug ? endpoints.problem(slug) : null)
export const useSolution = (id: string | null) => useResource(id ? `solution:${id}` : null, id ? endpoints.solution(id) : null)
export const useSources = () => useResource('sources', endpoints.sources)
export const useDatalabCharts = () => useResource('datalabCharts', endpoints.datalabCharts)
export const useCorrelations = () => useResource('correlations', endpoints.correlations)
export const useNmu = () => useResource('nmu', endpoints.nmu)
export const useRadar = () => useResource('radar', endpoints.radar)

export const getProblem = (slug: string) => fetchOnce(`problem:${slug}`, endpoints.problem(slug))
export const getSolution = (id: string) => fetchOnce(`solution:${id}`, endpoints.solution(id))
export const getProblems = () => fetchOnce('problems', endpoints.problems)

export async function* runPipeline(signal?: AbortSignal): AsyncGenerator<PipelineEvent> {
  if (isMock) {
    const m = await loadMock()
    yield* m.pipelineRun()
    return
  }
  yield* api.pipelineRun(undefined, signal)
}

/** used by "Обновить данные" to refresh every cached resource */
export function invalidateAll() {
  cache.clear()
  notify()
}

export function useNow(ms = 30000) {
  const [n, setN] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => setN(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return n
}
