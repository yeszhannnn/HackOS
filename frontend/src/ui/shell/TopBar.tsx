/** Owner: UI. Floating glass top bar: logo · screen switcher · freshness · A+ · RU/ҚАЗ · autopilot. */
import { motion } from 'motion/react'
import { Map as MapIcon, FlaskConical, Landmark, Play, Square, Type } from 'lucide-react'
import { useApp, type Screen } from '@/store/app'
import { cn } from '@/lib/utils'
import { useOverview, useProblems, useNow } from '../data'
import { useT, type DictKey } from '../i18n'
import { goScreen } from '../flow'
import { startAutopilot, stopAutopilot } from '../autopilot'
import { useUI } from '../uiStore'
import { timeAgo } from '../format'
import { ToneDot } from '../primitives'

const SCREENS: { id: Screen; key: DictKey; icon: typeof MapIcon }[] = [
  { id: 'city', key: 'city', icon: MapIcon },
  { id: 'datalab', key: 'datalab', icon: FlaskConical },
  { id: 'decisions', key: 'decisions', icon: Landmark },
]

export default function TopBar() {
  const t = useT()
  const screen = useApp((s) => s.screen)
  const lang = useApp((s) => s.lang)
  const setLang = useApp((s) => s.setLang)
  const textScale = useApp((s) => s.textScale)
  const setTextScale = useApp((s) => s.setTextScale)
  const problems = useProblems()
  const ov = useOverview()
  const ap = useUI((s) => s.autopilot)
  useNow(30000)

  const nextScale = textScale >= 1.3 ? 1 : textScale >= 1.15 ? 1.3 : 1.15

  return (
    <motion.header
      initial={{ y: -24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1], delay: 0.15 }}
      className="glass pointer-events-auto absolute left-4 right-4 top-4 z-40 flex h-[64px] items-center gap-3 rounded-[24px] pl-3 pr-2"
    >
      {/* logo */}
      <button
        onClick={() => goScreen('city')}
        className="group flex items-center gap-2.5 rounded-[16px] px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint-400/70"
        aria-label="Qala AI — на карту"
      >
        <span className="relative flex size-9 items-center justify-center">
          <span className="absolute inset-0 rounded-[12px] bg-ai-gradient opacity-90 blur-[10px] transition-opacity group-hover:opacity-100" />
          <span className="relative flex size-9 items-center justify-center rounded-[12px] bg-ai-gradient font-display text-[15px] font-semibold text-ink-950">Q</span>
        </span>
        <span className="flex flex-col items-start leading-none">
          <span className="font-display text-[16px] font-semibold tracking-tight text-ink-50">Qala AI</span>
          <span className="mt-1 text-[12px] text-ink-300">{t('oskemen')}</span>
        </span>
      </button>

      <div className="mx-1 h-8 w-px bg-white/10" />

      {/* screen switcher — animated pill */}
      <nav className="flex items-center gap-1 rounded-[18px] bg-black/25 p-1" aria-label="Экраны" data-coach="nav">
        {SCREENS.map((s) => {
          const active = screen === s.id
          const badge = s.id === 'city' ? problems.data?.length : undefined
          return (
            <button
              key={s.id}
              onClick={() => goScreen(s.id)}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex h-11 items-center gap-2 rounded-[14px] px-4 text-[15px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint-400/70',
                active ? 'text-ink-950' : 'text-ink-200 hover:text-ink-50',
              )}
            >
              {active && (
                <motion.span
                  layoutId="nav-pill"
                  className="absolute inset-0 rounded-[14px] bg-[linear-gradient(120deg,#9bf8d9,#5cf2c2_45%,#3cc8f0)] shadow-[0_6px_24px_-6px_rgba(92,242,194,.7)]"
                  transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                />
              )}
              <s.icon className="relative size-[18px]" strokeWidth={2.1} />
              <span className="relative">{t(s.key)}</span>
              {badge ? (
                <span
                  className={cn(
                    'relative ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[12px] font-semibold tabular',
                    active ? 'bg-ink-950/80 text-coral-300' : 'bg-coral-400/15 text-coral-300',
                  )}
                >
                  {badge}
                </span>
              ) : null}
            </button>
          )
        })}
      </nav>

      <div className="flex-1" />

      {/* data freshness */}
      <div
        className="hidden items-center gap-2 rounded-full border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-[13px] text-ink-200 lg:flex"
        title={ov.data?.last_update ?? ''}
      >
        <ToneDot tone={ov.data ? 'success' : ov.error ? 'warning' : 'neutral'} pulse={!!ov.data} />
        {ov.data
          ? `${t('updated')} ${timeAgo(ov.data.last_update, lang)}`
          : ov.error
            ? lang === 'kk' ? 'деректер жоқ' : 'нет связи с данными'
            : '…'}
      </div>

      {/* A+ */}
      <button
        onClick={() => setTextScale(nextScale)}
        className="flex h-11 items-center gap-1.5 rounded-[14px] px-3 text-ink-200 transition-colors hover:bg-white/[0.07] hover:text-ink-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint-400/70"
        title={t('textSize')}
        aria-label={`${t('textSize')}: ${Math.round(textScale * 100)}%`}
      >
        <Type className="size-[18px]" />
        <span className="text-[15px] font-semibold">А{textScale >= 1.3 ? '++' : textScale >= 1.15 ? '+' : ''}</span>
      </button>

      {/* RU / ҚАЗ */}
      <div className="flex items-center rounded-[14px] bg-black/25 p-1" role="group" aria-label="Язык">
        {(['ru', 'kk'] as const).map((l) => (
          <button
            key={l}
            onClick={() => setLang(l)}
            aria-pressed={lang === l}
            className={cn(
              'relative h-9 rounded-[10px] px-2.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint-400/70',
              lang === l ? 'text-ink-50' : 'text-ink-300 hover:text-ink-100',
            )}
          >
            {lang === l && <motion.span layoutId="lang-pill" className="absolute inset-0 rounded-[10px] bg-white/[0.1]" />}
            <span className="relative">{l === 'ru' ? 'RU' : 'ҚАЗ'}</span>
          </button>
        ))}
      </div>

      {/* autopilot */}
      {ap.running ? (
        <button
          onClick={stopAutopilot}
          className="flex h-11 items-center gap-2 rounded-[14px] border border-coral-400/30 bg-coral-400/10 px-4 text-[15px] font-medium text-coral-300 transition hover:bg-coral-400/20"
        >
          <Square className="size-4 fill-current" /> {t('stop')}
        </button>
      ) : (
        <button
          onClick={() => startAutopilot()}
          className="group relative flex h-11 items-center gap-2 overflow-hidden rounded-[14px] border border-iris-400/30 bg-iris-400/10 px-4 text-[15px] font-medium text-iris-300 transition hover:bg-iris-400/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-400/70"
        >
          <span className="pointer-events-none absolute inset-0 -translate-x-full bg-[linear-gradient(90deg,transparent,rgba(198,188,255,.25),transparent)] transition-transform duration-700 group-hover:translate-x-full" />
          <Play className="size-4 fill-current" /> {t('autopilot')}
        </button>
      )}
    </motion.header>
  )
}
