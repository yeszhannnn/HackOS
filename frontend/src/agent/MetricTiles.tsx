import { motion } from 'motion/react'
import { numParts } from '@/ui/format'
import { fadeUp } from '@/ui/primitives'
import { cn } from '@/lib/utils'
import type { Metric } from '@/types/contracts'

const nf = (d: number) => new Intl.NumberFormat('ru-RU', { maximumFractionDigits: d })

/** 2-column static number tiles. Numbers render their final value immediately. Green = result of a solution/model, ink = everything else. */
export default function MetricTiles({ items }: { items: Metric[] }) {
  if (!items.length) return null
  const list = items.slice(0, 4)
  return (
    <div className={cn('grid gap-2', list.length === 1 ? 'grid-cols-1' : 'grid-cols-2')}>
      {list.map((m, i) => {
        const p = numParts(m.value)
        const green = m.tone === 'success' || m.tone === 'ai'
        const unit = [p.suffix.trim(), m.unit].filter(Boolean).join(' ')
        return (
          <motion.div key={m.label} variants={fadeUp} initial="hidden" animate="show" custom={i} className={cn('well flex min-w-0 flex-col gap-1.5 px-3.5 py-3', list.length > 1 && list.length % 2 === 1 && i === list.length - 1 && 'col-span-2')}>
            <div className="line-clamp-2 text-caption text-ink-70">{m.label}</div>
            <div className={cn('mt-auto flex flex-wrap items-baseline gap-x-1', green ? 'text-green' : 'text-ink')}>
              <span className="tabular text-h1">
                {m.value < 0 && '−'}
                {nf(p.decimals).format(Math.abs(p.value))}
              </span>
              {unit && <span className="text-label text-ink-70">{unit}</span>}
            </div>
            {(m.delta != null && m.delta !== 0) || m.is_estimate ? (
              <div className="flex flex-wrap items-center gap-1.5 text-caption">
                {m.delta != null && m.delta !== 0 && (
                  <span className="tabular font-semibold text-ink">
                    {m.delta > 0 ? '+' : '−'}
                    {nf(Math.abs(m.delta) < 0.1 ? 1 : 0).format(Math.abs(m.delta * 100))}%
                  </span>
                )}
                {m.is_estimate && <span className="rounded-full bg-card px-2 text-ink-45">оценка</span>}
              </div>
            ) : null}
          </motion.div>
        )
      })}
    </div>
  )
}
