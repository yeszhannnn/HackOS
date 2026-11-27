/** Owner: UI. Welcome screen and entry points to the city and guided tour. */
import { motion } from 'motion/react'
import { ArrowRight, Database, Lightbulb, Play, Radar } from 'lucide-react'
import { useApp } from '@/store/app'
import Logo from '../Logo'
import { useT } from '../i18n'
import { Btn } from '../primitives'
import { openCity } from '../flow'
import { startAutopilot } from '../autopilot'
import { STROKE } from '../tokens'
import { EASE_OUT } from '../shell/layout'

/** entrance: fade + 8px rise, 40 ms stagger */
const rise = (i: number) => ({
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { delay: 0.08 + i * 0.04, duration: 0.18, ease: EASE_OUT },
})

export default function Intro() {
  const t = useT()
  const kk = useApp((s) => s.lang === 'kk')

  return (
    <motion.section
      key="intro"
      className="scroll-thin absolute inset-0 z-30 overflow-y-auto bg-paper"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.26, ease: EASE_OUT } }}
    >
      <div className="mx-auto flex min-h-full max-w-[880px] flex-col items-center justify-center px-5 py-10 text-center sm:px-6 sm:py-12">
        <motion.div {...rise(0)}>
          <Logo size={80} className="size-16 sm:size-20" />
        </motion.div>

        <motion.h1 {...rise(1)} className="mt-4 text-[56px] font-bold leading-none tracking-[-0.04em] text-ink sm:text-[76px]">
          Qala AI
        </motion.h1>

        <motion.p {...rise(2)} className="mt-3 max-w-[34ch] text-balance text-[18px] leading-relaxed text-ink-70 sm:text-[22px]">
          {t('tagline')}
        </motion.p>

        <motion.div {...rise(3)} className="mt-8 flex w-full flex-col items-stretch justify-center gap-3 sm:mt-10 sm:flex-row">
          <Btn variant="primary" size="lg" iconRight={ArrowRight} onClick={() => openCity()} className="h-14 px-8 text-[16px]" data-autofocus>
            {t('openCity')}
          </Btn>
          <Btn variant="secondary" size="lg" icon={Play} onClick={() => startAutopilot()} className="h-14 px-7 text-[16px]">
            {t('autopilot60')}
          </Btn>
        </motion.div>

        <motion.div {...rise(4)} className="mt-8 sm:mt-12">
          <Pipeline kk={kk} />
        </motion.div>
      </div>
    </motion.section>
  )
}

function Pipeline({ kk }: { kk: boolean }) {
  const steps = [
    { icon: Database, label: kk ? 'Деректер' : 'Данные', hint: kk ? 'жинаймыз' : 'собираем' },
    { icon: Radar, label: kk ? 'Заңдылықтар' : 'Закономерности', hint: kk ? 'табамыз' : 'находим' },
    { icon: Lightbulb, label: kk ? 'Шешімдер' : 'Решения', hint: kk ? 'ұсынамыз' : 'предлагаем' },
  ]
  return (
    <ol className="flex flex-wrap items-center justify-center gap-2 md:gap-0" aria-label={kk ? 'Қалай жұмыс істейді' : 'Как это работает'}>
      {steps.map((s, i) => (
        <li key={s.label} className="flex items-center">
          {i > 0 && <span aria-hidden className="hidden h-px w-8 bg-line-strong md:block" />}
          <span className="flex items-center gap-2.5 rounded-full border border-line bg-card py-1.5 pl-1.5 pr-4">
            <span className="flex size-8 items-center justify-center rounded-full bg-green-tint text-green">
              <s.icon className="size-4" strokeWidth={STROKE} aria-hidden />
            </span>
            <span className="text-label text-ink">{s.label}</span>
            <span className="hidden text-caption text-ink-45 md:inline">{s.hint}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}
