/** Owner: UI. Subtle progress pill while the autopilot tour runs. */
import { AnimatePresence, motion } from 'motion/react'
import { Square } from 'lucide-react'
import { useUI } from '../uiStore'
import { stopAutopilot } from '../autopilot'
import { useT } from '../i18n'
import { Thinking } from '../primitives'

export default function AutopilotPill() {
  const ap = useUI((s) => s.autopilot)
  const t = useT()
  return (
    <AnimatePresence>
      {ap.running && (
        <motion.div
          key="ap"
          initial={{ y: -16, opacity: 0, scale: 0.96 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: -16, opacity: 0, scale: 0.96 }}
          className="pointer-events-auto absolute left-1/2 top-[92px] z-50 -translate-x-1/2"
          role="status"
          aria-live="polite"
        >
          <div className="glass-strong flex items-center gap-3 !rounded-full py-1.5 pl-4 pr-1.5 shadow-glow-iris">
            <span className="tabular text-[13px] font-semibold text-iris-300">
              {ap.step + 1}/{ap.total}
            </span>
            <div className="min-w-[230px]">
              <Thinking className="text-[15px] font-medium">{ap.label}</Thinking>
              <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/[0.08]">
                <motion.div
                  key={ap.step}
                  className="h-full rounded-full bg-ai-gradient"
                  initial={{ width: '0%' }}
                  animate={{ width: '100%' }}
                  transition={{ duration: ap.ms / 1000, ease: 'linear' }}
                />
              </div>
            </div>
            <button
              onClick={stopAutopilot}
              className="flex h-11 items-center gap-1.5 rounded-full bg-white/[0.07] px-4 text-[14px] font-medium text-ink-100 hover:bg-white/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mint-400/70"
            >
              <Square className="size-3.5 fill-current" /> {t('stop')}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
