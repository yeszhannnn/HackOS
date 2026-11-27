/** Owner: UI. Problem sheet — slides in from the right over the map. */
import { useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, Hammer, Lightbulb, Radar as RadarIcon, X } from 'lucide-react'
import { useApp } from '@/store/app'
import { cn } from '@/lib/utils'
import type { ProblemCard, ProblemDetail } from '@/types/contracts'
import { useProblem, useProblems } from '../data'
import { useUI, type SheetTab } from '../uiStore'
import { useT } from '../i18n'
import { DOMAIN, STROKE } from '../tokens'
import { BigMetric, Btn, EmptyState, IconBtn, SectionLabel, Skeleton, Thinking } from '../primitives'
import { buildSolution, closeProblem } from '../flow'
import Chart from '../charts/Chart'
import { BASE, EDGE, PANEL_TOP, SLIDE } from '../shell/layout'
import { SeverityMeter } from '../city/ProblemRail'
import ReceiptChain, { SourceChips } from './ReceiptChain'
import CauseTree from './CauseTree'
import SolutionCards, { pickRecommended } from './SolutionCards'

export const SHEET_W = 452

export default function ProblemSheet({ slug }: { slug: string }) {
  const t = useT()
  const lang = useApp((s) => s.lang)
  const list = useProblems()
  const card: ProblemCard | undefined = list.data?.find((p) => p.slug === slug)
  const { data: detail, error, reload } = useProblem(slug)
  const p = detail ?? card
  const tab = useUI((s) => s.sheetTab)
  const setTab = useUI((s) => s.setSheetTab)
  const scroller = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
  }, [tab, slug])

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !useUI.getState().smetaOpen && useUI.getState().coachStep == null) closeProblem()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  const D = p ? (DOMAIN[p.domain] ?? DOMAIN.society) : DOMAIN.society
  const best = detail ? pickRecommended(detail.solutions) : undefined

  const tabs: { id: SheetTab; label: string }[] = [
    { id: 'overview', label: t('overview') },
    { id: 'why', label: t('why') },
    { id: 'solutions', label: lang === 'kk' ? 'Шешімдер' : 'Решения' },
  ]

  return (
    <motion.section
      initial={{ x: 32, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 32, opacity: 0, transition: { duration: 0.16 } }}
      transition={SLIDE}
      className="surface pointer-events-auto absolute z-30 flex flex-col overflow-hidden"
      style={{ width: SHEET_W, right: EDGE, top: PANEL_TOP, bottom: EDGE }}
      aria-label={p?.title}
      role="dialog"
    >
      {/* header */}
      <header className="flex items-center gap-1 px-3 pt-3">
        <Btn icon={ArrowLeft} variant="ghost" size="md" onClick={closeProblem} className="px-3">
          {t('back')}
        </Btn>
        <div className="flex-1" />
        {p && (
          <span className="flex h-8 items-center gap-1.5 rounded-full bg-paper px-3 text-caption text-ink-70">
            <D.icon className="size-4 text-ink" strokeWidth={STROKE} aria-hidden /> {D[lang]}
          </span>
        )}
        <IconBtn icon={X} label={t('close')} onClick={closeProblem} />
      </header>

      {/* title block scrolls away; the tabs stick to the top so small screens keep room for content */}
      <div ref={scroller} className="scroll-thin relative mt-1 min-h-0 flex-1 overflow-y-auto pb-6" data-lenis-prevent>
        <div className="px-5 pt-1">
          {p ? (
            <>
              <div className="flex items-center gap-3 text-label text-ink-70">
                <span>
                  Серьёзность <b className="tabular font-semibold text-ink">{Math.round(p.severity)}</b> из 100
                </span>
                <SeverityMeter value={p.severity} className="w-24" />
              </div>
              <h2 className="mt-2 text-h1 text-ink">{p.title}</h2>
              <p className="mt-2 text-body text-ink-70">{p.summary}</p>
            </>
          ) : (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-8 w-2/3" />
              <Skeleton className="h-12 w-full" />
            </div>
          )}
        </div>

        {/* tabs: one sliding indicator */}
        <div className="sticky top-0 z-10 bg-card px-5 pb-4 pt-4">
          <div className="flex h-11 rounded-full bg-paper p-1" role="tablist" aria-label="Разделы">
            {tabs.map((x) => (
              <button
                key={x.id}
                role="tab"
                aria-selected={tab === x.id}
                onClick={() => setTab(x.id)}
                className={cn('pressable relative flex-1 rounded-full text-label', tab === x.id ? 'text-ink' : 'text-ink-45 hover:text-ink')}
              >
                {tab === x.id && (
                  <motion.span
                    layoutId="sheet-tab-indicator"
                    className="absolute inset-0 rounded-full bg-card shadow-2"
                    transition={{ duration: 0.2, ease: BASE.ease }}
                  />
                )}
                <span className="relative">{x.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="px-5">
          {error && !detail && (
            <EmptyState className="mb-4" title="Подробности пока недоступны" hint="Сервер не ответил. Основные цифры — из списка проблем." onRetry={reload} />
          )}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.1 } }}
              transition={BASE}
            >
              {tab === 'overview' && <Overview p={p} detail={detail} />}
              {tab === 'why' && (
                <div className="flex flex-col gap-5">
                  {detail ? (
                    <>
                      {detail.receipt.pattern && (
                        <div className="rounded-lg border border-green-line bg-green-tint p-4">
                          <div className="flex items-center gap-2 text-label text-green-ink">
                            <RadarIcon className="size-4 text-green" strokeWidth={STROKE} aria-hidden /> Закономерность в данных
                          </div>
                          <div className="mt-1.5 text-body text-green-ink">{detail.receipt.pattern.text}</div>
                          {detail.receipt.pattern.stat && <div className="mt-2 text-caption text-green-ink/80">{detail.receipt.pattern.stat}</div>}
                        </div>
                      )}
                      <div>
                        <SectionLabel>Из чего складывается проблема</SectionLabel>
                        <CauseTree root={detail.why} />
                      </div>
                    </>
                  ) : error ? null : (
                    <div className="flex flex-col gap-3">
                      <Thinking>Разбираю причины…</Thinking>
                      {[0, 1, 2].map((i) => (
                        <Skeleton key={i} className="h-20" />
                      ))}
                    </div>
                  )}
                </div>
              )}
              {tab === 'solutions' &&
                (detail ? (
                  <SolutionCards solutions={detail.solutions} />
                ) : error ? null : (
                  <div className="flex flex-col gap-3">
                    <Thinking>Подбираю решения…</Thinking>
                    {[0, 1, 2].map((i) => (
                      <Skeleton key={i} className="h-44" />
                    ))}
                  </div>
                ))}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>

      {/* sticky footer: one primary action per view */}
      <footer className="flex shrink-0 gap-2 border-t border-line px-5 py-4">
        {tab === 'overview' && (
          <>
            <Btn onClick={() => setTab('why')} size="lg">
              {t('why')}
            </Btn>
            <Btn icon={Lightbulb} variant="primary" size="lg" onClick={() => setTab('solutions')} className="flex-1">
              {t('showSolutions')}
            </Btn>
          </>
        )}
        {tab === 'why' && (
          <Btn icon={Lightbulb} variant="primary" size="lg" onClick={() => setTab('solutions')} className="flex-1">
            {t('showSolutions')}
          </Btn>
        )}
        {tab === 'solutions' && (
          <Btn icon={Hammer} variant="primary" size="lg" disabled={!best} onClick={() => best && buildSolution(best.id)} className="flex-1">
            {t('buildOnMap')}
          </Btn>
        )}
      </footer>
    </motion.section>
  )
}

function Overview({ p, detail }: { p: ProblemDetail | ProblemCard | undefined; detail: ProblemDetail | undefined }) {
  if (!p) return <Skeleton className="h-60" />
  return (
    <div className="flex flex-col gap-6">
      {/* key numbers — static */}
      <div className="grid grid-cols-3 gap-2">
        {p.metrics.slice(0, 3).map((m) => (
          <div key={m.label} className="well p-3">
            <BigMetric m={m} size={24} className="[&>div:first-child]:flex-wrap [&>div:first-child]:gap-x-1 [&>div:first-child]:gap-y-0.5" />
          </div>
        ))}
      </div>

      {detail?.charts?.[0] ? (
        <div className="rounded-lg border border-line p-4">
          <Chart spec={detail.charts[0]} height={200} />
        </div>
      ) : !detail ? (
        <Skeleton className="h-[240px]" />
      ) : null}

      {detail?.receipt && (
        <div>
          <SectionLabel>Как система пришла к выводу</SectionLabel>
          <ReceiptChain receipt={detail.receipt} />
        </div>
      )}

      <div>
        <SectionLabel>Источники данных</SectionLabel>
        <SourceChips sources={p.sources} />
        <div className="mt-3 flex items-start gap-2 text-caption text-ink-45">
          <RadarIcon className="mt-0.5 size-3.5 shrink-0" strokeWidth={STROKE} aria-hidden /> {p.detected_by}
        </div>
      </div>
    </div>
  )
}
