/** Owner: UI. INTRO — calm, centred on paper. Static numbers from /api/overview, one insight, two actions, the pipeline. */
import { motion } from 'motion/react'
import { ArrowRight, Database, Lightbulb, Play, Radar } from 'lucide-react'
import { useApp } from '@/store/app'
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
      <div className="mx-auto flex min-h-full max-w-[880px] flex-col items-center justify-center px-6 py-12 text-center">
        <motion.div {...rise(0)} className="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-card px-4 text-label text-ink-70 shadow-1">
          <span className="size-2 rounded-full bg-green" />
          Decision Intelligence · {t('oskemen')}, {kk ? 'Қазақстан' : 'Казахстан'}
        </motion.div>

        <motion.h1 {...rise(1)} className="mt-6 text-[76px] font-bold leading-[80px] tracking-[-0.035em] text-ink">
          Qala AI
        </motion.h1>

        <motion.p {...rise(2)} className="mt-4 max-w-[34ch] text-balance text-[22px] leading-[30px] text-ink-70">
          {t('tagline')}
        </motion.p>

        {/* numbers from /api/overview — static, never invented */}
        <motion.div {...rise(3)} className="mt-10 grid w-full max-w-[720px] grid-cols-3 gap-3">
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

        <motion.div {...rise(5)} className="mt-10 flex flex-wrap items-center justify-center gap-3">
          <Btn variant="primary" size="lg" iconRight={ArrowRight} onClick={() => openCity()} className="h-14 px-8 text-[16px]" data-autofocus>
            {t('openCity')}
          </Btn>
          <Btn variant="secondary" size="lg" icon={Play} onClick={() => startAutopilot()} className="h-14 px-7 text-[16px]">
            {t('autopilot60')}
          </Btn>
        </motion.div>

        <motion.div {...rise(6)} className="mt-14">
          <Pipeline kk={kk} />
        </motion.div>
      </div>
    </motion.section>
  )
}

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <div className="card flex flex-col items-start gap-1 px-5 py-4 text-left">
      <span className="tabular text-num text-ink">{fmt(value)}</span>
      <span className="text-[15px] leading-[20px] text-ink-70">{label}</span>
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
    <ol className="flex items-center" aria-label="Как это работает">
      {steps.map((s, i) => (
        <li key={s.label} className="flex items-center">
          {i > 0 && <span aria-hidden className="h-px w-10 bg-line-strong" />}
          <span className="flex items-center gap-2.5 rounded-full border border-line bg-card py-1.5 pl-1.5 pr-4">
            <span className="flex size-8 items-center justify-center rounded-full bg-green-tint text-green">
              <s.icon className="size-4" strokeWidth={STROKE} aria-hidden />
            </span>
            <span className="text-label text-ink">{s.label}</span>
            <span className="text-caption text-ink-45">{s.hint}</span>
          </span>
        </li>
      ))}
    </ol>
  )
}
