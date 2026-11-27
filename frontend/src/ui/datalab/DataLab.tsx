/** Owner: UI. DATA LAB — proves "Data Intelligence": pipeline, sources, live run log, charts, NMU forecast, radar. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import {
  BrainCircuit,
  Check,
  ChevronRight,
  Database,
  Eraser,
  ExternalLink,
  Lightbulb,
  RefreshCw,
  Server,
  TrendingDown,
  TrendingUp,
  X,
  type LucideIcon,
} from 'lucide-react'
import type { ChartSpec, Domain, PipelineEvent, SourceStatus } from '@/types/contracts'
import { cn } from '@/lib/utils'
import Chart from '../charts/Chart'
import { invalidateAll, runPipeline, useCorrelations, useDatalabCharts, useNmu, useOverview, useRadar, useSources } from '../data'
import { Btn, EmptyState, Skeleton, fadeUp } from '../primitives'
import { fmtInt, fmtNum, plural, timeAgo } from '../format'
import { DOMAIN, STROKE } from '../tokens'
import { openProblem } from '../flow'

export default function DataLab() {
  return (
    <motion.section
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.18 } }}
      transition={{ duration: 0.18 }}
      className="pointer-events-auto absolute inset-0 z-20 bg-paper"
      aria-label="Data Lab"
    >
      <div className="scroll-thin absolute inset-0 overflow-y-auto">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-10 px-8 pb-20 pt-[112px]">
          <Header />
          <Pipeline />
          <SourcesTable />
          <ChartsGrid />
          <RadarList />
        </div>
      </div>
    </motion.section>
  )
}

function Header() {
  return (
    <motion.header variants={fadeUp} initial="hidden" animate="show" className="flex flex-col gap-2">
      <h1 className="text-h1 text-ink">Как данные превращаются в решения</h1>
      <p className="max-w-[68ch] text-body text-ink-70">
        Каждая цифра в Qala AI взята из открытого источника или из модели с описанным методом. Здесь видно всё: откуда данные, как их чистят и что из них следует.
      </p>
    </motion.header>
  )
}

function SectionHead({ title, hint, children }: { title: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div className="min-w-0">
        <h2 className="text-h2 text-ink">{title}</h2>
        {hint && <p className="mt-0.5 text-caption text-ink-45">{hint}</p>}
      </div>
      {children}
    </div>
  )
}

// ───────────────────────── pipeline + live log
type StageKey = 'fetch' | 'clean' | 'load' | 'analyze' | 'done'
type StageState = 'idle' | 'pending' | 'running' | 'done' | 'failed'
const STAGE_OF: Record<PipelineEvent['stage'], StageKey> = { fetch: 'fetch', parse: 'clean', clean: 'clean', load: 'load', analyze: 'analyze', done: 'done', error: 'done' }
const ORDER: StageKey[] = ['fetch', 'clean', 'load', 'analyze', 'done']
const STAGE_RU: Record<PipelineEvent['stage'], string> = {
  fetch: 'загрузка',
  parse: 'разбор',
  clean: 'очистка',
  load: 'в базу',
  analyze: 'анализ',
  done: 'готово',
  error: 'ошибка',
}

function StageStatus({ st }: { st: StageState }) {
  if (st === 'idle') return null
  const map: Record<Exclude<StageState, 'idle'>, { label: string; cls: string; icon?: LucideIcon }> = {
    pending: { label: 'ждёт', cls: 'bg-paper text-ink-45' },
    running: { label: 'идёт', cls: 'bg-paper text-ink-70' },
    done: { label: 'готово', cls: 'bg-green-tint text-green-ink', icon: Check },
    failed: { label: 'ошибка', cls: 'bg-paper text-ink', icon: X },
  }
  const m = map[st]
  return (
    <span className={cn('inline-flex w-fit items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-caption', m.cls, st === 'running' && 'animate-skeleton')}>
      {m.icon && <m.icon className="size-3.5" strokeWidth={STROKE} aria-hidden />}
      {m.label}
    </span>
  )
}

function Pipeline() {
  const ov = useOverview()
  const src = useSources()
  const [log, setLog] = useState<PipelineEvent[]>([])
  const [running, setRunning] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const ctrl = useRef<AbortController | null>(null)
  const logRef = useRef<HTMLOListElement>(null)

  useEffect(() => () => ctrl.current?.abort(), [])
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight })
  }, [log])

  const run = async () => {
    setRunning(true)
    setFailed(null)
    setLog([])
    ctrl.current = new AbortController()
    try {
      for await (const ev of runPipeline(ctrl.current.signal)) {
        setLog((l) => [...l, ev])
        if (ev.stage === 'done') invalidateAll()
      }
    } catch (e) {
      setFailed(e instanceof Error ? e.message : 'ошибка')
    } finally {
      setRunning(false)
    }
  }

  const reached = new Set(log.map((e) => STAGE_OF[e.stage]))
  const lastStage = log.length ? STAGE_OF[log[log.length - 1].stage] : null
  const status = (k: StageKey): StageState => {
    if (!running && !log.length && !failed) return 'idle'
    if (failed && (lastStage === k || (!lastStage && k === 'fetch'))) return 'failed'
    if (reached.has('done') || (lastStage && ORDER.indexOf(lastStage) > ORDER.indexOf(k))) return 'done'
    if (running && (lastStage === k || (!lastStage && k === 'fetch'))) return 'running'
    return reached.has(k) ? 'done' : 'pending'
  }
  const nSrc = ov.data?.sources ?? src.data?.length
  const okSources = src.data?.filter((s) => s.status !== 'error').length

  const nodes: { k: StageKey; icon: LucideIcon; label: string; value: string; hint: string; green?: boolean }[] = [
    {
      k: 'fetch',
      icon: Database,
      label: 'Источники',
      value: nSrc != null ? `${nSrc} ${plural(nSrc, 'источник', 'источника', 'источников')}` : '—',
      hint: okSources != null ? `${okSources} доступны` : 'открытые данные',
    },
    { k: 'clean', icon: Eraser, label: 'Очистка', value: 'дубли и выбросы', hint: 'единые единицы' },
    { k: 'load', icon: Server, label: 'База данных', value: ov.data ? `${fmtNum(ov.data.rows)} строк` : '—', hint: 'PostgreSQL + PostGIS' },
    { k: 'analyze', icon: BrainCircuit, label: 'Модели', value: 'связи и прогноз', hint: 'бэктест, Монте-Карло' },
    {
      k: 'done',
      icon: Lightbulb,
      label: 'Решения',
      value: ov.data ? `${ov.data.problems} ${plural(ov.data.problems, 'проблема', 'проблемы', 'проблем')}` : '—',
      hint: 'со сметами решений',
      green: true,
    },
  ]

  return (
    <section aria-label="Конвейер данных">
      <SectionHead
        title="Конвейер данных"
        hint={ov.data ? `Последнее обновление ${timeAgo(ov.data.last_update)}` : ov.error ? 'Сервер данных не отвечает' : 'Загружаем…'}
      >
        <Btn variant="primary" icon={RefreshCw} onClick={run} disabled={running}>
          {running ? 'Обновляем…' : 'Обновить данные'}
        </Btn>
      </SectionHead>

      <ol className="grid grid-cols-5 gap-8">
        {nodes.map((n, i) => {
          const st = status(n.k)
          return (
            <motion.li key={n.k} variants={fadeUp} initial="hidden" animate="show" custom={i} className="relative">
              <div className={cn('card flex h-full flex-col gap-3 p-5 transition-colors duration-[180ms]', st === 'running' && 'border-green-line')}>
                <div className="flex items-start justify-between gap-2">
                  <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-sm', n.green ? 'bg-green-tint text-green' : 'bg-paper text-ink')}>
                    <n.icon className="size-[18px]" strokeWidth={STROKE} aria-hidden />
                  </span>
                  <StageStatus st={st} />
                </div>
                <div className="flex flex-col gap-0.5">
                  <h3 className="text-h2 text-ink">{n.label}</h3>
                  <div className="tabular text-body font-semibold text-ink">{n.value}</div>
                  <div className="text-caption text-ink-45">{n.hint}</div>
                </div>
              </div>
              {i < nodes.length - 1 && (
                <span aria-hidden className="absolute top-1/2 -right-8 flex w-8 -translate-y-1/2 items-center justify-center">
                  <span className="absolute inset-x-0 top-1/2 h-px bg-line-strong" />
                  <span className="relative flex size-5 items-center justify-center rounded-full border border-line bg-paper text-ink-45">
                    <ChevronRight className="size-3" strokeWidth={STROKE} />
                  </span>
                </span>
              )}
            </motion.li>
          )
        })}
      </ol>

      {(log.length > 0 || running || failed) && (
        <div className="card mt-6 overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-3">
            <span className="text-label text-ink">Журнал обновления</span>
            <span className="text-caption text-ink-45">
              {log.length} {plural(log.length, 'событие', 'события', 'событий')}
            </span>
          </div>
          <ol ref={logRef} className="scroll-thin max-h-72 overflow-y-auto px-5 py-2" aria-live="polite">
            {log.map((e, i) => (
              <li key={i} className="grid grid-cols-[72px_88px_1fr_auto] items-baseline gap-3 border-b border-line py-2 last:border-b-0">
                <span className="tabular text-caption text-ink-45">{new Date(e.ts).toLocaleTimeString('ru-RU')}</span>
                <span
                  className={cn(
                    'w-fit whitespace-nowrap rounded-full px-2 text-caption',
                    e.stage === 'done' ? 'bg-green-tint text-green-ink' : e.stage === 'error' ? 'bg-paper text-ink' : 'bg-paper text-ink-70',
                  )}
                >
                  {STAGE_RU[e.stage] ?? e.stage}
                </span>
                <span className="min-w-0 text-body text-ink">
                  {e.message}
                  {e.source && <span className="text-caption text-ink-45"> · {e.source}</span>}
                </span>
                <span className="tabular whitespace-nowrap text-caption text-ink-70">{e.rows != null ? `+${fmtInt(e.rows)} строк` : ''}</span>
              </li>
            ))}
            {running && <li className="animate-skeleton py-2 text-caption text-ink-45">Обновляем…</li>}
            {failed && (
              <li className="py-2 text-body text-ink">
                Не удалось запустить обновление: сервер данных не отвечает. Данные в системе взяты из последнего снимка.
              </li>
            )}
          </ol>
        </div>
      )}
    </section>
  )
}

// ───────────────────────── sources table
const STATUS: Record<SourceStatus['status'], { label: string; cls: string }> = {
  ok: { label: 'на связи', cls: 'bg-green-tint text-green-ink' },
  stale: { label: 'устарел', cls: 'bg-paper text-ink-70' },
  error: { label: 'ошибка', cls: 'bg-paper text-ink' },
  offline_snapshot: { label: 'снимок', cls: 'bg-paper text-ink-70' },
}
const KIND: Record<SourceStatus['kind'], string> = { api: 'API', html: 'сайт', pdf: 'PDF', file: 'файл', registry: 'реестр' }
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']

/** "2022-01-01 — 2026-11-27" → "2022–2026"; "2026-11-27 — 2026-12-02" → "27 ноя – 2 дек 2026"; "2017 (до реформы 2022)" → "2017". */
function shortPeriod(p?: string): string {
  if (!p) return '—'
  const dates = [...p.matchAll(/(\d{4})-(\d{2})-(\d{2})/g)].map((m) => ({ y: +m[1], m: +m[2], d: +m[3] }))
  if (dates.length >= 2) {
    const [a, b] = [dates[0], dates[dates.length - 1]]
    if (a.y === b.y) return `${a.d} ${MONTHS[a.m - 1]} – ${b.d} ${MONTHS[b.m - 1]} ${b.y}`
    return `${a.y}–${b.y}`
  }
  const years = [...p.replace(/\(.*?\)/g, '').matchAll(/\b(19|20)\d{2}\b/g)].map((m) => +m[0])
  if (!years.length) return p
  const lo = Math.min(...years)
  const hi = Math.max(...years)
  return lo === hi ? `${lo}` : `${lo}–${hi}`
}

function SourcesTable() {
  const { data, error, loading, reload } = useSources()
  return (
    <section aria-label="Источники данных">
      <SectionHead title="Источники данных" hint={data ? `${data.length} ${plural(data.length, 'источник', 'источника', 'источников')}, наведите на период, чтобы увидеть точные даты` : undefined} />
      {loading && <Skeleton className="h-80 rounded-lg" />}
      {error && (
        <div className="card">
          <EmptyState title="Список источников пока недоступен" hint="Сервер данных не ответил." onRetry={reload} />
        </div>
      )}
      {data && (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] table-fixed border-collapse text-left">
              <colgroup>
                <col />
                <col className="w-[92px]" />
                <col className="w-[104px]" />
                <col className="w-[168px]" />
                <col className="w-[148px]" />
                <col className="w-[116px]" />
                <col className="w-[156px]" />
              </colgroup>
              <thead>
                <tr className="text-label text-ink-45">
                  <th className="px-5 py-3 font-semibold">Источник</th>
                  <th className="px-3 py-3 font-semibold">Тип</th>
                  <th className="px-3 py-3 text-right font-semibold">Строк</th>
                  <th className="px-3 py-3 font-semibold">Период</th>
                  <th className="px-3 py-3 font-semibold">Качество</th>
                  <th className="px-3 py-3 font-semibold">Статус</th>
                  <th className="py-3 pr-5 pl-3 font-semibold">Лицензия</th>
                </tr>
              </thead>
              <tbody>
                {data.map((s) => {
                  const st = STATUS[s.status] ?? STATUS.ok
                  const q = Math.round(s.quality * 100)
                  return (
                    <tr key={s.id} className="border-t border-line align-middle transition-colors duration-[180ms] hover:bg-paper/60">
                      <td className="px-5 py-3">
                        <a href={s.url} target="_blank" rel="noreferrer" className="group inline-flex items-start gap-1.5 text-body text-ink hover:text-green-ink">
                          <span className="line-clamp-2">{s.name}</span>
                          <ExternalLink className="mt-1 size-3.5 shrink-0 text-ink-45 opacity-0 transition-opacity duration-[180ms] group-hover:opacity-100" strokeWidth={STROKE} aria-hidden />
                        </a>
                      </td>
                      <td className="px-3 py-3">
                        <span className="inline-flex whitespace-nowrap rounded-full bg-paper px-2.5 py-0.5 text-caption text-ink-70">{KIND[s.kind] ?? s.kind}</span>
                      </td>
                      <td className="tabular px-3 py-3 text-right text-body text-ink">{fmtInt(s.rows)}</td>
                      <td className="px-3 py-3 whitespace-nowrap text-caption text-ink-70" title={s.period}>
                        {shortPeriod(s.period)}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <span className="block h-1.5 w-16 overflow-hidden rounded-full bg-line">
                            <span className="block h-full rounded-full bg-green" style={{ width: `${q}%` }} />
                          </span>
                          <span className="tabular text-caption text-ink-70">{q}%</span>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-caption', st.cls)}>
                          {s.status === 'ok' && <span className="size-1.5 rounded-full bg-green" />}
                          {st.label}
                        </span>
                      </td>
                      <td className="py-3 pr-5 pl-3 text-caption text-ink-45">
                        <span className="line-clamp-2">{s.license ?? '—'}</span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}

// ───────────────────────── charts: NMU + correlations + datalab charts
/** UI-layer clean-up of backend chart specs so nothing is truncated. */
function tidy(c: ChartSpec): ChartSpec {
  // domain keys ("society") → plain Russian
  if (c.x?.length && c.x.every((x) => typeof x === 'string' && x in DOMAIN)) {
    return { ...c, x: c.x.map((x) => DOMAIN[x as Domain].ru) }
  }
  return c
}

function ChartCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={cn('card min-w-0 p-6', className)}>{children}</section>
}

function ChartsGrid() {
  const nmu = useNmu()
  const corr = useCorrelations()
  const charts = useDatalabCharts()
  const nmuSpec: ChartSpec | null = useMemo(() => {
    if (!nmu.data?.risk?.length) return null
    return {
      kind: 'area',
      title: 'Риск смога на 72 часа',
      unit: '%',
      x: nmu.data.hours,
      series: [{ name: 'Риск НМУ', data: nmu.data.risk.map((r) => Math.round(r * 100)), tone: 'danger' }],
      source: 'модель НМУ: ERA5 + Казгидромет',
    }
  }, [nmu.data])
  const auc = nmu.data?.auc ?? nmu.data?.backtest?.auc
  const peak = nmu.data?.risk?.length ? Math.max(...nmu.data.risk) : null
  // the "rows per source" bar duplicates the sources table above (and its labels are whole source names)
  const list = (charts.data ?? []).filter((c) => !/по источникам/i.test(c.title)).map(tidy)

  return (
    <section aria-label="Что видно в данных">
      <SectionHead title="Что видно в данных" hint="Графики строятся напрямую из базы, без ручной правки" />
      <div className="grid grid-cols-2 gap-6">
        <ChartCard>
          <div className="mb-3 flex flex-col items-start gap-2">
            <h3 className="text-h2 text-ink">Раннее предупреждение о смоге</h3>
            {auc != null && <span className="whitespace-nowrap rounded-full bg-paper px-2.5 py-1 text-caption text-ink-70">точность на истории: AUC {fmtNum(auc, 2)}</span>}
          </div>
          {nmu.loading && <Skeleton className="h-64" />}
          {nmu.error && <EmptyState title="Прогноз пока недоступен" onRetry={nmu.reload} />}
          {nmu.data && (
            <>
              <p className="text-body text-ink-70">{nmu.data.summary}</p>
              {peak != null && (
                <div className="mt-3 mb-2 flex items-baseline gap-2">
                  <span className="tabular text-num text-ink">{Math.round(peak * 100)}%</span>
                  <span className="text-caption text-ink-45">пиковый риск за 3 дня</span>
                </div>
              )}
              {nmuSpec && <Chart spec={nmuSpec} height={200} hideHeader />}
            </>
          )}
        </ChartCard>
        {list[0] ? (
          <ChartCard>
            <Chart spec={list[0]} height={300} />
          </ChartCard>
        ) : (
          charts.loading && <Skeleton className="h-80 rounded-lg" />
        )}
        <ChartCard className="col-span-2">
          {corr.loading && <Skeleton className="h-96" />}
          {corr.error && <EmptyState title="Корреляции пока недоступны" onRetry={corr.reload} />}
          {corr.data && <Chart spec={corr.data} height={440} />}
        </ChartCard>
        {charts.error && (
          <div className="col-span-2">
            <EmptyState title="Графики пока недоступны" onRetry={charts.reload} />
          </div>
        )}
        {list.slice(1).map((c, i) => (
          <ChartCard key={c.title + i}>
            <Chart spec={c} height={260} />
          </ChartCard>
        ))}
      </div>
    </section>
  )
}

// ───────────────────────── problem radar
/** The radar endpoint has two shapes in the wild (RadarItem and {signal_id, severity, evidence}); normalise in the UI layer. */
function normRadar(raw: unknown) {
  const r = raw as Record<string, unknown> & { evidence?: Record<string, unknown> }
  const z = typeof r.z === 'number' ? r.z : typeof r.evidence?.z === 'number' ? (r.evidence.z as number) : null
  const sev = typeof r.severity === 'number' ? r.severity : z != null ? Math.min(100, Math.abs(z) * 30) : 0
  return {
    id: String(r.id ?? r.signal_id ?? ''),
    title: String(r.title ?? ''),
    note: (r.metric ?? r.method) as string | undefined,
    domain: r.domain as string | undefined,
    slug: r.problem_slug as string | undefined,
    down: r.direction === 'down' || (z != null && z < 0),
    z,
    sev,
  }
}
function RadarList() {
  const { data, error, loading, reload } = useRadar()
  return (
    <section aria-label="Отклонения">
      <SectionHead title="Отклонения, которые нашёл алгоритм" hint="Problem Radar сравнивает каждый показатель с его нормой (z-оценка)" />
      {loading && <Skeleton className="h-40 rounded-lg" />}
      {error && (
        <div className="card">
          <EmptyState title="Радар пока недоступен" onRetry={reload} />
        </div>
      )}
      {data && data.length === 0 && <div className="card p-6 text-body text-ink-70">Отклонений не найдено.</div>}
      {data && data.length > 0 && (
        <div className="grid grid-cols-2 gap-3">
          {data.map(normRadar).sort((a, b) => b.sev - a.sev).map((r, i) => {
            const D = DOMAIN[r.domain as Domain]
            const Dir = r.down ? TrendingDown : TrendingUp
            const Icon = D?.icon ?? Dir
            return (
              <button
                key={r.id || i}
                disabled={!r.slug}
                onClick={() => r.slug && openProblem(r.slug)}
                className={cn('card flex min-h-[76px] items-center gap-4 px-4 py-3 text-left', r.slug ? 'card-interactive' : 'cursor-default')}
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-paper text-ink">
                  <Icon className="size-[18px]" strokeWidth={STROKE} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-body text-ink">{r.title}</span>
                  {r.note && <span className="mt-0.5 line-clamp-1 text-caption text-ink-45">{r.note}</span>}
                </span>
                <span className="flex w-24 shrink-0 flex-col items-end gap-1.5">
                  <span className="tabular text-label text-ink">{r.z != null ? `z = ${fmtNum(r.z, 1)}` : `${Math.round(r.sev)}/100`}</span>
                  <span className="block h-1.5 w-full overflow-hidden rounded-full bg-line" title={`серьёзность ${Math.round(r.sev)} из 100`}>
                    <span className="block h-full rounded-full bg-ink" style={{ width: `${Math.max(4, Math.min(100, r.sev))}%` }} />
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
