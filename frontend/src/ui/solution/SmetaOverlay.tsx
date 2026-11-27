/** Owner: UI. SMETA overlay: cost, effect, payback, before→after, cost waterfall, plan, risks, Monte Carlo, affected, analogs, decision. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, FileDown, ShieldCheck, X } from 'lucide-react'
import { useApp } from '@/store/app'
import { cn } from '@/lib/utils'
import type { ChartSpec, Metric, RiskItem, SolutionDetail } from '@/types/contracts'
import { useSolution } from '../data'
import { useUI } from '../uiStore'
import { useT } from '../i18n'
import Chart from '../charts/Chart'
import { BigMetric, Btn, EmptyState, IconBtn, SectionLabel, Skeleton, Thinking } from '../primitives'
import { fmtKzt, fmtNum, kztParts, plural } from '../format'
import { STROKE } from '../tokens'
import { closeSmeta } from '../flow'
import { SourceChips } from '../problem/ReceiptChain'
import { BASE, EDGE, PANEL_TOP, SLIDE } from '../shell/layout'

const HOLD_MS = 1400

export default function SmetaOverlay() {
  const t = useT()
  const id = useApp((s) => s.selectedSolution)
  const { data: s, error, reload } = useSolution(id)
  const accepted = useUI((st) => (id ? !!st.accepted[id] : false))

  // give the map room: tuck the chat away while the smeta is open
  useEffect(() => {
    useApp.getState().setChatOpen(false)
    const k = (e: KeyboardEvent) => e.key === 'Escape' && closeSmeta()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  return (
    <motion.section
      role="dialog"
      aria-label="Смета решения"
      initial={{ x: 32, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 32, opacity: 0, transition: { duration: 0.16 } }}
      transition={SLIDE}
      className="surface pointer-events-auto absolute z-40 flex flex-col overflow-hidden"
      style={{ right: EDGE, top: PANEL_TOP, bottom: EDGE, width: 'min(760px, calc(100vw - 480px))', minWidth: 640 }}
    >
      <header className="flex shrink-0 items-center gap-2 px-3 pt-3">
        <Btn icon={ArrowLeft} variant="ghost" onClick={closeSmeta} className="px-3">
          К решениям
        </Btn>
        <div className="flex-1" />
        <span className="flex h-8 items-center gap-2 rounded-full bg-green-tint px-3 text-caption font-semibold text-green-ink">
          <span className="size-2 rounded-full bg-green" /> Строим на карте
        </span>
        <IconBtn icon={X} label={t('close')} onClick={closeSmeta} />
      </header>

      <div className="scroll-thin relative min-h-0 flex-1 overflow-y-auto px-6 pb-8 pt-3" data-lenis-prevent>
        {!s && !error && (
          <div className="flex flex-col gap-4 pt-2">
            <Thinking>Собираю смету по реальным проектам-аналогам…</Thinking>
            <Skeleton className="h-24" />
            <div className="grid grid-cols-2 gap-4">
              <Skeleton className="h-64" />
              <Skeleton className="h-64" />
            </div>
          </div>
        )}
        {error && !s && <EmptyState className="mt-4" title="Смета пока недоступна" hint="Сервер не ответил. Попробуйте ещё раз." onRetry={reload} />}
        {s && <Body s={s} />}
      </div>

      {s && (
        <footer className="flex shrink-0 items-center gap-4 border-t border-line px-6 py-4">
          <Decision s={s} accepted={accepted} />
        </footer>
      )}
    </motion.section>
  )
}

function Decision({ s, accepted }: { s: SolutionDetail; accepted: boolean }) {
  const t = useT()
  return (
    <AnimatePresence mode="wait" initial={false}>
      {!accepted ? (
        <motion.div key="hold" exit={{ opacity: 0, transition: { duration: 0.12 } }} className="flex w-full items-center gap-4">
          <HoldToConfirm label={t('accept')} onDone={() => useUI.getState().accept(s.id)} />
          <span className="max-w-[44ch] text-caption text-ink-45">Удерживайте кнопку полторы секунды — так решение не примется случайно.</span>
        </motion.div>
      ) : (
        <motion.div key="done" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={BASE} className="flex w-full flex-wrap items-center gap-3">
          <span className="flex h-12 items-center gap-2 rounded-full bg-green-tint px-5 text-label text-green-ink">
            <CheckCircle2 className="size-[18px] text-green" strokeWidth={STROKE} aria-hidden /> {t('accepted')}
          </span>
          <Btn variant="primary" size="lg" icon={FileDown} onClick={() => useUI.getState().setReportOpen(true)}>
            {t('report')}
          </Btn>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/** Press and hold: a green fill sweeps across the pill; releasing early rolls it back. Keyboard: hold Space/Enter. */
function HoldToConfirm({ label, onDone }: { label: string; onDone: () => void }) {
  const [holding, setHolding] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const start = () => {
    if (timer.current) return
    setHolding(true)
    timer.current = setTimeout(() => {
      timer.current = null
      onDone()
    }, HOLD_MS)
  }
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    setHolding(false)
  }
  useEffect(() => cancel, [])

  const content = (
    <>
      <ShieldCheck className="size-[18px] shrink-0" strokeWidth={STROKE} aria-hidden />
      {label}
    </>
  )
  return (
    <button
      type="button"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture?.(e.pointerId)
        start()
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onPointerLeave={cancel}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault()
          start()
        }
      }}
      onKeyUp={(e) => (e.key === ' ' || e.key === 'Enter') && cancel()}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={label}
      className="relative h-12 shrink-0 select-none overflow-hidden rounded-full border border-green-line bg-green-tint text-label text-green-ink"
      style={{ touchAction: 'none' }}
    >
      <span className="flex h-full items-center gap-2 px-6">{content}</span>
      {/* the fill: same content in white on green, revealed left → right */}
      <span
        aria-hidden
        className="absolute inset-0 flex items-center gap-2 bg-green px-6 text-card"
        style={{
          clipPath: holding ? 'inset(0 0 0 0)' : 'inset(0 100% 0 0)',
          transition: `clip-path ${holding ? HOLD_MS : 200}ms ${holding ? 'linear' : 'var(--ease-out)'}`,
        }}
      >
        {content}
      </span>
    </button>
  )
}

function Body({ s }: { s: SolutionDetail }) {
  const k = kztParts(s.capex_kzt)
  const capex = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: k.decimals }).format(k.value)
  const costSpec: ChartSpec = useMemo(
    () => ({
      kind: 'waterfall',
      title: 'Из чего складывается стоимость',
      unit: 'млрд ₸',
      x: s.costs.map((c) => c.name),
      series: [{ name: 'Стоимость', data: s.costs.map((c) => +(c.value_kzt / 1e9).toFixed(3)), tone: 'money' }],
      source: s.costs.some((c) => c.analog) ? `аналоги: ${[...new Set(s.costs.map((c) => c.analog).filter(Boolean))].join('; ')}` : undefined,
    }),
    [s],
  )
  const mc = s.monte_carlo
  const mcSpec: ChartSpec | null = useMemo(
    () =>
      mc?.samples?.length
        ? { kind: 'histogram', title: 'Сколько может стоить на самом деле', subtitle: `${mc.samples.length} симуляций Монте-Карло`, series: [{ name: 'симуляций', data: mc.samples, tone: 'money' }] }
        : null,
    [mc],
  )

  return (
    <div className="flex flex-col gap-7">
      <div>
        <div className="text-label text-ink-45">Смета и план</div>
        <h2 className="mt-1 text-h1 text-ink">{s.title}</h2>
        <p className="mt-2 max-w-[64ch] text-body text-ink-70">{s.summary}</p>
      </div>

      {/* hero numbers — static */}
      <div className="flex flex-col gap-3">
        <div className="well flex flex-wrap items-end justify-between gap-x-6 gap-y-2 p-5">
          <div>
            <div className="text-label text-ink-70">Стоимость (CAPEX)</div>
            <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
              <span className="tabular text-display text-ink">{capex}</span>
              <span className="text-h2 text-ink-70">{k.unit}</span>
            </div>
          </div>
          {s.opex_kzt_year != null && (
            <div className="pb-1 text-right text-caption text-ink-70">
              + <b className="font-semibold text-ink">{fmtKzt(s.opex_kzt_year)}</b> в год
              <br />
              на содержание
            </div>
          )}
        </div>
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-3">
          <div className="rounded-lg border border-green-line bg-green-tint p-4">
            <div className="text-caption text-green-ink">Эффект</div>
            <div className="mt-1 text-body font-semibold text-green-ink">{s.effect_text}</div>
          </div>
          <div className="well flex flex-col justify-center p-4">
            <div className="flex items-center gap-1.5 text-caption text-ink-70">
              <Clock className="size-3.5" strokeWidth={STROKE} aria-hidden /> Окупаемость
            </div>
            <div className="tabular mt-1 text-h1 text-ink">
              {s.payback_years != null ? `${fmtNum(s.payback_years)} ${plural(Math.round(s.payback_years), 'год', 'года', 'лет')}` : '—'}
            </div>
          </div>
        </div>
      </div>

      {s.before_after.length > 0 && (
        <div>
          <SectionLabel>Что изменится</SectionLabel>
          <div className="flex flex-col divide-y divide-line rounded-lg border border-line">
            {s.before_after.map((m) => (
              <BeforeAfter key={m.label} m={m} />
            ))}
          </div>
        </div>
      )}

      <Card>
        <Chart spec={costSpec} height={230} />
      </Card>

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <SectionLabel>План работ</SectionLabel>
          <Gantt items={s.timeline} />
        </Card>
        <Card>
          <SectionLabel>Риски и что делаем</SectionLabel>
          <Risks risks={s.risks} />
        </Card>
      </div>

      {mcSpec && mc && (
        <Card>
          <Chart
            spec={mcSpec}
            height={190}
            marks={[
              { value: mc.p10, label: `p10 ${fmtNum(mc.p10, 1)}`, tone: 'neutral' },
              { value: mc.p50, label: `p50 ${fmtNum(mc.p50, 1)}`, tone: 'money' },
              { value: mc.p90, label: `p90 ${fmtNum(mc.p90, 1)}`, tone: 'neutral' },
            ]}
          />
          <div className="well mt-3 px-4 py-3 text-body text-ink-70">
            С вероятностью 80% стоимость будет от <b className="font-semibold text-ink">{fmtNum(mc.p10, 1)}</b> до{' '}
            <b className="font-semibold text-ink">
              {fmtNum(mc.p90, 1)} {mc.unit}
            </b>
            , скорее всего — <b className="font-semibold text-ink">{fmtNum(mc.p50, 1)} {mc.unit}</b>.
          </div>
        </Card>
      )}

      {s.affected.length > 0 && (
        <div>
          <SectionLabel>Кого это касается</SectionLabel>
          <div className="grid grid-cols-3 gap-3">
            {s.affected.map((m) => (
              <div key={m.label} className="well p-4">
                <BigMetric m={m} size={28} className="[&>div:first-child]:flex-wrap" />
              </div>
            ))}
          </div>
        </div>
      )}

      {s.analogs.length > 0 && (
        <div>
          <SectionLabel>Реальные проекты-аналоги (откуда цены)</SectionLabel>
          <SourceChips sources={s.analogs} />
        </div>
      )}
    </div>
  )
}

const Card = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <div className={cn('min-w-0 rounded-lg border border-line bg-card p-4', className)}>{children}</div>
)

function BeforeAfter({ m }: { m: Metric }) {
  const after = m.value
  const before = m.delta != null && m.delta > -1 ? after / (1 + m.delta) : null
  const good = (m.delta ?? 0) < 0
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
      <div className="min-w-[180px] flex-1 text-body text-ink-70">{m.label}</div>
      <div className="flex items-baseline gap-2">
        {before != null && after !== 0 && (
          <>
            <span className="tabular text-body text-ink-45">{fmtNum(before)}</span>
            <ArrowRight className="size-4 self-center text-ink-45" strokeWidth={STROKE} aria-hidden />
          </>
        )}
        {after !== 0 && <span className="tabular text-h2 font-bold text-ink">{fmtNum(after)}</span>}
        {m.unit && after !== 0 && <span className="text-caption text-ink-70">{m.unit}</span>}
      </div>
      {m.delta != null && (
        <span
          className={cn(
            'tabular inline-flex h-6 items-center rounded-full px-2.5 text-caption font-semibold',
            good ? 'bg-green-tint text-green-ink' : 'bg-paper text-ink',
          )}
        >
          {m.delta > 0 ? '+' : '−'}
          {Math.round(Math.abs(m.delta) * 100)}%
        </span>
      )}
    </div>
  )
}

function Gantt({ items }: { items: SolutionDetail['timeline'] }) {
  if (!items.length) return <div className="text-body text-ink-45">—</div>
  const end = Math.max(...items.map((i) => i.start_month + i.months))
  const years = Math.ceil(end / 12)
  return (
    <div className="flex flex-col gap-3">
      {items.map((it) => (
        <div key={it.phase} className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3 text-[15px] leading-[20px]">
            <span className="text-ink">{it.phase}</span>
            <span className="tabular shrink-0 text-caption text-ink-45">{it.months} мес</span>
          </div>
          <div className="relative h-2 rounded-full bg-line">
            <div
              className="absolute top-0 h-full rounded-full bg-green"
              style={{ left: `${(it.start_month / end) * 100}%`, width: `${Math.max(1.5, (it.months / end) * 100)}%` }}
            />
          </div>
        </div>
      ))}
      <div className="mt-0.5 flex justify-between text-caption text-ink-45">
        {Array.from({ length: years + 1 }, (_, y) => (
          <span key={y}>{y === 0 ? 'старт' : `${y} г`}</span>
        ))}
      </div>
    </div>
  )
}

const IMPACT = { high: 'сильное', medium: 'среднее', low: 'слабое' } as const

function Risks({ risks }: { risks: RiskItem[] }) {
  if (!risks.length) return <div className="text-body text-ink-45">Существенных рисков не найдено.</div>
  const sorted = [...risks].sort((a, b) => b.probability - a.probability)
  return (
    <ul className="flex flex-col gap-3">
      {sorted.map((r) => (
        <li key={r.name} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[15px] font-semibold leading-[20px] text-ink">{r.name}</span>
            <span className="tabular shrink-0 text-caption text-ink-45">{Math.round(r.probability * 100)}%</span>
          </div>
          <div className="text-caption text-ink-45">влияние {IMPACT[r.impact]}</div>
          {r.mitigation && <div className="text-caption text-ink-70">{r.mitigation}</div>}
        </li>
      ))}
    </ul>
  )
}
