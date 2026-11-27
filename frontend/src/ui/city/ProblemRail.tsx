/** Owner: UI. Right rail — problems found by the algorithm, sorted by severity. */
import { motion } from 'motion/react'
import { ChevronRight, Radar as RadarIcon } from 'lucide-react'
import SpotlightCard from '@/components/reactbits/SpotlightCard'
import type { ProblemCard } from '@/types/contracts'
import { useApp } from '@/store/app'
import { useProblems } from '../data'
import { useT } from '../i18n'
import { DOMAIN, TONE, TONE_SOFT, alpha, severityTone } from '../tokens'
import { fmtNum } from '../format'
import { EmptyState, Skeleton } from '../primitives'
import { openProblem } from '../flow'

export const RAIL_W = 368

export default function ProblemRail() {
  const t = useT()
  const { data, error, loading, reload } = useProblems()
  const list = [...(data ?? [])].sort((a, b) => b.severity - a.severity)

  return (
    <motion.section
      data-coach="rail"
      initial={{ x: 40, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 40, opacity: 0, transition: { duration: 0.25 } }}
      transition={{ type: 'spring', stiffness: 220, damping: 30 }}
      className="glass pointer-events-auto absolute bottom-[84px] right-4 top-[92px] z-20 flex flex-col overflow-hidden !rounded-[28px]"
      style={{ width: RAIL_W }}
      aria-label={t('problems')}
    >
      <header className="flex items-start justify-between gap-3 px-5 pb-3 pt-5">
        <div>
          <h2 className="font-display text-[19px] font-semibold tracking-tight text-ink-50">{t('problems')}</h2>
          <p className="mt-1 flex items-center gap-1.5 text-[14px] text-ink-300">
            <RadarIcon className="size-4 text-iris-400" />
            {data ? `${data.length} · ${t('foundByAlgo')}` : t('foundByAlgo')}
          </p>
        </div>
      </header>

      <div className="scroll-soft flex-1 overflow-y-auto px-3 pb-3" data-lenis-prevent>
        {loading && (
          <div className="flex flex-col gap-2.5 px-1">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-[104px]" />
            ))}
          </div>
        )}
        {error && (
          <EmptyState
            className="mx-1"
            title={t('noApi')}
            hint="Как только сервер ответит, здесь появятся проблемы, найденные алгоритмом."
            onRetry={reload}
          />
        )}
        {data && data.length === 0 && <EmptyState className="mx-1" title="Проблем не найдено" hint="Алгоритм не нашёл отклонений в данных." />}
        <motion.ul
          className="flex flex-col gap-2.5"
          initial="hidden"
          animate="show"
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.15 } } }}
        >
          {list.map((p, i) => (
            <motion.li
              key={p.slug}
              variants={{
                hidden: { opacity: 0, x: 24, filter: 'blur(6px)' },
                show: { opacity: 1, x: 0, filter: 'blur(0px)', transition: { type: 'spring', stiffness: 260, damping: 28 } },
              }}
            >
              <ProblemItem p={p} rank={i + 1} />
            </motion.li>
          ))}
        </motion.ul>
      </div>
    </motion.section>
  )
}

function ProblemItem({ p, rank }: { p: ProblemCard; rank: number }) {
  const lang = useApp((s) => s.lang)
  const tone = severityTone(p.severity)
  const c = TONE[tone]
  const D = DOMAIN[p.domain] ?? DOMAIN.society
  const m = p.metrics?.[0]
  return (
    <motion.div layoutId={`problem-${p.slug}`} transition={{ type: 'spring', stiffness: 260, damping: 32 }} className="rounded-[20px]">
      <SpotlightCard
        role="button"
        tabIndex={0}
        aria-label={`${p.title}. Серьёзность ${p.severity} из 100`}
        onClick={() => openProblem(p.slug)}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), openProblem(p.slug))}
        spotlightColor={alpha(c, 0.9)}
        intensity={0.16}
        spotlightSize={220}
        borderGlow={0.9}
        className="group !rounded-[20px] !p-0 cursor-pointer outline-none transition-transform duration-300 hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-mint-400/70"
        style={
          {
            '--spotlight-card-surface': 'rgba(255,255,255,0.035)',
            '--spotlight-card-border': 'rgba(255,255,255,0.07)',
            '--spotlight-card-shadow': 'none',
          } as React.CSSProperties
        }
      >
        <div className="relative flex gap-3 p-3.5">
          <span
            className="flex size-11 shrink-0 items-center justify-center rounded-[14px]"
            style={{ background: alpha(c, 0.12), color: c, boxShadow: `inset 0 0 0 1px ${alpha(c, 0.25)}` }}
          >
            <D.icon className="size-5" strokeWidth={2} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-medium uppercase tracking-[0.1em] text-ink-300">{D[lang]}</span>
              {rank === 1 && (
                <span className="rounded-full px-1.5 py-0.5 text-[11px] font-semibold" style={{ color: c, background: alpha(c, 0.14) }}>
                  №1
                </span>
              )}
            </div>
            <div className="mt-0.5 truncate text-[16.5px] font-semibold leading-tight text-ink-50">{p.title}</div>
            {m && (
              <div className="mt-1.5 flex items-baseline gap-1.5 text-[14px] text-ink-300">
                <span className="tabular text-[15px] font-semibold" style={{ color: TONE[m.tone ?? tone] }}>
                  {fmtNum(m.value)}
                </span>
                <span className="truncate">
                  {m.unit} · {m.label.toLowerCase()}
                </span>
              </div>
            )}
            {/* severity bar */}
            <div className="mt-2.5 flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                <motion.div
                  className="h-full rounded-full"
                  style={{ background: `linear-gradient(90deg, ${alpha(c, 0.5)}, ${TONE_SOFT[tone]})`, boxShadow: `0 0 12px ${alpha(c, 0.7)}` }}
                  initial={{ width: 0 }}
                  animate={{ width: `${p.severity}%` }}
                  transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1], delay: 0.3 + rank * 0.06 }}
                />
              </div>
              <span className="tabular w-7 text-right text-[13px] font-semibold" style={{ color: c }}>
                {Math.round(p.severity)}
              </span>
            </div>
          </div>
          <ChevronRight className="mt-3 size-5 shrink-0 text-ink-400 transition-transform group-hover:translate-x-0.5 group-hover:text-ink-100" />
        </div>
      </SpotlightCard>
    </motion.div>
  )
}
