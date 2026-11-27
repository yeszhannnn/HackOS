/** Owner: UI. DECISIONS — all problems with recommended solutions, total CAPEX, Pareto, lenses, timeline, report. */
import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { Check, FileDown, Map as MapIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { ChartSpec, ProblemDetail, SolutionCard, SolutionDetail } from '@/types/contracts'
import Chart from '../charts/Chart'
import { getProblem, getSolution, useProblems } from '../data'
import { Btn, EmptyState, Skeleton, fadeUp } from '../primitives'
import { fmtKzt, fmtNum, kztParts, plural } from '../format'
import { DOMAIN, STROKE } from '../tokens'
import { buildSolution, openProblem } from '../flow'
import { useUI } from '../uiStore'
import { LENS_LABELS } from '../problem/SolutionCards'

interface Row {
  p: ProblemDetail
  rec: SolutionCard | undefined
  det?: SolutionDetail
}

const lensAvg = (s: SolutionCard) => {
  const l = s.lenses
  return (l.ecology + l.health + l.economy + l.society + l.risk) / 5
}

export default function Decisions() {
  const problems = useProblems()
  const [rows, setRows] = useState<Row[] | null>(null)
  const [failed, setFailed] = useState(false)
  const accepted = useUI((s) => s.accepted)

  useEffect(() => {
    if (!problems.data) return
    let alive = true
    ;(async () => {
      const ds = await Promise.allSettled(problems.data!.map((p) => getProblem(p.slug)))
      const ok = ds.flatMap((d) => (d.status === 'fulfilled' ? [d.value] : []))
      const base: Row[] = ok
        .map((p) => ({ p, rec: p.solutions.find((s) => s.recommended) ?? p.solutions[0] }))
        .sort((a, b) => b.p.severity - a.p.severity)
      if (!alive) return
      setRows(base)
      setFailed(!ok.length && problems.data!.length > 0)
      const dets = await Promise.allSettled(base.map((r) => (r.rec ? getSolution(r.rec.id) : Promise.reject())))
      if (!alive) return
      setRows(base.map((r, i) => ({ ...r, det: dets[i].status === 'fulfilled' ? (dets[i] as PromiseFulfilledResult<SolutionDetail>).value : undefined })))
    })()
    return () => {
      alive = false
    }
  }, [problems.data])

  const total = rows?.reduce((a, r) => a + (r.rec?.capex_kzt ?? 0), 0) ?? 0
  const k = kztParts(total || 0)

  const pareto: ChartSpec | null = useMemo(() => {
    const all = rows?.flatMap((r) => r.p.solutions) ?? []
    if (!all.length) return null
    return {
      kind: 'scatter',
      title: 'Цена и польза каждого решения',
      subtitle: 'Лучшие — слева вверху: дёшево и полезно',
      unit: 'польза, 0–100',
      series: [
        { name: 'Рекомендуемые', tone: 'success', data: all.filter((s) => s.recommended).map((s) => [+(s.capex_kzt / 1e9).toFixed(2), Math.round(lensAvg(s))] as [number, number]) },
        { name: 'Другие варианты', tone: 'data', data: all.filter((s) => !s.recommended).map((s) => [+(s.capex_kzt / 1e9).toFixed(2), Math.round(lensAvg(s))] as [number, number]) },
      ],
      source: 'ось X — CAPEX, млрд ₸; ось Y — среднее по 5 линзам',
    }
  }, [rows])

  const lenses: ChartSpec | null = useMemo(() => {
    const rec = rows?.filter((r) => r.rec).slice(0, 4) ?? []
    if (!rec.length) return null
    return {
      kind: 'radar',
      title: 'Сравнение по 5 линзам',
      x: LENS_LABELS,
      max: 100,
      series: rec.map((r, i) => {
        const l = r.rec!.lenses
        return { name: r.p.title, data: [l.ecology, l.health, l.economy, l.society, l.risk], tone: (['success', 'data', 'ai', 'money'] as const)[i] }
      }),
    }
  }, [rows])

  const recCount = rows?.filter((r) => r.rec).length ?? 0
  const acceptedCount = rows?.filter((r) => r.p.solutions.some((x) => accepted[x.id])).length ?? 0
  const budget = (rows ?? [])
    .filter((r) => r.rec)
    .map((r) => ({ slug: r.p.slug, title: r.p.title, v: r.rec!.capex_kzt }))
    .sort((a, b) => b.v - a.v)
  const maxBudget = budget[0]?.v || 1

  return (
    <motion.section
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.18 } }}
      transition={{ duration: 0.18 }}
      className="pointer-events-auto absolute inset-0 z-20 bg-paper"
      aria-label="Решения"
    >
      <div className="scroll-thin absolute inset-0 overflow-y-auto">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-8 px-8 pb-20 pt-[112px]">
          <motion.header variants={fadeUp} initial="hidden" animate="show" className="flex items-end justify-between gap-6">
            <div className="flex flex-col gap-2">
              <h1 className="text-h1 text-ink">Решения для города</h1>
              <p className="text-body text-ink-70">Что сделать, сколько это стоит и что изменится для жителей.</p>
            </div>
            <Btn variant="primary" icon={FileDown} onClick={() => useUI.getState().setReportOpen(true)} disabled={!rows?.length}>
              Отчёт для акимата
            </Btn>
          </motion.header>

          {problems.error && (
            <div className="card">
              <EmptyState title="Данные о проблемах пока недоступны" hint="Как только сервер ответит, здесь появится сводка решений." onRetry={problems.reload} />
            </div>
          )}
          {failed && (
            <div className="card">
              <EmptyState title="Подробности по решениям пока недоступны" />
            </div>
          )}
          {!rows && !problems.error && (
            <div className="grid grid-cols-3 gap-6">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-56 rounded-lg" />
              ))}
            </div>
          )}

          {rows && rows.length > 0 && (
            <>
              {/* budget + price/benefit */}
              <div className="grid grid-cols-3 gap-6">
                <section className="card flex flex-col gap-5 p-6" aria-label="Бюджет">
                  <div className="flex flex-col gap-1">
                    <span className="text-label text-ink-70">Бюджет рекомендуемых решений</span>
                    <div className="flex items-baseline gap-2">
                      <span className="tabular text-display text-ink">{nfmt(k.value, k.decimals)}</span>
                      <span className="text-h2 text-ink-70">{k.unit}</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { v: rows.length, l: plural(rows.length, 'проблема', 'проблемы', 'проблем') },
                      { v: recCount, l: plural(recCount, 'решение', 'решения', 'решений') },
                      { v: acceptedCount, l: 'принято', green: true },
                    ].map((x) => (
                      <div key={x.l} className="well flex flex-col gap-0.5 px-3 py-2.5">
                        <span className={cn('tabular text-h1', x.green && x.v > 0 ? 'text-green' : 'text-ink')}>{x.v}</span>
                        <span className="text-caption text-ink-70">{x.l}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex flex-col gap-2">
                    <span className="text-caption text-ink-45">Куда уходят деньги</span>
                    {budget.slice(0, 8).map((b) => (
                      <div key={b.slug} className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 gap-y-1">
                        <span className="min-w-0 truncate text-caption text-ink-70" title={b.title}>
                          {b.title}
                        </span>
                        <span className="tabular text-caption font-semibold text-ink">{fmtKzt(b.v)}</span>
                        <span className="col-span-2 block h-1.5 overflow-hidden rounded-full bg-line">
                          <span className="block h-full rounded-full bg-green" style={{ width: `${Math.max(2, (b.v / maxBudget) * 100)}%` }} />
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
                <section className="card col-span-2 min-w-0 p-6">{pareto ? <Chart spec={pareto} height={360} /> : <Skeleton className="h-80" />}</section>
              </div>

              {/* per-problem cards */}
              <section aria-label="Проблемы и решения">
                <div className="mb-4">
                  <h2 className="text-h2 text-ink">Проблемы и рекомендуемые решения</h2>
                  <p className="mt-0.5 text-caption text-ink-45">От самой серьёзной к менее серьёзной</p>
                </div>
                <div className="grid grid-cols-3 gap-6">
                  {rows.map((r, i) => (
                    <ProblemTile key={r.p.slug} r={r} i={i} accepted={!!(r.rec && accepted[r.rec.id])} />
                  ))}
                </div>
              </section>

              <div className="grid grid-cols-5 gap-6">
                <section className="card col-span-2 min-w-0 p-6">{lenses && <Chart spec={lenses} height={380} />}</section>
                <section className="card col-span-3 min-w-0 p-6">
                  <h2 className="text-h2 text-ink">План всех проектов</h2>
                  <p className="mt-0.5 mb-5 text-caption text-ink-45">Сроки реализации по сметам, в годах от старта</p>
                  <Timeline rows={rows} />
                </section>
              </div>
            </>
          )}
        </div>
      </div>
    </motion.section>
  )
}

const nfmt = (v: number, d: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: 0 }).format(v)

function ProblemTile({ r, i, accepted }: { r: Row; i: number; accepted: boolean }) {
  const D = DOMAIN[r.p.domain] ?? DOMAIN.society
  const sev = Math.round(r.p.severity)
  return (
    <motion.div variants={fadeUp} initial="hidden" animate="show" custom={i} className="min-w-0">
      <article className="card card-interactive flex h-full flex-col gap-4 p-5">
        <div className="flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-paper text-ink">
            <D.icon className="size-[18px]" strokeWidth={STROKE} aria-hidden />
          </span>
          <span className="min-w-0 flex-1 text-caption text-ink-70">{D.ru}</span>
          <span className="flex items-center gap-2" title={`Серьёзность ${sev} из 100`}>
            <span className="block h-1.5 w-16 overflow-hidden rounded-full bg-line">
              <span className="block h-full rounded-full bg-ink" style={{ width: `${sev}%` }} />
            </span>
            <span className="tabular text-caption font-semibold text-ink">{sev}</span>
          </span>
        </div>
        <button type="button" onClick={() => openProblem(r.p.slug)} className="rounded-sm text-left">
          <h3 className="line-clamp-2 text-h2 text-ink">{r.p.title}</h3>
        </button>
        {r.rec ? (
          <div className="well flex flex-1 flex-col gap-1.5 p-4">
            <span className="inline-flex items-center gap-1 text-caption font-semibold text-green">
              {accepted && <Check className="size-3.5" strokeWidth={STROKE} aria-hidden />}
              {accepted ? 'Решение принято' : 'Рекомендуем'}
            </span>
            <span className="text-body text-ink">{r.rec.title}</span>
            <span className="text-body text-green">{r.rec.effect_text}</span>
            <span className="tabular mt-auto pt-1 text-h2 font-bold text-ink">{fmtKzt(r.rec.capex_kzt)}</span>
          </div>
        ) : (
          <div className="well flex-1 p-4 text-body text-ink-70">Решения готовятся</div>
        )}
        {r.rec && (
          <Btn size="sm" icon={MapIcon} className="self-start" onClick={() => openProblem(r.p.slug).then(() => buildSolution(r.rec!.id))}>
            Показать на карте
          </Btn>
        )}
      </article>
    </motion.div>
  )
}

function Timeline({ rows }: { rows: Row[] }) {
  const items = rows
    .filter((r) => r.det?.timeline?.length)
    .map((r) => ({ key: r.p.slug, title: r.rec!.title, start: Math.min(...r.det!.timeline.map((t) => t.start_month)), end: Math.max(...r.det!.timeline.map((t) => t.start_month + t.months)) }))
  if (!items.length) return <Skeleton className="h-40" />
  const max = Math.max(...items.map((i) => i.end))
  return (
    <div className="flex flex-col gap-4">
      {items.map((it) => (
        <div key={it.key} className="grid grid-cols-[minmax(0,260px)_1fr_48px] items-center gap-4">
          <span className="line-clamp-2 text-caption text-ink-70" title={it.title}>
            {it.title}
          </span>
          <div className="relative h-2 rounded-full bg-line">
            <div className="absolute top-0 h-full rounded-full bg-green" style={{ left: `${(it.start / max) * 100}%`, width: `${Math.max(1.5, ((it.end - it.start) / max) * 100)}%` }} />
          </div>
          <span className="tabular text-right text-caption text-ink-70">{fmtNum(it.end / 12, 1)} г</span>
        </div>
      ))}
    </div>
  )
}
