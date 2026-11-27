/** Owner: UI. DATA LAB — proves "Data Intelligence": pipeline, sources, live run log, charts, NMU forecast, radar. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import Lenis from 'lenis'
import { Database, Eraser, Server, BrainCircuit, Lightbulb, RefreshCw, Radar as RadarIcon, Wind, TrendingUp, TrendingDown, ExternalLink } from 'lucide-react'
import Grainient from '@/components/reactbits/Grainient'
import StatusMark, { type StatusMarkStatus } from '@/components/reactbits/StatusMark'
import { AnimatedBeam } from '@/components/magicui/animated-beam'
import type { ChartSpec, PipelineEvent, SourceStatus } from '@/types/contracts'
import Chart from '../charts/Chart'
import { invalidateAll, runPipeline, useCorrelations, useDatalabCharts, useNmu, useOverview, useRadar, useSources } from '../data'
import { Btn, EmptyState, SectionLabel, Skeleton, ToneDot } from '../primitives'
import { fmtInt, fmtNum, timeAgo } from '../format'
import { DOMAIN, TONE, alpha } from '../tokens'
import { openProblem } from '../flow'
import type { Domain } from '@/types/contracts'

const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export default function DataLab() {
  const wrap = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)

  // Lenis scoped to this scroll container only (never the map)
  useEffect(() => {
    if (reduce || !wrap.current || !content.current) return
    const lenis = new Lenis({ wrapper: wrap.current, content: content.current, lerp: 0.12, smoothWheel: true })
    let raf = 0
    const loop = (t: number) => {
      lenis.raf(t)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      lenis.destroy()
    }
  }, [])

  return (
    <motion.section
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.35 } }}
      transition={{ duration: 0.5 }}
      className="pointer-events-auto absolute inset-0 z-20 bg-ink-950"
      aria-label="Data Lab"
    >
      <div className="absolute inset-0 opacity-45">
        <Grainient colors={['#03070a', '#0b161d', '#0e3b3a', '#1d2a5c', '#060d12']} speed={0.35} grainAmount={0.05} interactive={false} clickSwirl={false} dpr={0.75} />
      </div>
      <div aria-hidden className="absolute inset-0 bg-[linear-gradient(180deg,rgba(3,7,10,.55),rgba(3,7,10,.82))]" />
      <div ref={wrap} className="scroll-soft absolute inset-0 overflow-y-auto">
        <div ref={content} className="mx-auto flex max-w-[1240px] flex-col gap-6 px-8 pb-16 pt-[112px]">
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
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
      <div className="text-[13px] font-semibold uppercase tracking-[0.16em] text-cyan-400">Data Lab</div>
      <h1 className="mt-1.5 font-display text-[34px] font-semibold leading-tight tracking-tight text-ink-50">Как данные превращаются в решения</h1>
      <p className="mt-2 max-w-[62ch] text-[17px] leading-snug text-ink-200">
        Каждая цифра в Qala AI — из открытого источника или из модели с описанным методом. Здесь видно всё: откуда данные, как их чистят и что из них следует.
      </p>
    </motion.div>
  )
}

// ───────────────────────── pipeline + live log
type StageKey = 'fetch' | 'clean' | 'load' | 'analyze' | 'done'
const STAGE_OF: Record<PipelineEvent['stage'], StageKey> = { fetch: 'fetch', parse: 'clean', clean: 'clean', load: 'load', analyze: 'analyze', done: 'done', error: 'done' }

function Pipeline() {
  const ov = useOverview()
  const src = useSources()
  const box = useRef<HTMLDivElement>(null)
  const refs = [useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null), useRef<HTMLDivElement>(null)]
  const [log, setLog] = useState<PipelineEvent[]>([])
  const [running, setRunning] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const ctrl = useRef<AbortController | null>(null)
  const logRef = useRef<HTMLDivElement>(null)

  useEffect(() => () => ctrl.current?.abort(), [])
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' })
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
  const status = (k: StageKey): StatusMarkStatus => {
    if (failed && lastStage === k) return 'failed'
    if (reached.has('done') || (lastStage && order.indexOf(lastStage) > order.indexOf(k))) return 'done'
    if (running && (lastStage === k || (!lastStage && k === 'fetch'))) return 'running'
    return reached.has(k) ? 'done' : 'pending'
  }
  const order: StageKey[] = ['fetch', 'clean', 'load', 'analyze', 'done']
  const okSources = src.data?.filter((s) => s.status !== 'error').length

  const nodes = [
    { k: 'fetch' as StageKey, icon: Database, label: 'Источники', value: ov.data ? `${ov.data.sources}` : src.data ? `${src.data.length}` : '—', hint: okSources != null ? `${okSources} на связи` : 'открытые данные', c: TONE.data },
    { k: 'clean' as StageKey, icon: Eraser, label: 'Очистка', value: 'дубли, выбросы', hint: 'единые единицы', c: '#8ee3fb' },
    { k: 'load' as StageKey, icon: Server, label: 'PostgreSQL', value: ov.data ? fmtNum(ov.data.rows) : '—', hint: 'строк + PostGIS', c: TONE.ai },
    { k: 'analyze' as StageKey, icon: BrainCircuit, label: 'Модели', value: 'корреляции, прогноз', hint: 'бэктест, Монте-Карло', c: '#c6bcff' },
    { k: 'done' as StageKey, icon: Lightbulb, label: 'Проблемы → решения', value: ov.data ? `${ov.data.problems} проблем` : '—', hint: 'со сметами', c: TONE.success },
  ]

  return (
    <section className="glass !rounded-[30px] p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <SectionLabel tone="data">Конвейер данных</SectionLabel>
          <div className="text-[15px] text-ink-300">
            {ov.data ? `Последнее обновление ${timeAgo(ov.data.last_update)}` : ov.error ? 'Сервер данных не отвечает' : 'Загружаем…'}
          </div>
        </div>
        <Btn variant="primary" icon={RefreshCw} magnetic onClick={run} disabled={running} className={running ? '[&>svg]:animate-spin' : ''}>
          {running ? 'Обновляем…' : 'Обновить данные'}
        </Btn>
      </div>

      <div ref={box} className="relative mt-6 grid grid-cols-5 gap-4">
        {nodes.map((n, i) => {
          const st = status(n.k)
          return (
            <div key={n.k} className="relative z-10 flex flex-col items-center gap-2 text-center">
              <div
                ref={refs[i]}
                className="flex size-16 items-center justify-center rounded-[20px] bg-ink-800 transition-shadow duration-500"
                style={{ color: n.c, boxShadow: `inset 0 0 0 1px ${alpha(n.c, 0.4)}, 0 0 ${st === 'running' ? 40 : 22}px ${alpha(n.c, st === 'running' ? 0.6 : 0.25)}` }}
              >
                <n.icon className="size-7" />
              </div>
              <div className="text-[16px] font-semibold text-ink-50">{n.label}</div>
              <div className="tabular text-[15px] font-medium" style={{ color: n.c }}>
                {n.value}
              </div>
              <div className="-mt-1 text-[13px] text-ink-300">{n.hint}</div>
              {(running || log.length > 0) && (
                <StatusMark status={st} size={18} label={{ pending: 'ждёт', running: 'идёт', done: 'готово', failed: 'ошибка', cancelled: 'отмена' }[st]} fontSize={12} color={n.c} doneColor={TONE.success} errorColor={TONE.danger} />
              )}
            </div>
          )
        })}
        {refs.slice(0, -1).map((r, i) => (
          <AnimatedBeam
            key={i}
            containerRef={box}
            fromRef={r}
            toRef={refs[i + 1]}
            pathColor="#b5c8cf"
            pathOpacity={0.1}
            pathWidth={2}
            gradientStartColor={nodes[i].c}
            gradientStopColor={nodes[i + 1].c}
            duration={running ? 1.6 : 4}
            delay={i * 0.5}
          />
        ))}
      </div>

      {(log.length > 0 || running || failed) && (
        <div ref={logRef} data-lenis-prevent className="scroll-soft mt-6 max-h-56 overflow-y-auto rounded-[18px] border border-white/[0.07] bg-black/50 p-4 font-mono text-[13px] leading-relaxed">
          {log.map((e, i) => (
            <motion.div key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} className="flex gap-3">
              <span className="shrink-0 text-ink-500">{new Date(e.ts).toLocaleTimeString('ru-RU')}</span>
              <span className="w-16 shrink-0" style={{ color: e.stage === 'error' ? TONE.danger : e.stage === 'done' ? TONE.success : TONE.data }}>
                {e.stage}
              </span>
              <span className="text-ink-100">{e.message}</span>
              {e.source && <span className="text-ink-400">[{e.source}]</span>}
              {e.rows != null && <span className="ml-auto shrink-0 text-cyan-300">+{fmtInt(e.rows)} строк</span>}
            </motion.div>
          ))}
          {running && <div className="mt-1 animate-pulse text-ink-400">▌</div>}
          {failed && <div className="text-coral-300">Не удалось запустить обновление: сервер данных не отвечает. Данные в системе — из последнего снимка.</div>}
        </div>
      )}
    </section>
  )
}

// ───────────────────────── sources table
const STATUS: Record<SourceStatus['status'], { label: string; tone: 'success' | 'warning' | 'danger' | 'data' }> = {
  ok: { label: 'на связи', tone: 'success' },
  stale: { label: 'устарел', tone: 'warning' },
  error: { label: 'ошибка', tone: 'danger' },
  offline_snapshot: { label: 'снимок', tone: 'data' },
}

function SourcesTable() {
  const { data, error, loading, reload } = useSources()
  return (
    <section className="glass !rounded-[30px] p-6">
      <SectionLabel tone="data">Источники данных {data ? `· ${data.length}` : ''}</SectionLabel>
      {loading && <Skeleton className="h-64" />}
      {error && <EmptyState title="Список источников пока недоступен" hint="Сервер данных не ответил." onRetry={reload} />}
      {data && (
        <div className="overflow-x-auto" data-lenis-prevent>
          <table className="w-full border-separate border-spacing-y-1.5 text-left text-[15px]">
            <thead className="text-[12.5px] uppercase tracking-[0.1em] text-ink-400">
              <tr>
                <th className="px-3 font-medium">Источник</th>
                <th className="px-3 font-medium">Тип</th>
                <th className="px-3 text-right font-medium">Строк</th>
                <th className="px-3 font-medium">Период</th>
                <th className="px-3 font-medium">Качество</th>
                <th className="px-3 font-medium">Статус</th>
                <th className="px-3 font-medium">Лицензия</th>
              </tr>
            </thead>
            <tbody>
              {data.map((s, i) => {
                const st = STATUS[s.status] ?? STATUS.ok
                const q = Math.round(s.quality * 100)
                const qc = q >= 80 ? TONE.success : q >= 60 ? TONE.warning : TONE.danger
                return (
                  <motion.tr
                    key={s.id}
                    initial={{ opacity: 0, y: 8 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ delay: i * 0.04 }}
                    className="bg-white/[0.025] transition-colors hover:bg-white/[0.05] [&>td:first-child]:rounded-l-[14px] [&>td:last-child]:rounded-r-[14px]"
                  >
                    <td className="px-3 py-2.5">
                      <a href={s.url} target="_blank" rel="noreferrer" className="group inline-flex items-center gap-1.5 font-medium text-ink-50 hover:text-cyan-300">
                        {s.name}
                        <ExternalLink className="size-3.5 opacity-0 transition group-hover:opacity-100" />
                      </a>
                    </td>
                    <td className="px-3 font-mono text-[12.5px] text-ink-300">{s.kind}</td>
                    <td className="tabular px-3 text-right text-cyan-300">{fmtInt(s.rows)}</td>
                    <td className="px-3 font-mono text-[12.5px] text-ink-300">{s.period ?? '—'}</td>
                    <td className="px-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-20 overflow-hidden rounded-full bg-white/[0.07]">
                          <motion.div className="h-full rounded-full" style={{ background: qc }} initial={{ width: 0 }} whileInView={{ width: `${q}%` }} viewport={{ once: true }} transition={{ duration: 0.9 }} />
                        </div>
                        <span className="tabular text-[13px] text-ink-300">{q}%</span>
                      </div>
                    </td>
                    <td className="px-3">
                      <span className="inline-flex items-center gap-2 text-[14px]" style={{ color: TONE[st.tone] }}>
                        <ToneDot tone={st.tone} pulse={s.status === 'ok'} /> {st.label}
                      </span>
                    </td>
                    <td className="px-3 text-[13px] text-ink-300">{s.license ?? '—'}</td>
                  </motion.tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

// ───────────────────────── charts: NMU + correlations + datalab charts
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

  return (
    <div className="grid grid-cols-2 gap-6">
      <section className="glass relative overflow-hidden !rounded-[30px] p-6">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-coral-400/15 blur-3xl" />
        <div className="flex items-start justify-between gap-3">
          <SectionLabel tone="danger">
            <Wind className="size-4" /> Раннее предупреждение о смоге
          </SectionLabel>
          {auc != null && <span className="rounded-full bg-iris-400/12 px-2.5 py-1 font-mono text-[12px] text-iris-300">бэктест AUC {fmtNum(auc, 2)}</span>}
        </div>
        {nmu.loading && <Skeleton className="h-64" />}
        {nmu.error && <EmptyState title="Прогноз пока недоступен" onRetry={nmu.reload} />}
        {nmu.data && (
          <>
            <p className="mb-3 text-[17px] leading-snug text-ink-50">{nmu.data.summary}</p>
            {peak != null && (
              <div className="mb-2 text-[14px] text-ink-300">
                Пик риска: <span className="font-semibold text-coral-300">{Math.round(peak * 100)}%</span>
              </div>
            )}
            {nmuSpec && <Chart spec={nmuSpec} height={200} hideHeader />}
          </>
        )}
      </section>
      <section className="glass !rounded-[30px] p-6">
        {corr.loading && <Skeleton className="h-80" />}
        {corr.error && <EmptyState title="Корреляции пока недоступны" onRetry={corr.reload} />}
        {corr.data && <Chart spec={corr.data} height={300} />}
      </section>
      {charts.loading && [0, 1].map((i) => <Skeleton key={i} className="h-72 !rounded-[30px]" />)}
      {charts.error && (
        <div className="col-span-2">
          <EmptyState title="Графики пока недоступны" onRetry={charts.reload} />
        </div>
      )}
      {charts.data?.map((c, i) => (
        <motion.section
          key={c.title + i}
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-40px' }}
          transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
          className="glass !rounded-[30px] p-6"
        >
          <Chart spec={c} height={240} />
        </motion.section>
      ))}
    </div>
  )
}

// ───────────────────────── problem radar
function RadarList() {
  const { data, error, loading, reload } = useRadar()
  return (
    <section className="glass !rounded-[30px] p-6">
      <SectionLabel tone="ai">
        <RadarIcon className="size-4" /> Problem Radar — отклонения, которые нашёл алгоритм
      </SectionLabel>
      {loading && <Skeleton className="h-40" />}
      {error && <EmptyState title="Радар пока недоступен" onRetry={reload} />}
      {data && data.length === 0 && <div className="text-ink-300">Отклонений не найдено.</div>}
      <div className="grid grid-cols-2 gap-2.5">
        {data?.map((r, i) => {
          const D = DOMAIN[r.domain as Domain]
          const strong = Math.abs(r.z) >= 2.5
          const c = strong ? TONE.danger : Math.abs(r.z) >= 2 ? TONE.warning : TONE.data
          const Dir = r.direction === 'down' || r.z < 0 ? TrendingDown : TrendingUp
          return (
            <motion.button
              key={r.id}
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.05 }}
              disabled={!r.problem_slug}
              onClick={() => r.problem_slug && openProblem(r.problem_slug)}
              className="flex min-h-[60px] items-center gap-3 rounded-[18px] bg-white/[0.03] px-4 py-3 text-left transition hover:bg-white/[0.06] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint-400/70 disabled:cursor-default"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px]" style={{ background: alpha(c, 0.12), color: c }}>
                {D ? <D.icon className="size-5" /> : <Dir className="size-5" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15.5px] font-medium text-ink-50">{r.title}</span>
                {r.metric && <span className="font-mono text-[12px] text-ink-400">{r.metric}</span>}
              </span>
              <span className="tabular flex shrink-0 items-center gap-1 font-mono text-[14px] font-semibold" style={{ color: c }}>
                <Dir className="size-4" /> z = {fmtNum(r.z, 1)}
              </span>
            </motion.button>
          )
        })}
      </div>
    </section>
  )
}
