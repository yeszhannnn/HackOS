import { motion } from 'motion/react'
import BlurText from '@/components/reactbits/BlurText'
import TextType from '@/components/reactbits/TextType'
import { TONE } from '@/ui/tokens'
import Orb from './Orb'
import { SHOWCASE } from './showcase'

export default function EmptyState({ onPick }: { onPick: (p: string) => void }) {
  return (
    <div className="flex flex-col gap-5 px-1 pt-4">
      <div className="flex flex-col items-start gap-3">
        <Orb size={56} />
        <BlurText
          text="Сәлем! Я Qala AI"
          animateBy="words"
          direction="bottom"
          delay={90}
          className="font-display text-[22px] leading-tight text-ink-50"
        />
        <TextType
          as="p"
          className="min-h-[48px] text-[16px] leading-snug text-ink-200"
          text={[
            'Опишите любую ситуацию — я покажу её на карте и посчитаю последствия.',
            'Все цифры — только из данных и моделей, с чеком источников.',
            'Можно спросить голосом.',
          ]}
          typingSpeed={22}
          pauseDuration={2600}
          deletingSpeed={12}
          loop
          showCursor
          cursorCharacter="▍"
          cursorColor="#9b8cff"
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {SHOWCASE.slice(0, 6).map((s, i) => {
          const Icon = s.icon
          const c = TONE[s.tone]
          return (
            <motion.button
              key={s.prompt}
              type="button"
              onClick={() => onPick(s.prompt)}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25 + i * 0.06, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.97 }}
              className="group flex min-h-[76px] flex-col items-start justify-between gap-2 rounded-[16px] border border-white/8 bg-white/[0.035] p-3 text-left transition-colors hover:border-white/20 hover:bg-white/[0.06]"
              title={s.prompt}
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-[10px]" style={{ background: `${c}1f`, color: c }}>
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <span className="text-[15px] leading-tight text-ink-50">{s.short}</span>
            </motion.button>
          )
        })}
      </div>
    </div>
  )
}
