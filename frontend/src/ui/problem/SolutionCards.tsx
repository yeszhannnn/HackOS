/** Owner: UI. Solution cards: cost (ink, bold), effect (green), payback, 5-lens bar list. Whole card builds the solution on the map. */
import { useMemo } from 'react'
import { motion } from 'motion/react'
import { ArrowRight, Clock } from 'lucide-react'
import type { ChartSpec, SolutionCard } from '@/types/contracts'
import { cn } from '@/lib/utils'
import { fadeUp } from '../primitives'
import { fmtKzt, fmtNum, plural } from '../format'
import { buildSolution } from '../flow'
import { useT } from '../i18n'
import { STROKE } from '../tokens'

export const LENS_LABELS = ['Экология', 'Здоровье', 'Экономика', 'Общество', 'Безопасность']

export function lensSpec(s: SolutionCard): ChartSpec {
  const l = s.lenses
  return {
    kind: 'radar',
    title: '',
    x: LENS_LABELS,
    max: 100,
    series: [{ name: s.title, data: [l.ecology, l.health, l.economy, l.society, l.risk], tone: s.recommended ? 'success' : 'data' }],
  }
}

/** the recommended solution (or the first one) — used by the sheet's footer button */
export function pickRecommended(solutions: SolutionCard[]): SolutionCard | undefined {
  return solutions.find((s) => s.recommended) ?? solutions[0]
}

export default function SolutionCards({ solutions }: { solutions: SolutionCard[] }) {
  const sorted = useMemo(() => [...solutions].sort((a, b) => Number(!!b.recommended) - Number(!!a.recommended)), [solutions])
  if (!solutions.length) return <div className="text-body text-ink-70">Решения для этой проблемы ещё готовятся.</div>
  return (
    <div className="flex flex-col gap-3">
      {sorted.map((s, i) => (
        <motion.div key={s.id} variants={fadeUp} initial="hidden" animate="show" custom={i}>
          <SolutionItem s={s} />
        </motion.div>
      ))}
    </div>
  )
}

function SolutionItem({ s }: { s: SolutionCard }) {
  const t = useT()
  const l = s.lenses
  const lenses = [l.ecology, l.health, l.economy, l.society, l.risk]
  return (
    <button
      type="button"
      onClick={() => buildSolution(s.id)}
      className={cn('card card-interactive group flex w-full flex-col p-4 text-left', s.recommended && 'border-green-line')}
    >
      {s.recommended && (
        <span className="mb-2 inline-flex h-6 items-center self-start rounded-full bg-green-tint px-2.5 text-caption font-semibold text-green-ink">{t('recommended')}</span>
      )}
      <span className="text-h2 text-ink">{s.title}</span>
      <span className="mt-1 text-[15px] leading-[22px] text-ink-70">{s.summary}</span>

      <span className="well mt-3 flex flex-col gap-2 p-3">
        <span className="flex items-baseline justify-between gap-3">
          <span className="text-caption text-ink-45">Стоимость</span>
          <span className="tabular text-h2 font-bold text-ink">{fmtKzt(s.capex_kzt)}</span>
        </span>
        <span className="text-[15px] font-semibold leading-[22px] text-green">{s.effect_text}</span>
        {s.payback_years != null && (
          <span className="flex items-center gap-1.5 text-caption text-ink-70">
            <Clock className="size-3.5 shrink-0" strokeWidth={STROKE} aria-hidden />
            окупится за {fmtNum(s.payback_years)} {plural(Math.round(s.payback_years), 'год', 'года', 'лет')}
          </span>
        )}
      </span>

      {/* 5 lenses as a simple bar list (radar labels used to clip) */}
      <span className="mt-3 grid grid-cols-[96px_minmax(0,1fr)_28px] items-center gap-x-2.5 gap-y-1.5" aria-label="Оценка по пяти критериям">
        {LENS_LABELS.map((name, i) => (
          <span key={name} className="contents">
            <span className="text-caption text-ink-70">{name}</span>
            <span className="h-1 overflow-hidden rounded-full bg-line">
              <span className="block h-full rounded-full bg-green" style={{ width: `${Math.max(2, Math.min(100, lenses[i]))}%` }} />
            </span>
            <span className="tabular text-right text-caption font-semibold text-ink">{Math.round(lenses[i])}</span>
          </span>
        ))}
      </span>

      <span className="mt-3 flex items-center gap-1.5 text-label text-green">
        {t('buildOnMap')}
        <ArrowRight className="size-4 transition-transform duration-[180ms] group-hover:translate-x-0.5" strokeWidth={STROKE} aria-hidden />
      </span>
    </button>
  )
}
