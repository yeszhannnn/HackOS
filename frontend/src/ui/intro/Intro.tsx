/** Owner: UI. INTRO — calm, centred on paper. Static numbers from /api/overview, one insight, two actions, the pipeline. */
import { motion } from 'motion/react'
import { ArrowRight, Database, Lightbulb, Play, Radar } from 'lucide-react'
import { useApp } from '@/store/app'
import Logo from '../Logo'
import { useOverview } from '../data'
import { useT } from '../i18n'
import { Btn, Skeleton } from '../primitives'
import { numParts, plural } from '../format'
import { openCity } from '../flow'
import { startAutopilot } from '../autopilot'
import { STROKE } from '../tokens'
import { EASE_OUT } from '../shell/layout'

/** entrance: fade + 8px rise, 40 ms stagger */
const rise = (i: number) => ({
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { delay: 0.08 + Math.min(i, 6) * 0.04, duration: 0.18, ease: EASE_OUT },
})

const fmt = (v: number) => {
  const p = numParts(v)
  return `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: p.decimals }).format(p.value)}${p.suffix}`
}

/** the overview headline repeats the stat cards ("Собрано N строк из M источников; …") — keep only the finding */
function insight(h: string) {
  const parts = h.split(/;\s*/)
  const rest = /^(Собрано|Жиналды)/i.test(parts[0]) && parts.length > 1 ? parts.slice(1).join('; ') : h
  return rest.charAt(0).toUpperCase() + rest.slice(1)
}

export default function Intro() {
  const t = useT()
  const lang = useApp((s) => s.lang)
  const ov = useOverview()
  const kk = lang === 'kk'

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

        {/* numbers from /api/overview — static, never invented */}
        <motion.div {...rise(3)} className="mt-8 grid w-full max-w-[720px] grid-cols-3 gap-2 sm:mt-10 sm:gap-3">
          {ov.data ? (
            <>
              <Stat value={ov.data.sources} label={kk ? t('sources') : plural(ov.data.sources, 'источник данных', 'источника данных', 'источников данных')} />
              <Stat value={ov.data.rows} label={t('rows')} />
              <Stat value={ov.data.problems} label={kk ? t('problemsFound') : `${plural(ov.data.problems, 'проблема найдена', 'проблемы найдены', 'проблем найдено')} алгоритмом`} />
            </>
          ) : ov.error ? (
            <div className="col-span-3 rounded-lg border border-line bg-card px-5 py-4 text-body text-ink-70">
              {t('noApi')} — карта и помощник всё равно доступны
            </div>
          ) : (
            [0, 1, 2].map((i) => <Skeleton key={i} className="h-[104px] rounded-lg" />)
          )}
        </motion.div>

        {ov.data?.headline && (
          <motion.div {...rise(4)} className="mt-3 flex w-full max-w-[720px] items-start gap-3 rounded-lg border border-green-line bg-green-tint p-4 text-left">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-card text-green">
              <Radar className="size-[18px]" strokeWidth={STROKE} aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-caption text-green-ink/75">{kk ? 'Басты қорытынды' : 'Главная находка'}</span>
              <span className="block text-body text-green-ink">{insight(ov.data.headline)}</span>
            </span>
          </motion.div>
        )}

        <motion.div {...rise(5)} className="mt-8 flex w-full flex-col items-stretch justify-center gap-3 sm:mt-10 sm:flex-row">
          <Btn variant="primary" size="lg" iconRight={ArrowRight} onClick={() => openCity()} className="h-14 px-8 text-[16px]" data-autofocus>
            {t('openCity')}
          </Btn>
          <Btn variant="secondary" size="lg" icon={Play} onClick={() => startAutopilot()} className="h-14 px-7 text-[16px]">
            {t('autopilot60')}
          </Btn>
        </motion.div>

        <motion.div {...rise(6)} className="mt-8 sm:mt-12">
          <Pipeline kk={kk} />
        </motion.div>
      </div>
    </motion.section>
  )
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="card flex flex-col items-start gap-1 px-3 py-3 text-left sm:px-5 sm:py-4">
      <span className="tabular whitespace-nowrap text-[clamp(18px,5.5vw,30px)] leading-tight font-bold text-ink">{fmt(value)}</span>
      <span className="text-[13px] leading-snug text-ink-70 sm:text-[15px]">{label}</span>
    </div>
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
