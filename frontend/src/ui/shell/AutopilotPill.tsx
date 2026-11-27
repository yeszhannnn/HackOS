/** Owner: UI. Quiet progress pill while the autopilot tour runs. */
import { AnimatePresence, motion } from 'motion/react'
import { Square } from 'lucide-react'
import { useUI } from '../uiStore'
import { stopAutopilot } from '../autopilot'
import { useT } from '../i18n'
import { Btn } from '../primitives'
import { BASE, EDGE } from './layout'

export default function AutopilotPill() {
  const ap = useUI((s) => s.autopilot)
  const t = useT()
  return (
    <AnimatePresence>
      {ap.running && (
        <motion.div
          key="ap"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={BASE}
          className="pointer-events-none absolute inset-x-0 z-50 flex justify-center"
          style={{ bottom: EDGE }}
          role="status"
          aria-live="polite"
        >
          <div className="surface pointer-events-auto flex h-14 items-center gap-4 rounded-full py-1.5 pl-5 pr-1.5">
            <span className="tabular text-label text-ink-45">
              {ap.step + 1} из {ap.total}
            </span>
            <div className="w-[min(360px,40vw)]">
              <div className="truncate text-label text-ink">{ap.label}</div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line">
                <motion.div
                  key={`${ap.step}-${ap.ms}`}
                  className="h-full rounded-full bg-green"
                  initial={{ width: '0%' }}
                  animate={{ width: ap.ms ? '100%' : '0%' }}
                  transition={{ duration: ap.ms / 1000, ease: 'linear' }}
                />
              </div>
            </div>
            <Btn icon={Square} onClick={stopAutopilot}>
              {t('stop')}
            </Btn>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
