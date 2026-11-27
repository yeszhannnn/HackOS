/** Owner: UI. "Почему так?" — cause tree as animated nested share bars. */
import { motion } from 'motion/react'
import type { CauseNode } from '@/types/contracts'
import { TONE, TONE_SOFT, alpha } from '../tokens'

export default function CauseTree({ root }: { root: CauseNode }) {
  const kids = [...(root.children ?? [])].sort((a, b) => (b.share ?? 0) - (a.share ?? 0))
  if (!kids.length) return <div className="text-[15px] text-ink-300">Причины пока не разобраны.</div>
  return (
    <div className="flex flex-col gap-2.5">
      {kids.map((n, i) => (
        <Row key={n.name} n={n} depth={0} i={i} />
      ))}
    </div>
  )
}

function Row({ n, depth, i }: { n: CauseNode; depth: number; i: number }) {
  const share = n.share ?? 0
  const c = depth === 0 ? TONE.danger : TONE.warning
  const soft = depth === 0 ? TONE_SOFT.danger : TONE_SOFT.warning
  const delay = 0.1 + i * 0.12 + depth * 0.35
  return (
    <motion.div
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className={depth ? 'ml-5 border-l border-white/[0.08] pl-3' : 'rounded-[18px] border border-white/[0.06] bg-white/[0.025] p-3.5'}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className={depth ? 'text-[15px] text-ink-200' : 'text-[16.5px] font-semibold text-ink-50'}>{n.name}</span>
        {n.share != null && (
          <span className="tabular shrink-0 font-display text-[18px] font-semibold" style={{ color: c, textShadow: `0 0 18px ${alpha(c, 0.6)}` }}>
            {Math.round(share * 100)}%
          </span>
        )}
      </div>
      {n.share != null && (
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/[0.06]">
          <motion.div
            className="h-full rounded-full"
            style={{ background: `linear-gradient(90deg, ${alpha(c, 0.55)}, ${soft})`, boxShadow: `0 0 14px ${alpha(c, 0.6)}` }}
            initial={{ width: 0 }}
            animate={{ width: `${Math.max(2, share * 100)}%` }}
            transition={{ delay: delay + 0.1, duration: 1.1, ease: [0.16, 1, 0.3, 1] }}
          />
        </div>
      )}
      {n.evidence && <div className="mt-1.5 font-mono text-[12.5px] text-iris-300/90">↳ {n.evidence}</div>}
      {n.children?.length ? (
        <div className="mt-2.5 flex flex-col gap-2">
          {n.children.map((k, j) => (
            <Row key={k.name} n={k} depth={depth + 1} i={j} />
          ))}
        </div>
      ) : null}
    </motion.div>
  )
}
