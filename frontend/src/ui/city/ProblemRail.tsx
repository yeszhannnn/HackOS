/** Owner: UI. Right rail — problems found by the algorithm, sorted by severity. */
import { motion } from 'motion/react'
import type { ProblemCard } from '@/types/contracts'
import { useApp } from '@/store/app'
import { cn } from '@/lib/utils'
import { useProblems } from '../data'
import { useT } from '../i18n'
import { DOMAIN, STROKE } from '../tokens'
import { fmtNum } from '../format'
import { EmptyState, Skeleton, fadeUp } from '../primitives'
import { openProblem } from '../flow'
import { EDGE, PANEL_TOP, SLIDE } from '../shell/layout'

export const RAIL_W = 340

export default function ProblemRail() {
  const t = useT()
  const { data, error, loading, reload } = useProblems()
  const list = [...(data ?? [])].sort((a, b) => b.severity - a.severity)

  return (
    <motion.section
      data-coach="rail"
      initial={{ x: 24, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 24, opacity: 0, transition: { duration: 0.16 } }}
      transition={SLIDE}
      className="surface pointer-events-auto absolute z-20 flex flex-col overflow-hidden"
      style={{ width: RAIL_W, right: EDGE, top: PANEL_TOP, maxHeight: `calc(100% - ${PANEL_TOP + EDGE}px)` }}
      aria-label={t('problems')}
    >
      <header className="px-5 pb-3 pt-5">
        <h2 className="text-h2 text-ink">{t('problems')}</h2>
        <p className="mt-0.5 text-caption text-ink-45">{data ? `${data.length} · ${t('foundByAlgo')}` : t('foundByAlgo')}</p>
      </header>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto px-3 pb-3" data-lenis-prevent>
        {loading && (
          <div className="flex flex-col gap-2">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[112px] rounded-lg" />
            ))}
          </div>
        )}
        {error && (
          <EmptyState title={t('noApi')} hint="Как только сервер ответит, здесь появятся проблемы, найденные алгоритмом." onRetry={reload} />
        )}
        {data && data.length === 0 && <EmptyState title="Проблем не найдено" hint="Алгоритм не нашёл отклонений в данных." />}
        <ul className="flex flex-col gap-2">
          {list.map((p, i) => (
            <motion.li key={p.slug} variants={fadeUp} initial="hidden" animate="show" custom={i}>
              <ProblemItem p={p} rank={i + 1} />
            </motion.li>
          ))}
        </ul>
      </div>
    </motion.section>
  )
}

function ProblemItem({ p, rank }: { p: ProblemCard; rank: number }) {
  const lang = useApp((s) => s.lang)
  const D = DOMAIN[p.domain] ?? DOMAIN.society
  const m = p.metrics?.[0]
  const sev = Math.round(p.severity)
  return (
    <button
      type="button"
      aria-label={`${p.title}. Серьёзность ${sev} из 100`}
      onClick={() => openProblem(p.slug)}
      className="card card-interactive flex w-full gap-3 p-3.5 pr-4 text-left"
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-paper text-ink">
        <D.icon className="size-[18px]" strokeWidth={STROKE} aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2 text-caption text-ink-45">
          {D[lang]}
          {rank === 1 && <span className="rounded-full bg-green-tint px-2 text-caption font-semibold text-green-ink">№1</span>}
        </span>
        <span className="mt-0.5 line-clamp-2 text-[16px] font-semibold leading-[22px] text-ink">{p.title}</span>
        {m && (
          <span className="mt-1 line-clamp-1 text-caption text-ink-70">
            <b className="tabular font-semibold text-ink">{fmtNum(m.value)}</b>
            {m.unit ? ` ${m.unit}` : ''} · {m.label.charAt(0).toLowerCase() + m.label.slice(1)}
          </span>
        )}
        <span className="mt-2.5 flex items-center gap-2.5">
          <SeverityMeter value={sev} className="flex-1" />
          <span className="tabular w-6 text-right text-caption font-semibold text-ink">{sev}</span>
        </span>
      </span>
    </button>
  )
}

/** Neutral severity meter: ink fill on a hairline track. Static — never animates. */
export function SeverityMeter({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn('block h-1 overflow-hidden rounded-full bg-line', className)} aria-hidden>
      <span className="block h-full rounded-full bg-ink" style={{ width: `${Math.max(2, Math.min(100, value))}%` }} />
    </span>
  )
}
