/** Owner: UI. Floating top bar: two slim white pills so the map keeps its top edge.
 *  Left: wordmark · screen switcher. Right: freshness · A+ · RU/ҚАЗ · autopilot. */
import { motion } from 'motion/react'
import { Play, Square } from 'lucide-react'
import { useApp, type Screen } from '@/store/app'
import { cn } from '@/lib/utils'
import { useOverview, useNow } from '../data'
import { useT, type DictKey } from '../i18n'
import { goScreen } from '../flow'
import { startAutopilot, stopAutopilot } from '../autopilot'
import { useUI } from '../uiStore'
import { timeAgo } from '../format'
import { Btn } from '../primitives'
import { BASE, EDGE } from './layout'

const SCREENS: { id: Screen; key: DictKey }[] = [
  { id: 'city', key: 'city' },
  { id: 'datalab', key: 'datalab' },
  { id: 'decisions', key: 'decisions' },
]

/** The Qala mark: a plain green rounded square with a white Q. */
function Mark() {
  return (
    <span aria-hidden className="inline-flex size-8 shrink-0 items-center justify-center rounded-sm bg-green text-[15px] font-bold leading-none text-card">
      Q
    </span>
  )
}

export default function TopBar() {
  const t = useT()
  const screen = useApp((s) => s.screen)
  const lang = useApp((s) => s.lang)
  const setLang = useApp((s) => s.setLang)
  const textScale = useApp((s) => s.textScale)
  const setTextScale = useApp((s) => s.setTextScale)
  const ov = useOverview()
  const ap = useUI((s) => s.autopilot)
  useNow(30000)

  const nextScale = textScale >= 1.3 ? 1 : textScale >= 1.15 ? 1.3 : 1.15

  return (
    <motion.header
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={BASE}
      className="pointer-events-none absolute inset-x-0 top-0 z-40 flex items-start justify-between gap-3"
      style={{ padding: EDGE }}
    >
      {/* left pill: wordmark + screens */}
      <div className="surface pointer-events-auto flex h-14 items-center gap-2 rounded-full py-1.5 pl-1.5 pr-1.5">
        <button
          onClick={() => goScreen('city')}
          className="pressable flex h-11 items-center gap-2.5 rounded-full pl-1.5 pr-3 hover:bg-paper"
          aria-label="Qala AI — на карту"
        >
          <Mark />
          <span className="flex flex-col items-start">
            <span className="text-[15px] font-bold leading-[18px] text-ink">Qala AI</span>
            <span className="text-caption leading-[16px] text-ink-45">{t('oskemen')}</span>
          </span>
        </button>

        <span aria-hidden className="h-6 w-px bg-line" />

        <nav className="flex items-center gap-0.5" aria-label="Экраны" data-coach="nav">
          {SCREENS.map((s) => {
            const active = screen === s.id
            return (
              <button
                key={s.id}
                onClick={() => goScreen(s.id)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'pressable relative flex h-11 items-center rounded-full px-4 text-label',
                  active ? 'text-card' : 'text-ink-70 hover:text-ink',
                )}
              >
                {active && <motion.span layoutId="nav-indicator" className="absolute inset-0 rounded-full bg-green" transition={{ duration: 0.2, ease: BASE.ease }} />}
                <span className="relative">{t(s.key)}</span>
              </button>
            )
          })}
        </nav>
      </div>

      {/* right pill: freshness · A+ · language · autopilot */}
      <div className="surface pointer-events-auto flex h-14 items-center gap-1 rounded-full py-1.5 pl-4 pr-1.5">
        <div className="hidden items-center gap-2 pr-2 text-caption text-ink-70 xl:flex" title={ov.data?.last_update ?? ''}>
          <span className={cn('size-2 shrink-0 rounded-full', ov.data ? 'bg-green' : 'bg-ink-20')} />
          {ov.data
            ? `${t('updated')} ${timeAgo(ov.data.last_update, lang)}`
            : ov.error
              ? lang === 'kk' ? 'деректер жоқ' : 'нет связи с данными'
              : '…'}
        </div>

        <button
          onClick={() => setTextScale(nextScale)}
          className="pressable flex h-11 min-w-11 items-center justify-center rounded-full px-3 text-label text-ink-70 hover:bg-paper hover:text-ink"
          title={t('textSize')}
          aria-label={`${t('textSize')}: ${Math.round(textScale * 100)}%`}
        >
          А+
          {textScale > 1 && <span className="ml-1 text-caption text-ink-45">{Math.round(textScale * 100)}%</span>}
        </button>

        <div className="flex h-11 items-center rounded-full bg-paper p-1" role="group" aria-label="Язык">
          {(['ru', 'kk'] as const).map((l) => (
            <button
              key={l}
              onClick={() => setLang(l)}
              aria-pressed={lang === l}
              className={cn('pressable relative h-9 rounded-full px-3 text-label', lang === l ? 'text-ink' : 'text-ink-45 hover:text-ink')}
            >
              {lang === l && (
                <motion.span layoutId="lang-indicator" className="absolute inset-0 rounded-full bg-card shadow-2" transition={{ duration: 0.2, ease: BASE.ease }} />
              )}
              <span className="relative">{l === 'ru' ? 'RU' : 'ҚАЗ'}</span>
            </button>
          ))}
        </div>

        {ap.running ? (
          <Btn icon={Square} onClick={stopAutopilot} className="ml-1">
            {t('stop')}
          </Btn>
        ) : (
          <Btn icon={Play} onClick={() => startAutopilot()} className="ml-1">
            {t('autopilot')}
          </Btn>
        )}
      </div>
    </motion.header>
  )
}
