import { motion } from 'motion/react'
import { NumberTicker } from '@/components/magicui/number-ticker'
import { numParts, fmtPct } from '@/ui/format'
import { TONE } from '@/ui/tokens'
import type { Metric } from '@/types/contracts'

/** 2-column number tiles with animated counters. Tone colour = meaning (danger coral, success mint, data cyan…). */
export default function MetricTiles({ items }: { items: Metric[] }) {
  if (!items.length) return null
  return (
    <div className="grid grid-cols-2 gap-2">
      {items.slice(0, 4).map((m, i) => {
        const p = numParts(m.value)
        const color = TONE[m.tone ?? 'data']
        const up = (m.delta ?? 0) > 0
        return (
          <motion.div
            key={m.label}
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ delay: i * 0.06, duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="relative overflow-hidden rounded-[14px] border border-white/8 bg-white/[0.035] px-3 py-2.5"
          >
            <span className="absolute inset-x-0 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${color}, transparent)` }} />
            <div className="line-clamp-2 text-[13px] leading-tight text-ink-300">{m.label}</div>
            <div className="mt-1 flex items-baseline gap-1 tabular" style={{ color }}>
              <span className="font-display text-[22px] leading-none">
                {m.value < 0 && '−'}
                <NumberTicker value={Math.abs(p.value)} decimalPlaces={p.decimals} className="text-inherit" />
                {p.suffix}
              </span>
              {m.unit && <span className="text-[12px] text-ink-300">{m.unit}</span>}
            </div>
            <div className="mt-1 flex items-center gap-1.5 text-[11px]">
              {m.delta != null && (
                <span className="text-ink-200">
                  {up ? '▲' : '▼'} {fmtPct(m.delta)}
                </span>
              )}
              {m.is_estimate && <span className="rounded-full bg-gold-400/15 px-1.5 text-gold-300">оценка</span>}
            </div>
          </motion.div>
        )
      })}
    </div>
  )
}
