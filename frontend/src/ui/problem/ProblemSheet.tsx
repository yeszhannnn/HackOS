/** Owner: UI. Problem sheet — morphs out of the rail card (shared layoutId). */
import { useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ArrowLeft, HelpCircle, Lightbulb, Radar as RadarIcon, X, LayoutGrid } from 'lucide-react'
import { useApp } from '@/store/app'
import { cn } from '@/lib/utils'
import type { ProblemCard } from '@/types/contracts'
import { useProblem, useProblems } from '../data'
import { useUI, type SheetTab } from '../uiStore'
import { useT } from '../i18n'
import { DOMAIN, TONE, alpha, severityTone } from '../tokens'
import { BigMetric, Btn, EmptyState, SectionLabel, Skeleton, Thinking } from '../primitives'
import { closeProblem } from '../flow'
import Chart from '../charts/Chart'
import ReceiptChain, { SourceChips } from './ReceiptChain'
import CauseTree from './CauseTree'
import SolutionCards from './SolutionCards'

export const SHEET_W = 560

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
    scroller.current?.scrollTo({ top: 0, behavior: 'smooth' })
  }, [tab, slug])

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !useUI.getState().smetaOpen && useUI.getState().coachStep == null) closeProblem()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  const tone = severityTone(p?.severity ?? 0)
  const c = TONE[tone]
  const D = p ? (DOMAIN[p.domain] ?? DOMAIN.society) : DOMAIN.society

  const tabs: { id: SheetTab; label: string; icon: typeof HelpCircle }[] = [
    { id: 'overview', label: t('overview'), icon: LayoutGrid },
    { id: 'why', label: t('why'), icon: HelpCircle },
    { id: 'solutions', label: lang === 'kk' ? 'Шешімдер' : 'Решения', icon: Lightbulb },
  ]

  return (
    <motion.section
      layoutId={`problem-${slug}`}
      transition={{ type: 'spring', stiffness: 240, damping: 32 }}
      className="glass-strong pointer-events-auto absolute bottom-4 right-4 top-[92px] z-30 flex flex-col overflow-hidden !rounded-[30px]"
      style={{ width: SHEET_W, boxShadow: `0 0 0 1px ${alpha(c, 0.16)}, 0 30px 80px -30px ${alpha(c, 0.45)}, var(--shadow-glass)` }}
      aria-label={p?.title}
      role="dialog"
    >
      {/* tone wash */}
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full blur-3xl" style={{ background: alpha(c, 0.18) }} />

      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.15 }} className="relative flex min-h-0 flex-1 flex-col">
        {/* header */}
        <header className="flex items-center gap-2 px-4 pt-4">
          <Btn icon={ArrowLeft} variant="ghost" size="sm" onClick={closeProblem} className="-ml-1">
            {t('back')}
          </Btn>
          <div className="flex-1" />
          {p && (
            <span className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium" style={{ color: c, background: alpha(c, 0.12) }}>
              <D.icon className="size-4" /> {D[lang]}
            </span>
          )}
          <button
            onClick={closeProblem}
            aria-label={t('close')}
            className="flex size-11 items-center justify-center rounded-full text-ink-300 transition hover:bg-white/10 hover:text-ink-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint-400/70"
          >
            <X className="size-5" />
          </button>
        </header>

        <div className="px-6 pt-2">
          {p ? (
            <>
              <div className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.14em]" style={{ color: c }}>
                Серьёзность {Math.round(p.severity)}/100
                <span className="h-1.5 w-24 overflow-hidden rounded-full bg-white/[0.08]">
                  <motion.span className="block h-full rounded-full" style={{ background: c }} initial={{ width: 0 }} animate={{ width: `${p.severity}%` }} transition={{ duration: 1, delay: 0.3 }} />
                </span>
              </div>
              <h2 className="mt-1.5 font-display text-[27px] font-semibold leading-[1.1] tracking-tight text-ink-50">{p.title}</h2>
              <p className="mt-2 text-[17px] leading-snug text-ink-100">{p.summary}</p>
            </>
          ) : (
            <div className="flex flex-col gap-2">
              <Skeleton className="h-8 w-2/3" />
              <Skeleton className="h-5 w-full" />
            </div>
          )}
        </div>

        {/* tabs */}
        <div className="mx-6 mt-4 flex gap-1 rounded-[18px] bg-black/25 p-1" role="tablist">
          {tabs.map((x) => (
            <button
              key={x.id}
              role="tab"
              aria-selected={tab === x.id}
              onClick={() => setTab(x.id)}
              className={cn(
                'relative flex h-11 flex-1 items-center justify-center gap-2 rounded-[14px] text-[15px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint-400/70',
                tab === x.id ? 'text-ink-50' : 'text-ink-300 hover:text-ink-100',
              )}
            >
              {tab === x.id && <motion.span layoutId="sheet-tab" className="absolute inset-0 rounded-[14px] bg-white/[0.09] ring-1 ring-white/10" transition={{ type: 'spring', stiffness: 400, damping: 34 }} />}
              <x.icon className="relative size-[18px]" />
              <span className="relative">{x.label}</span>
            </button>
          ))}
        </div>

        {/* content */}
        <div ref={scroller} className="scroll-soft relative mt-1 min-h-0 flex-1 overflow-y-auto px-6 pb-28 pt-4" data-lenis-prevent>
          {error && !detail && (
            <EmptyState className="mb-4" title="Подробности пока недоступны" hint="Сервер не ответил. Основные цифры — из списка проблем." onRetry={reload} />
          )}
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 10, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -8, filter: 'blur(6px)' }}
              transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            >
              {tab === 'overview' && <Overview p={p} detailLoaded={!!detail} />}
              {tab === 'why' && (
                <div className="flex flex-col gap-5">
                  {detail ? (
                    <>
                      {detail.receipt.pattern && (
                        <div className="rounded-[18px] border border-iris-400/20 bg-iris-400/[0.06] p-4">
                          <SectionLabel tone="ai" className="mb-1.5">
                            <RadarIcon className="size-4" /> Закономерность в данных
                          </SectionLabel>
                          <div className="text-[16px] leading-snug text-ink-50">{detail.receipt.pattern.text}</div>
                          {detail.receipt.pattern.stat && <div className="mt-1.5 font-mono text-[13px] text-iris-300">{detail.receipt.pattern.stat}</div>}
                        </div>
                      )}
                      <div>
                        <SectionLabel>Из чего складывается проблема</SectionLabel>
                        <CauseTree root={detail.why} />
                      </div>
                    </>
                  ) : error ? null : (
                    <div className="flex flex-col gap-3">
                      <Thinking>ИИ разбирает причины…</Thinking>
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
                    <Thinking>ИИ подбирает решения…</Thinking>
                    {[0, 1, 2].map((i) => (
                      <Skeleton key={i} className="h-44" />
                    ))}
                  </div>
                ))}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* one primary action per view */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-[linear-gradient(180deg,transparent,rgba(6,13,18,.92)_40%)] px-6 pb-5 pt-10">
          <div className="pointer-events-auto flex gap-2">
            {tab === 'overview' && (
              <>
                <Btn icon={HelpCircle} onClick={() => setTab('why')} className="flex-1">
                  {t('why')}
                </Btn>
                <Btn icon={Lightbulb} variant="primary" magnetic onClick={() => setTab('solutions')} className="w-full">
                  {t('showSolutions')}
                </Btn>
              </>
            )}
            {tab === 'why' && (
              <Btn icon={Lightbulb} variant="primary" magnetic onClick={() => setTab('solutions')} className="w-full">
                {t('showSolutions')}
              </Btn>
            )}
            {tab === 'solutions' && (
              <div className="w-full text-center text-[14px] text-ink-300">Нажмите «{t('buildOnMap')}», чтобы увидеть решение в городе и его смету</div>
            )}
          </div>
        </div>
      </motion.div>
    </motion.section>
  )
}

function Overview({ p, detailLoaded }: { p: ReturnType<typeof useProblem>['data'] | ProblemCard | undefined; detailLoaded: boolean }) {
  if (!p) return <Skeleton className="h-60" />
  const d = 'charts' in p ? p : undefined
  return (
    <div className="flex flex-col gap-6">
      {/* 3 huge metrics */}
      <div className="grid grid-cols-3 gap-3">
        {p.metrics.slice(0, 3).map((m) => (
          <div key={m.label} className="rounded-[18px] border border-white/[0.06] bg-white/[0.03] p-3.5">
            <BigMetric m={m} size={p.metrics.length > 2 ? 30 : 36} />
          </div>
        ))}
      </div>

      {/* main chart */}
      {d?.charts?.[0] ? (
        <div className="rounded-[20px] border border-white/[0.06] bg-white/[0.025] p-4">
          <Chart spec={d.charts[0]} height={210} />
        </div>
      ) : !detailLoaded ? (
        <Skeleton className="h-[260px]" />
      ) : null}

      {/* DI receipt */}
      {d?.receipt && (
        <div>
          <SectionLabel>Как ИИ пришёл к выводу</SectionLabel>
          <ReceiptChain receipt={d.receipt} />
        </div>
      )}

      <div>
        <SectionLabel>Источники данных</SectionLabel>
        <SourceChips sources={p.sources} />
        <div className="mt-3 flex items-center gap-2 font-mono text-[12.5px] text-iris-300/90">
          <RadarIcon className="size-3.5" /> {p.detected_by}
        </div>
      </div>
    </div>
  )
}
