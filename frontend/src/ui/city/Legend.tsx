/** Owner: UI. Always-visible colour legend — colour = meaning. */
import { motion } from 'motion/react'
import { AlertTriangle, CheckCircle2, Database, Coins, Sparkles } from 'lucide-react'
import type { Tone } from '@/types/contracts'
import { useT, type DictKey } from '../i18n'
import { TONE, alpha } from '../tokens'

const ITEMS: { tone: Tone; key: DictKey; icon: typeof Database }[] = [
  { tone: 'danger', key: 'problem', icon: AlertTriangle },
  { tone: 'success', key: 'solution', icon: CheckCircle2 },
  { tone: 'data', key: 'data', icon: Database },
  { tone: 'money', key: 'money', icon: Coins },
  { tone: 'ai', key: 'ai', icon: Sparkles },
]

export default function Legend({ offsetLeft = 0, offsetRight = 0 }: { offsetLeft?: number; offsetRight?: number }) {
  const t = useT()
  return (
    <motion.div
      data-coach="legend"
      initial={{ y: 30, opacity: 0 }}
      animate={{ y: 0, opacity: 1, left: offsetLeft, right: offsetRight }}
      transition={{ type: 'spring', stiffness: 220, damping: 30, delay: 0.2 }}
      className="pointer-events-none absolute bottom-4 z-20 flex justify-center"
    >
      <div className="glass pointer-events-auto flex items-center gap-1 !rounded-full p-1.5" role="list" aria-label="Что означают цвета">
        {ITEMS.map((it) => {
          const c = TONE[it.tone]
          return (
            <span
              key={it.key}
              role="listitem"
              className="flex h-9 items-center gap-1.5 rounded-full px-3 text-[14px] font-medium transition-colors hover:bg-white/[0.05]"
              style={{ color: c }}
            >
              <span className="size-2.5 rounded-full" style={{ background: c, boxShadow: `0 0 10px ${alpha(c, 0.9)}` }} />
              <span className="text-ink-100">{t(it.key)}</span>
            </span>
          )
        })}
      </div>
    </motion.div>
  )
}
