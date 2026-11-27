/** Owner: UI. 3 solution cards with lens radar, capex (gold), effect (mint), "Рекомендуем". */
import { useMemo } from 'react'
import { motion } from 'motion/react'
import { Hammer, Clock, TrendingDown, Sparkles } from 'lucide-react'
import { MagicCard } from '@/components/magicui/magic-card'
import { BorderBeam } from '@/components/magicui/border-beam'
import type { ChartSpec, SolutionCard } from '@/types/contracts'
import Chart from '../charts/Chart'
import { Btn } from '../primitives'
import { fmtKzt, fmtNum } from '../format'
import { buildSolution } from '../flow'
import { useT } from '../i18n'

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

export default function SolutionCards({ solutions }: { solutions: SolutionCard[] }) {
  const sorted = useMemo(() => [...solutions].sort((a, b) => Number(!!b.recommended) - Number(!!a.recommended)), [solutions])
  if (!solutions.length) return <div className="text-[15px] text-ink-300">Решения для этой проблемы ещё готовятся.</div>
  return (
    <div className="flex flex-col gap-3">
      {sorted.map((s, i) => (
        <motion.div
          key={s.id}
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ delay: 0.08 + i * 0.1, type: 'spring', stiffness: 240, damping: 26 }}
          className="rounded-[22px]"
        >
          <SolutionItem s={s} />
        </motion.div>
      ))}
    </div>
  )
}

function SolutionItem({ s }: { s: SolutionCard }) {
  const t = useT()
  const spec = useMemo(() => lensSpec(s), [s])
  return (
    <MagicCard
      className="!rounded-[22px]"
      gradientSize={260}
      gradientColor={s.recommended ? 'rgba(92,242,194,.10)' : 'rgba(60,200,240,.08)'}
      gradientFrom={s.recommended ? '#5cf2c2' : '#3cc8f0'}
      gradientTo={s.recommended ? '#3cc8f0' : '#9b8cff'}
    >
      <div className="relative z-40 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            {s.recommended && (
              <span className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-mint-400/15 px-2.5 py-1 text-[12.5px] font-semibold text-mint-300 ring-1 ring-mint-400/30">
                <Sparkles className="size-3.5" /> {t('recommended')}
              </span>
            )}
            <h4 className="text-[18px] font-semibold leading-snug text-ink-50">{s.title}</h4>
            <p className="mt-1 text-[14.5px] leading-snug text-ink-300">{s.summary}</p>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-[1fr_168px] items-center gap-2">
          <div className="flex flex-col gap-2.5">
            <div>
              <div className="text-[12.5px] uppercase tracking-[0.12em] text-ink-400">Стоимость</div>
              <div className="font-display text-[24px] font-semibold leading-tight text-gold-400 [text-shadow:0_0_22px_rgba(245,196,81,.35)]">
                {fmtKzt(s.capex_kzt)}
              </div>
            </div>
            <div className="flex items-center gap-2 text-[15px] font-medium text-mint-400">
              <TrendingDown className="size-4 shrink-0" />
              {s.effect_text}
            </div>
            {s.payback_years != null && (
              <div className="flex items-center gap-2 text-[14px] text-ink-300">
                <Clock className="size-4 shrink-0" /> окупится за {fmtNum(s.payback_years)} лет
              </div>
            )}
          </div>
          <Chart spec={spec} compact height={150} hideHeader />
        </div>

        <div className="mt-3 flex justify-end">
          <Btn
            variant={s.recommended ? 'primary' : 'soft'}
            icon={Hammer}
            magnetic={s.recommended}
            onClick={() => buildSolution(s.id)}
            className="w-full"
          >
            {t('buildOnMap')}
          </Btn>
        </div>
      </div>
      {s.recommended && <BorderBeam size={120} duration={7} colorFrom="#5cf2c2" colorTo="#3cc8f0" borderWidth={1.5} />}
    </MagicCard>
  )
}
