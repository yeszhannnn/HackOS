/** Owner: UI. DECISIONS — all problems with recommended solutions, total CAPEX, Pareto, lenses, timeline, report. */
import { useEffect, useMemo, useState } from 'react'
import { motion } from 'motion/react'
import { FileDown, Hammer, Landmark, Sparkles } from 'lucide-react'
import Counter from '@/components/reactbits/Counter'
import { MagicCard } from '@/components/magicui/magic-card'
import type { ChartSpec, ProblemDetail, SolutionCard, SolutionDetail } from '@/types/contracts'
import Chart from '../charts/Chart'
import { getProblem, getSolution, useProblems } from '../data'
import { Btn, EmptyState, SectionLabel, Skeleton } from '../primitives'
import { fmtKzt, fmtNum, kztParts } from '../format'
import { DOMAIN, TONE, alpha, severityTone } from '../tokens'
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

  return (
    <motion.section
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.35 } }}
      className="pointer-events-auto absolute inset-0 z-20 overflow-hidden bg-ink-950"
      aria-label="Решения"
    >
      <div aria-hidden className="qala-aurora absolute inset-0 opacity-80" />
      <div className="scroll-soft absolute inset-0 overflow-y-auto" data-lenis-prevent>
        <div className="mx-auto flex max-w-[1240px] flex-col gap-6 px-8 pb-16 pt-[112px]">
          <div className="flex items-end justify-between gap-6">
            <div>
              <div className="text-[13px] font-semibold uppercase tracking-[0.16em] text-mint-400">Решения для города</div>
              <h1 className="mt-1.5 font-display text-[34px] font-semibold leading-tight tracking-tight text-ink-50">Что сделать, сколько стоит и что изменится</h1>
            </div>
            <Btn variant="primary" icon={FileDown} magnetic onClick={() => useUI.getState().setReportOpen(true)} disabled={!rows?.length}>
              Отчёт для акимата
            </Btn>
          </div>

          {problems.error && <EmptyState title="Данные о проблемах пока недоступны" hint="Как только сервер ответит, здесь появится сводка решений." onRetry={problems.reload} />}
          {failed && <EmptyState title="Подробности по решениям пока недоступны" />}
          {!rows && !problems.error && (
            <div className="grid grid-cols-3 gap-4">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-48 !rounded-[26px]" />
              ))}
            </div>
          )}

          {rows && rows.length > 0 && (
            <>
              {/* bento: total + pareto */}
              <div className="grid grid-cols-3 gap-4">
                <Tile className="flex flex-col justify-between">
                  <div>
                    <SectionLabel tone="money">
                      <Landmark className="size-4" /> Общий бюджет рекомендуемых решений
                    </SectionLabel>
                    <div className="flex items-baseline gap-2">
                      <Counter value={k.value} decimals={k.decimals} locale="ru-RU" fontSize={58} fontWeight={600} textColor="#f5c451" className="leading-none [text-shadow:0_0_36px_rgba(245,196,81,.45)]" />
                      <span className="text-[22px] font-medium text-gold-400">{k.unit}</span>
                    </div>
                  </div>
                  <div className="mt-6 grid grid-cols-2 gap-3 text-[15px]">
                    <div className="rounded-[16px] bg-white/[0.04] p-3">
                      <div className="font-display text-[26px] font-semibold text-coral-400">{rows.length}</div>
                      <div className="text-ink-300">проблем</div>
                    </div>
                    <div className="rounded-[16px] bg-white/[0.04] p-3">
                      <div className="font-display text-[26px] font-semibold text-mint-400">{Object.keys(accepted).length}</div>
                      <div className="text-ink-300">решений принято</div>
                    </div>
                  </div>
                </Tile>
                <Tile className="col-span-2">{pareto && <Chart spec={pareto} height={260} />}</Tile>
              </div>

              {/* per-problem cards */}
              <div className="grid grid-cols-3 gap-4">
                {rows.map((r, i) => (
                  <ProblemTile key={r.p.slug} r={r} i={i} accepted={!!(r.rec && accepted[r.rec.id])} />
                ))}
              </div>

              <div className="grid grid-cols-5 gap-4">
                <Tile className="col-span-2">{lenses && <Chart spec={lenses} height={300} />}</Tile>
                <Tile className="col-span-3">
                  <SectionLabel>План всех проектов</SectionLabel>
                  <Timeline rows={rows} />
                </Tile>
              </div>
            </>
          )}
        </div>
      </div>
    </motion.section>
  )
}

const Tile = ({ children, className = '' }: { children: React.ReactNode; className?: string }) => (
  <motion.div
    initial={{ opacity: 0, y: 16, filter: 'blur(6px)' }}
    whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
    viewport={{ once: true }}
    transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
    className={`glass !rounded-[26px] p-5 ${className}`}
  >
    {children}
  </motion.div>
)

function ProblemTile({ r, i, accepted }: { r: Row; i: number; accepted: boolean }) {
  const tone = severityTone(r.p.severity)
  const c = TONE[tone]
  const D = DOMAIN[r.p.domain] ?? DOMAIN.society
  return (
    <motion.div initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.06, duration: 0.5 }} className="rounded-[26px]">
      <MagicCard className="h-full !rounded-[26px]" gradientSize={240} gradientColor={alpha(c, 0.1)} gradientFrom={c} gradientTo={TONE.success}>
        <div className="relative z-40 flex h-full flex-col gap-3 p-5">
          <button onClick={() => openProblem(r.p.slug)} className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint-400/70">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px]" style={{ background: alpha(c, 0.12), color: c }}>
              <D.icon className="size-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-[12px] uppercase tracking-[0.1em]" style={{ color: c }}>
                проблема · {Math.round(r.p.severity)}/100
              </span>
              <span className="block truncate text-[17px] font-semibold text-ink-50">{r.p.title}</span>
            </span>
          </button>
          {r.rec ? (
            <div className="flex flex-1 flex-col gap-1.5 rounded-[16px] bg-mint-400/[0.05] p-3 ring-1 ring-mint-400/15">
              <span className="inline-flex items-center gap-1 text-[12px] font-semibold uppercase tracking-[0.1em] text-mint-400">
                <Sparkles className="size-3.5" /> {accepted ? 'принято' : 'рекомендуем'}
              </span>
              <span className="text-[15.5px] font-medium leading-snug text-ink-50">{r.rec.title}</span>
              <span className="text-[14.5px] text-mint-400">{r.rec.effect_text}</span>
              <span className="mt-auto font-display text-[20px] font-semibold text-gold-400">{fmtKzt(r.rec.capex_kzt)}</span>
            </div>
          ) : (
            <div className="text-[14px] text-ink-300">Решения готовятся</div>
          )}
          {r.rec && (
            <Btn icon={Hammer} size="sm" onClick={() => openProblem(r.p.slug).then(() => buildSolution(r.rec!.id))}>
              Показать на карте
            </Btn>
          )}
        </div>
      </MagicCard>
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
    <div className="flex flex-col gap-3">
      {items.map((it, i) => (
        <div key={it.key} className="grid grid-cols-[180px_1fr_56px] items-center gap-3">
          <span className="truncate text-[14px] text-ink-100" title={it.title}>
            {it.title}
          </span>
          <div className="relative h-3.5 rounded-full bg-white/[0.05]">
            <motion.div
              className="absolute top-0 h-full rounded-full"
              style={{ left: `${(it.start / max) * 100}%`, background: `linear-gradient(90deg, ${alpha(TONE.data, 0.6)}, ${TONE.success})`, boxShadow: `0 0 12px ${alpha(TONE.success, 0.45)}` }}
              initial={{ width: 0 }}
              whileInView={{ width: `${((it.end - it.start) / max) * 100}%` }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.1, duration: 0.9 }}
            />
          </div>
          <span className="tabular text-right text-[13px] text-ink-300">{fmtNum(it.end / 12, 1)} г</span>
        </div>
      ))}
    </div>
  )
}
