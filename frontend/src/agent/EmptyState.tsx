import { motion } from 'motion/react'
import { useApp } from '@/store/app'
import { fadeUp } from '@/ui/primitives'
import { STROKE } from '@/ui/tokens'
import { SHOWCASE } from './showcase'

const COPY = {
  ru: { hi: 'Здравствуйте! Я Qala AI', lead: 'Опишите ситуацию в городе. Я покажу её на карте и посчитаю последствия.', try: 'Попробуйте спросить' },
  kk: { hi: 'Сәлеметсіз бе! Мен Qala AI', lead: 'Қаладағы жағдайды сипаттаңыз. Мен оны картада көрсетіп, салдарын есептеймін.', try: 'Сұрап көріңіз' },
}

/** Showcase prompts that have a recorded demo stream on the backend (order = what we want first). */
const PICKS = [2, 0, 1, 3, 6].map((i) => SHOWCASE[i]).filter(Boolean)

export default function EmptyState({ onPick }: { onPick: (p: string) => void }) {
  const lang = useApp((s) => s.lang)
  const c = COPY[lang] ?? COPY.ru
  return (
    <div className="flex flex-col gap-6 pt-1">
      <motion.div variants={fadeUp} initial="hidden" animate="show" custom={0} className="flex flex-col gap-2">
        <h2 className="text-h1 text-ink">{c.hi}</h2>
        <p className="text-body text-ink-70">{c.lead}</p>
      </motion.div>
      <div className="flex flex-col gap-2">
        <div className="text-label text-ink-45">{c.try}</div>
        {PICKS.map((s, i) => {
          const Icon = s.icon
          return (
            <motion.div key={s.prompt} variants={fadeUp} initial="hidden" animate="show" custom={i + 1}>
              <button
                type="button"
                onClick={() => onPick(s.prompt)}
                className="pressable flex min-h-14 w-full items-center gap-3 rounded-md border border-line bg-card px-3 py-2.5 text-left hover:border-green-line hover:bg-green-tint"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-green-tint text-green">
                  <Icon className="size-[18px]" strokeWidth={STROKE} aria-hidden />
                </span>
                <span className="min-w-0 flex-1 text-body text-ink">{s.prompt}</span>
              </button>
            </motion.div>
          )
        })}
      </div>
    </div>
  )
}
