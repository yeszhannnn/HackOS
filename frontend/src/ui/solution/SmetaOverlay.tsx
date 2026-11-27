/** Owner: UI. SMETA overlay: costs, timeline, risks, before→after, Monte Carlo, affected, analogs, decision. */
import { useEffect, useMemo, useRef } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, ArrowRight, CheckCircle2, FileDown, Hammer, ShieldCheck, X } from 'lucide-react'
import HoldButton from '@/components/reactbits/HoldButton'
import ClickSpark, { type ClickSparkHandle } from '@/components/reactbits/ClickSpark'
import { useApp } from '@/store/app'
import type { ChartSpec, Metric, RiskItem, SolutionDetail } from '@/types/contracts'
import { useSolution } from '../data'
import { useUI } from '../uiStore'
import { useT } from '../i18n'
import Chart from '../charts/Chart'
import { BigMetric, Btn, EmptyState, SectionLabel, Skeleton, Thinking, ToneDot } from '../primitives'
import { fmtKzt, fmtNum, kztParts } from '../format'
import { TONE, alpha } from '../tokens'
import { closeSmeta } from '../flow'
import { SourceChips } from '../problem/ReceiptChain'
import Counter from '@/components/reactbits/Counter'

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
      initial={{ x: 80, opacity: 0, filter: 'blur(10px)' }}
      animate={{ x: 0, opacity: 1, filter: 'blur(0px)' }}
      exit={{ x: 80, opacity: 0, filter: 'blur(10px)', transition: { duration: 0.3 } }}
      transition={{ type: 'spring', stiffness: 200, damping: 30 }}
      className="glass-strong pointer-events-auto absolute bottom-4 right-4 top-[92px] z-40 flex w-[min(820px,calc(100vw-120px))] flex-col overflow-hidden !rounded-[30px] shadow-glow-mint"
    >
      <div aria-hidden className="pointer-events-none absolute -left-20 -top-28 size-80 rounded-full bg-gold-400/10 blur-3xl" />
      <header className="relative flex items-center gap-2 px-4 pt-4">
        <Btn icon={ArrowLeft} variant="ghost" size="sm" onClick={closeSmeta}>
          К решениям
        </Btn>
        <div className="flex-1" />
        <span className="flex items-center gap-2 rounded-full bg-mint-400/10 px-3 py-1.5 text-[13px] font-medium text-mint-300">
          <ToneDot tone="success" pulse /> Строим на карте
        </span>
        <button onClick={closeSmeta} aria-label={t('close')} className="flex size-11 items-center justify-center rounded-full text-ink-300 hover:bg-white/10 hover:text-ink-50">
          <X className="size-5" />
        </button>
      </header>

      <div className="scroll-soft relative min-h-0 flex-1 overflow-y-auto px-6 pb-32 pt-2" data-lenis-prevent>
        {!s && !error && (
          <div className="flex flex-col gap-4 pt-2">
            <Thinking>ИИ собирает смету по реальным проектам-аналогам…</Thinking>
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
        <footer className="pointer-events-none absolute inset-x-0 bottom-0 bg-[linear-gradient(180deg,transparent,rgba(6,13,18,.95)_38%)] px-6 pb-5 pt-12">
          <div className="pointer-events-auto flex items-center justify-between gap-4">
            <Decision s={s} accepted={accepted} />
          </div>
        </footer>
      )}
    </motion.section>
  )
}

function Decision({ s, accepted }: { s: SolutionDetail; accepted: boolean }) {
  const t = useT()
  const spark = useRef<ClickSparkHandle>(null)
  return (
    <ClickSpark
      ref={spark}
      sparkColor={['#5cf2c2', '#3cc8f0', '#f5c451', '#9b8cff']}
      sparkCount={22}
      sparkRadius={130}
      sparkSize={18}
      duration={900}
      shape="star"
      glow={1}
      ring
      className="!h-auto"
      disabled
    >
      <AnimatePresence mode="wait" initial={false}>
        {!accepted ? (
          <motion.div key="hold" exit={{ opacity: 0, scale: 0.96 }} className="flex items-center gap-4">
            <HoldButton
              size="lg"
              holdTime={1400}
              radius={20}
              backgroundColor="rgba(92,242,194,.12)"
              fillColor="linear-gradient(120deg,#9bf8d9,#5cf2c2 45%,#3cc8f0)"
              textColor="#9bf8d9"
              fillTextColor="#03231a"
              icon={<ShieldCheck className="size-5" />}
              doneIcon={<CheckCircle2 className="size-5" />}
              doneLabel={t('accepted')}
              resetAfter={0}
              className="!h-14 !px-7 !text-[17px] ring-1 ring-mint-400/35"
              onHold={() => {
                spark.current?.spark()
                setTimeout(() => useUI.getState().accept(s.id), 700)
              }}
            >
              {t('accept')}
            </HoldButton>
            <span className="max-w-[26ch] text-[14px] leading-snug text-ink-300">Удерживайте кнопку 1,5 секунды — так решение не примется случайно.</span>
          </motion.div>
        ) : (
          <motion.div key="done" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-center gap-3">
            <span className="flex h-14 items-center gap-2 rounded-[20px] bg-mint-400/15 px-5 text-[17px] font-semibold text-mint-300 ring-1 ring-mint-400/40">
              <CheckCircle2 className="size-5" /> {t('accepted')}
            </span>
            <Btn variant="primary" size="lg" icon={FileDown} magnetic onClick={() => useUI.getState().setReportOpen(true)}>
              {t('report')}
            </Btn>
          </motion.div>
        )}
      </AnimatePresence>
    </ClickSpark>
  )
}

function Body({ s }: { s: SolutionDetail }) {
  const k = kztParts(s.capex_kzt)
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
    <div className="flex flex-col gap-6">
      <div>
        <div className="text-[13px] font-semibold uppercase tracking-[0.14em] text-gold-400">Смета и план</div>
        <h2 className="mt-1 font-display text-[26px] font-semibold leading-tight tracking-tight text-ink-50">{s.title}</h2>
        <p className="mt-1.5 max-w-[60ch] text-[16px] leading-snug text-ink-200">{s.summary}</p>
      </div>

      {/* hero numbers */}
      <div className="grid grid-cols-4 gap-3">
        <div className="col-span-2 rounded-[20px] border border-gold-400/20 bg-gold-400/[0.06] p-4">
          <div className="text-[13px] text-ink-300">Стоимость (CAPEX)</div>
          <div className="mt-1 flex items-baseline gap-2 text-gold-400">
            <Counter value={k.value} decimals={k.decimals} locale="ru-RU" fontSize={44} fontWeight={600} textColor="#f5c451" className="leading-none [text-shadow:0_0_28px_rgba(245,196,81,.45)]" />
            <span className="text-[18px] font-medium">{k.unit}</span>
          </div>
          {s.opex_kzt_year != null && <div className="mt-1.5 text-[14px] text-ink-300">+ {fmtKzt(s.opex_kzt_year)} в год на содержание</div>}
        </div>
        <div className="rounded-[20px] border border-mint-400/20 bg-mint-400/[0.06] p-4">
          <div className="text-[13px] text-ink-300">Эффект</div>
          <div className="mt-1.5 text-[19px] font-semibold leading-tight text-mint-400">{s.effect_text}</div>
        </div>
        <div className="rounded-[20px] border border-white/[0.07] bg-white/[0.03] p-4">
          <div className="text-[13px] text-ink-300">Окупаемость</div>
          <div className="mt-1.5 text-[19px] font-semibold text-ink-50">{s.payback_years != null ? `${fmtNum(s.payback_years)} лет` : '—'}</div>
        </div>
      </div>

      {/* before → after */}
      {s.before_after.length > 0 && (
        <div>
          <SectionLabel tone="success">Что изменится</SectionLabel>
          <div className="grid grid-cols-3 gap-3">
            {s.before_after.map((m) => (
              <BeforeAfter key={m.label} m={m} />
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4">
        <Card className="col-span-2">
          <Chart spec={costSpec} height={230} />
        </Card>
        <Card>
          <SectionLabel>План работ</SectionLabel>
          <Gantt items={s.timeline} />
        </Card>
        <Card>
          <SectionLabel>Риски</SectionLabel>
          <RiskMatrix risks={s.risks} />
        </Card>
        {mcSpec && mc && (
          <Card className="col-span-2">
            <Chart
              spec={mcSpec}
              height={190}
              marks={[
                { value: mc.p10, label: `p10 ${fmtNum(mc.p10, 1)}`, tone: 'neutral' },
                { value: mc.p50, label: `p50 ${fmtNum(mc.p50, 1)}`, tone: 'money' },
                { value: mc.p90, label: `p90 ${fmtNum(mc.p90, 1)}`, tone: 'neutral' },
              ]}
            />
            <div className="mt-2 rounded-[14px] bg-white/[0.03] px-3.5 py-2.5 text-[15px] text-ink-200">
              С вероятностью 80% стоимость будет от <b className="text-gold-300">{fmtNum(mc.p10, 1)}</b> до{' '}
              <b className="text-gold-300">{fmtNum(mc.p90, 1)} {mc.unit}</b>, скорее всего — <b className="text-gold-400">{fmtNum(mc.p50, 1)} {mc.unit}</b>.
            </div>
          </Card>
        )}
      </div>

      {s.affected.length > 0 && (
        <div>
          <SectionLabel>Кого это касается</SectionLabel>
          <div className="grid grid-cols-3 gap-3">
            {s.affected.map((m) => (
              <div key={m.label} className="rounded-[18px] border border-white/[0.06] bg-white/[0.03] p-3.5">
                <BigMetric m={m} size={30} />
              </div>
            ))}
          </div>
        </div>
      )}

      {s.analogs.length > 0 && (
        <div>
          <SectionLabel tone="data">Реальные проекты-аналоги (откуда цены)</SectionLabel>
          <SourceChips sources={s.analogs} />
        </div>
      )}
    </div>
  )
}

const Card = ({ children, className = '' }: { children: React.ReactNode; className?: string }) => (
  <motion.div
    initial={{ opacity: 0, y: 14 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true }}
    transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
    className={`min-w-0 rounded-[22px] border border-white/[0.06] bg-white/[0.025] p-4 ${className}`}
  >
    {children}
  </motion.div>
)

function BeforeAfter({ m }: { m: Metric }) {
  const after = m.value
  const before = m.delta != null && m.delta > -1 ? after / (1 + m.delta) : null
  const good = (m.delta ?? 0) < 0
  return (
    <div className="rounded-[18px] border border-white/[0.06] bg-white/[0.03] p-3.5">
      <div className="text-[14px] text-ink-300">{m.label}</div>
      <div className="mt-1.5 flex items-center gap-2">
        {before != null && after !== 0 && (
          <>
            <span className="tabular text-[19px] text-coral-300/80 line-through decoration-coral-400/50">{fmtNum(before)}</span>
            <ArrowRight className="size-4 text-ink-400" />
          </>
        )}
        {after !== 0 && <span className="tabular text-[24px] font-semibold text-mint-400 [text-shadow:0_0_18px_rgba(92,242,194,.4)]">{fmtNum(after)}</span>}
        {m.unit && after !== 0 && <span className="text-[13px] text-ink-300">{m.unit}</span>}
      </div>
      {m.delta != null && (
        <span className={`mt-1.5 inline-flex rounded-full px-2 py-0.5 text-[13px] font-semibold ${good ? 'bg-mint-400/12 text-mint-300' : 'bg-coral-400/12 text-coral-300'}`}>
          {m.delta > 0 ? '+' : '−'}
          {Math.round(Math.abs(m.delta) * 100)}%
        </span>
      )}
    </div>
  )
}

function Gantt({ items }: { items: SolutionDetail['timeline'] }) {
  if (!items.length) return <div className="text-ink-300">—</div>
  const end = Math.max(...items.map((i) => i.start_month + i.months))
  const years = Math.ceil(end / 12)
  return (
    <div className="flex flex-col gap-2.5">
      {items.map((it, i) => (
        <div key={it.phase} className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between text-[14px]">
            <span className="text-ink-100">{it.phase}</span>
            <span className="tabular text-[12.5px] text-ink-400">{it.months} мес</span>
          </div>
          <div className="relative h-3 rounded-full bg-white/[0.05]">
            <motion.div
              className="absolute top-0 h-full rounded-full"
              style={{
                left: `${(it.start_month / end) * 100}%`,
                background: `linear-gradient(90deg, ${alpha(TONE.data, 0.6)}, ${TONE.success})`,
                boxShadow: `0 0 12px ${alpha(TONE.success, 0.45)}`,
              }}
              initial={{ width: 0 }}
              whileInView={{ width: `${(it.months / end) * 100}%` }}
              viewport={{ once: true }}
              transition={{ delay: 0.15 + i * 0.15, duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>
        </div>
      ))}
      <div className="mt-1 flex justify-between font-mono text-[11.5px] text-ink-400">
        {Array.from({ length: years + 1 }, (_, y) => (
          <span key={y}>{y === 0 ? 'старт' : `${y} г`}</span>
        ))}
      </div>
    </div>
  )
}

function RiskMatrix({ risks }: { risks: RiskItem[] }) {
  const impacts: RiskItem['impact'][] = ['high', 'medium', 'low']
  const probBin = (p: number) => (p < 0.34 ? 0 : p < 0.67 ? 1 : 2)
  const impLabel = { high: 'сильно', medium: 'средне', low: 'слабо' }
  const cellTone = (pi: number, ii: number) => {
    const score = pi + (2 - ii)
    return score >= 3 ? TONE.danger : score === 2 ? TONE.warning : TONE.success
  }
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-[52px_repeat(3,minmax(0,1fr))] gap-1.5">
        {impacts.map((imp, ii) => (
          <div key={imp} className="contents">
            <div className="flex items-center text-[12px] text-ink-400">{impLabel[imp]}</div>
            {[0, 1, 2].map((pi) => {
              const c = cellTone(pi, ii)
              const here = risks.filter((r) => r.impact === imp && probBin(r.probability) === pi)
              return (
                <div key={pi} className="flex min-h-[46px] flex-col gap-1 rounded-[10px] p-1" style={{ background: alpha(c, 0.07), boxShadow: `inset 0 0 0 1px ${alpha(c, 0.14)}` }}>
                  {here.map((r) => (
                    <span
                      key={r.name}
                      title={`${r.name} · вероятность ${Math.round(r.probability * 100)}% · что делаем: ${r.mitigation}`}
                      className="truncate rounded-md px-1.5 py-1 text-[11.5px] font-medium leading-tight"
                      style={{ color: c, background: alpha(c, 0.14) }}
                    >
                      {r.name}
                    </span>
                  ))}
                </div>
              )
            })}
          </div>
        ))}
        <div />
        {['редко', 'иногда', 'часто'].map((l) => (
          <div key={l} className="text-center text-[12px] text-ink-400">
            {l}
          </div>
        ))}
      </div>
      <ul className="mt-1 flex flex-col gap-1 text-[13.5px] text-ink-300">
        {risks.slice(0, 3).map((r) => (
          <li key={r.name} className="flex gap-1.5">
            <Hammer className="mt-0.5 size-3.5 shrink-0 text-mint-400" />
            <span>
              <span className="text-ink-100">{r.name}:</span> {r.mitigation}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
