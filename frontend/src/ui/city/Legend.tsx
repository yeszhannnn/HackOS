/** Owner: UI. Two colours explain themselves: a tiny pill "● проблема ● решение" at the bottom of the map. */
import { motion } from 'motion/react'
import { useApp } from '@/store/app'
import { BASE, EDGE, SLIDE } from '../shell/layout'

export default function Legend({ offsetLeft = 0, offsetRight = 0 }: { offsetLeft?: number; offsetRight?: number }) {
  const lang = useApp((s) => s.lang)
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, left: offsetLeft, right: offsetRight }}
      exit={{ opacity: 0, transition: BASE }}
      transition={SLIDE}
      className="pointer-events-none absolute z-20 flex justify-center"
      style={{ bottom: EDGE }}
    >
      <div
        data-coach="legend"
        role="list"
        aria-label="Что означают цвета"
        className="pointer-events-auto flex h-9 items-center gap-4 rounded-full border border-line bg-card px-4 text-caption text-ink-70 shadow-2"
      >
        <span role="listitem" className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-ink" />
          {lang === 'kk' ? 'мәселе' : 'проблема'}
        </span>
        <span role="listitem" className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-green" />
          {lang === 'kk' ? 'шешім' : 'решение'}
        </span>
      </div>
    </motion.div>
  )
}
