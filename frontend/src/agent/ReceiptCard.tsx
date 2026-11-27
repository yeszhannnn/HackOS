import { useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, Database, Lightbulb, ShieldCheck, Sparkles, TriangleAlert } from 'lucide-react'
import { fmtKzt, fmtNum } from '@/ui/format'
import type { DIReceipt } from '@/types/contracts'
import { cn } from '@/lib/utils'

const STEPS = [
  { key: 'data', title: 'Данные', color: '#3cc8f0', icon: Database },
  { key: 'pattern', title: 'Закономерность', color: '#9b8cff', icon: Sparkles },
  { key: 'problem', title: 'Проблема и причины', color: '#ff7a6b', icon: TriangleAlert },
  { key: 'solutions', title: 'Решения', color: '#5cf2c2', icon: Lightbulb },
  { key: 'confidence', title: 'Уверенность', color: '#e3edf0', icon: ShieldCheck },
] as const

function ConfidenceRing({ value, size = 38 }: { value: number; size?: number }) {
  const r = size / 2 - 3.5
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(1, value))
  const color = v >= 0.75 ? '#5cf2c2' : v >= 0.5 ? '#ffc24b' : '#ff7a6b'
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="rgb(255 255 255 / .1)" strokeWidth={3.5} fill="none" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={3.5}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - v) }}
          transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1], delay: 0.3 }}
        />
      </svg>
      <span className="absolute text-[11px] font-semibold tabular" style={{ color }}>
        {Math.round(v * 100)}%
      </span>
    </span>
  )
}

/** DI receipt: Данные → Закономерность → Проблема/причины → Решения → Уверенность, as a linked vertical chain. */
export default function ReceiptCard({ receipt }: { receipt: DIReceipt }) {
  const [open, setOpen] = useState(true)
  const rows: { key: string; body: React.ReactNode }[] = []
  if (receipt.data?.length)
    rows.push({
      key: 'data',
      body: (
        <div className="flex flex-wrap gap-1">
          {receipt.data.slice(0, 5).map((s) => (
            <a
              key={s.id}
              href={s.url || undefined}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-cyan-400/25 bg-cyan-400/10 px-2 py-0.5 text-[12px] text-cyan-300 hover:bg-cyan-400/20"
              title={[s.period, s.rows ? `${fmtNum(s.rows)} строк` : ''].filter(Boolean).join(' · ')}
            >
              {s.name}
              {s.rows ? <span className="text-cyan-300/60"> · {fmtNum(s.rows)}</span> : null}
            </a>
          ))}
        </div>
      ),
    })
  if (receipt.pattern?.text)
    rows.push({
      key: 'pattern',
      body: (
        <p>
          {receipt.pattern.text}
          {receipt.pattern.stat && (
            <span className="ml-1.5 rounded bg-iris-400/15 px-1.5 py-0.5 font-mono text-[11px] text-iris-300">{receipt.pattern.stat}</span>
          )}
        </p>
      ),
    })
  if (receipt.problem?.text)
    rows.push({
      key: 'problem',
      body: (
        <div className="space-y-1.5">
          <p>{receipt.problem.text}</p>
          {receipt.problem.causes?.filter((c) => c.share > 0).slice(0, 4).map((c) => (
            <div key={c.name} className="flex items-center gap-2 text-[12px]">
              <span className="w-[42%] truncate text-ink-200" title={c.name}>
                {c.name}
              </span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/8">
                <motion.span
                  className="block h-full rounded-full bg-coral-400"
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.round(Math.max(0, Math.min(1, c.share > 1 ? c.share / 100 : c.share)) * 100)}%` }}
                  transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
                />
              </span>
              <span className="w-9 text-right tabular text-coral-300">{Math.round(c.share > 1 ? c.share : c.share * 100)}%</span>
            </div>
          ))}
        </div>
      ),
    })
  if (receipt.solutions?.length)
    rows.push({
      key: 'solutions',
      body: (
        <ul className="space-y-1">
          {receipt.solutions.slice(0, 3).map((s) => (
            <li key={s.title} className="flex items-start gap-2">
              <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-mint-400" />
              <span className="flex-1">
                {s.title}
                {(s.effect || s.cost_kzt) && (
                  <span className="block text-[12px] text-ink-300">
                    {[s.effect, s.cost_kzt ? fmtKzt(s.cost_kzt) : ''].filter(Boolean).join(' · ')}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ul>
      ),
    })
  if (receipt.confidence)
    rows.push({
      key: 'confidence',
      body: (
        <div className="flex items-center gap-3">
          <ConfidenceRing value={receipt.confidence.value} />
          <div className="min-w-0">
            <p className="text-[13px] text-ink-100">{receipt.confidence.method}</p>
            {!!receipt.confidence.limitations?.length && (
              <p className="text-[12px] text-ink-300">{receipt.confidence.limitations.slice(0, 2).join(' · ')}</p>
            )}
          </div>
        </div>
      ),
    })
  if (!rows.length) return null

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="overflow-hidden rounded-[18px] border border-white/8 bg-gradient-to-b from-white/[0.05] to-white/[0.015]"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex min-h-11 w-full items-center gap-2 px-3.5 text-left"
        aria-expanded={open}
      >
        <span className="text-ai-gradient font-display text-[12px] tracking-wide">DI-ЧЕК</span>
        <span className="text-[13px] text-ink-300">как я пришёл к выводу</span>
        <div className="ml-auto flex items-center gap-1">
          {STEPS.map((s) => (
            <span
              key={s.key}
              className="h-1.5 w-1.5 rounded-full"
              style={{ background: rows.some((r) => r.key === s.key) ? s.color : 'rgb(255 255 255 / .12)' }}
            />
          ))}
          <ChevronDown className={cn('ml-1 h-4 w-4 text-ink-300 transition-transform', open && 'rotate-180')} />
        </div>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ol
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
            className="relative px-3.5 pb-3"
          >
            {rows.map((r, i) => {
              const s = STEPS.find((x) => x.key === r.key)!
              const Icon = s.icon
              const next = rows[i + 1] && STEPS.find((x) => x.key === rows[i + 1].key)
              return (
                <motion.li
                  key={r.key}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.08 * i, duration: 0.4 }}
                  className="relative flex gap-3 pb-3 last:pb-0"
                >
                  {next && (
                    <span
                      className="absolute left-[13px] top-7 bottom-0 w-px"
                      style={{ background: `linear-gradient(${s.color}, ${next.color})`, opacity: 0.5 }}
                    />
                  )}
                  <span
                    className="relative z-10 flex h-[27px] w-[27px] shrink-0 items-center justify-center rounded-full"
                    style={{ background: `${s.color}1f`, boxShadow: `0 0 0 1px ${s.color}55` }}
                  >
                    <Icon className="h-3.5 w-3.5" style={{ color: s.color }} />
                  </span>
                  <div className="min-w-0 flex-1 pt-0.5 text-[14px] leading-snug text-ink-100">
                    <div className="mb-0.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: s.color }}>
                      {s.title}
                    </div>
                    {r.body}
                  </div>
                </motion.li>
              )
            })}
          </motion.ol>
        )}
      </AnimatePresence>
    </motion.section>
  )
}
